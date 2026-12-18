import type { Experiment, Measurement, Criterion, Setting } from '../core/experimentSchema'
import { planExperiments, initialExperiment, assignments, configure, limits } from '../core/experiments'
import { type Sheet, type Lib, key } from '../core/model'
import { widthOf } from '../core/devices'
import { portList } from '../core/packages'
import { compile, solve, type Bit, type Memory } from './digital'
import { isBridge } from './bridge'
import { generateTable } from './verification'
import { frequencyPoint, operatingPoint, type Bias } from './frequency'
import { prepare, advance, type Sample } from './timeline'

export type Value = Bit | number
export type Failure = { criterion: number; at?: number; actual: Value }
export type TestRun = {
  settings: Setting[]
  samples: Value[][]
  summary: Value[]
  warnings: string[]
  checked: number
  failed: number
  failures: Failure[]
  error?: string
  errorAt?: number
}
export type ExperimentResult = { runs: TestRun[]; checked: number; failed: number; errors: number }
export type Progress = { done: number; total: number; run: number; runs: number }
export type Observer = { progress?: (p: Progress) => void; cancelled?: () => boolean }

function requireValue(x: Value | undefined) {
  if (x == null || (typeof x === 'number' && !Number.isFinite(x))) throw Error('unmeasured')
  return x
}
export function summarize(q: Measurement, col: Value[], dt: number) {
  if (q.reduce === 'last') return requireValue(col.at(-1))
  if (!col.length || col.some((v) => typeof v !== 'number' || !Number.isFinite(v)))
    throw Error('unmeasured')
  const a = col as number[]
  if (q.reduce === 'minimum') return a.reduce((lo, v) => Math.min(lo, v))
  if (q.reduce === 'maximum') return a.reduce((hi, v) => Math.max(hi, v))
  if (q.reduce === 'mean') return a.reduce((s, v) => s + v / a.length, 0)
  if (q.reduce === 'rms') {
    // Normalize first so large finite values do not overflow on squaring.
    const m = a.reduce((s, v) => Math.max(s, Math.abs(v)), 0)
    return m === 0 ? 0 : m * Math.sqrt(a.reduce((s, v) => s + (v / m) ** 2, 0) / a.length)
  }
  const target = q.threshold!
  for (let i = 1; i < a.length; i++) {
    const prev = a[i - 1],
      next = a[i]
    if (q.reduce === 'riseTime' ? prev < target && next >= target : prev > target && next <= target) {
      return (q.kind === 'logicVoltage' ? i : i - 1 + (target - prev) / (next - prev)) * dt
    }
  }
  throw Error('noCrossing')
}
function matches(test: Criterion, actual: Value) {
  if (typeof actual === 'string' || typeof test.target === 'string') return actual === test.target
  const tolerance = test.tolerance ?? 0
  return test.op === '='
    ? Math.abs(actual - test.target) <= tolerance
    : test.op === '≤'
      ? actual <= test.target + tolerance
      : actual >= test.target - tolerance
}
function readSample(q: Measurement, s: Sample) {
  const r = s.elec?.readings.get(q.id)
  switch (q.kind) {
    case 'voltage':
      return r?.v
    case 'current':
      return r?.i
    case 'power':
      return r?.p
    case 'heat':
      return r?.heat
    case 'flow':
      return s.elec?.flow.get(q.id)
    case 'nodeV':
      return s.elec?.nodes.get(key({ id: q.id, pin: q.pin! }))
  }
}
export const statusOf = (r: TestRun | ExperimentResult) =>
  ('runs' in r ? !!r.errors : !!r.error)
    ? 'runError'
    : r.failed
      ? 'testFail'
      : r.checked
        ? 'testPass'
        : 'measuredOnly'

/** Each point starts from cold state, including digital memory and reactive device charge.
 * Only the structurally identical bias of a pure frequency sweep can be reused. */
export function runExperiment(
  o: Experiment,
  source: Sheet,
  l: Lib,
  observer: Observer = {},
): ExperimentResult {
  const plan = planExperiments(o, source, l)
  o = plan.o
  const { steps, series, runs, count, events } = plan
  const report: ExperimentResult = { runs: [], failed: 0, checked: 0, errors: 0 }
  const checkCancel = () => {
    if (observer.cancelled?.()) throw Error('cancelledRun')
  }
  let budget = limits.work
  function spend(work: number) {
    budget -= Math.max(1, work)
    if (budget < 0) throw Error('complex')
  }
  const base: Sheet = {
    ...source,
    mode: o.mode === 'frequency' || o.mode === 'dc' ? 'analog' : o.mode,
    timestep: o.dt,
  }
  const canReuseBias = o.mode === 'frequency' && o.axes.every((a) => a.id === '@')
  let sharedBias: Bias | undefined
  let marked = -1
  const progress = (i: number, j: number) => {
    const done = i * (steps + 1) + j
    if (done !== count && done - marked < Math.max(1, Math.floor(count / 200)) && done !== 0) return
    marked = done
    observer.progress?.({ done, total: count, run: i + 1, runs })
  }
  for (let i = 0; i < runs; i++) {
    checkCancel()
    const settings = assignments(o, series, i)
    const r: TestRun = {
      settings,
      samples: o.signals.map(() => []),
      summary: [],
      checked: 0,
      failed: 0,
      failures: [],
      warnings: [],
    }
    const warn = (k: string) => {
      if (!r.warnings.includes(k)) r.warnings.push(k)
    }
    let step = 0
    try {
      const initial = [...settings, ...(events.get(0) ?? [])]
      let s = configure(base, l, initial)
      const hz = initial.find((e) => e.id === '@' && e.key === 'hz')?.value ?? o.hz!
      const graph = o.mode === 'digital' ? compile(s.circuit, l) : undefined
      const drive = new Map(graph?.devices.filter((d) => !d.id.includes('/')).map((d) => [d.id, d]))
      let memory: Memory | undefined
      let sample: Sample | undefined
      let schedule = o.mode === 'analog' ? prepare(s, l) : undefined
      let bias: Bias | undefined
      if (o.mode === 'frequency' || o.mode === 'dc') {
        bias = sharedBias ?? operatingPoint(s.circuit, l)
        if (canReuseBias) sharedBias = bias
        spend((bias.network.n * (o.mode === 'frequency' ? 2 : 1)) ** 3 + bias.network.parts.length)
      }
      const size = s.circuit.parts.length + s.circuit.wires.length
      const digitalCost =
        graph?.devices.reduce((n, d) => n + 1 + d.ins.length + d.outs.length + (d.dc ? 300 : 0), 0) ?? 0
      const record = (fn: (q: Measurement) => Value | undefined) => {
        const row = o.signals.map((q) => requireValue(fn(q)))
        row.forEach((v, k) => r.samples[k].push(v))
      }
      for (step = 0; step <= steps; step++) {
        checkCancel()
        progress(i, step)
        const updates = step && events.get(step)
        if (updates) {
          s = configure(s, l, updates)
          if (graph) {
            for (const e of updates) {
              const d = drive.get(e.id)
              if (!d) throw Error('lostProbe')
              d.p = s.circuit.parts.find((p) => p.id === e.id)!
            }
          } else if (schedule) {
            schedule = prepare(s, l)
          }
          spend(size)
        }
        if (graph) {
          if (!graph.dynamic && step > 0 && !updates) {
            for (const col of r.samples) col.push(col[step - 1])
            continue
          }
          spend(digitalCost)
          const { result, state } = solve(graph, step, memory)
          memory = state
          for (const issue of result.issues)
            if (issue === 'floating') warn(issue)
            else throw Error(issue)
          record((q) =>
            (q.kind === 'logic' ? result.values : result.volts)?.get(key({ id: q.id, pin: q.pin! })),
          )
        } else if (bias) {
          if (o.mode === 'dc') record((q) => readSample(q, { time: 0, elec: bias!.result }))
          else {
            const f = frequencyPoint(bias, o.drive!, o.positive!, o.negative!, hz)
            record((q) =>
              q.kind === 'acGain'
                ? f.gain
                : q.kind === 'acDb'
                  ? 20 * Math.log10(f.gain)
                  : f.gain
                    ? f.phase
                    : undefined,
            )
          }
        } else if (schedule) {
          if (schedule.undersampled) warn('coarseStep')
          spend(schedule.network.n ** 3 + size)
          sample = advance(schedule, step, sample)
          record((q) => readSample(q, sample!))
        } else throw Error('unsupported')
      }
      r.summary = o.signals.map((q, k) => requireValue(summarize(q, r.samples[k], o.dt)))
      for (const [criterion, test] of o.checks.entries()) {
        const validate = (actual: Value, at?: number) => {
          r.checked++
          if (matches(test, actual)) return
          r.failed++
          if (r.failures.length < 50) r.failures.push({ criterion, at, actual })
        }
        if (test.at == null) validate(r.summary[test.signal])
        else
          for (let j = test.at; j <= (test.until ?? test.at); j++) validate(r.samples[test.signal][j], j)
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'unsupported'
      if (message === 'cancelledRun' || budget < 0) throw e
      r.error = message
      r.errorAt = step <= steps ? step : undefined
      report.errors++
    }
    report.checked += r.checked
    report.failed += r.failed
    report.runs.push(r)
    progress(i, steps + 1)
  }
  return report
}

/** Capture an editable, non-independent regression baseline from real combinational outputs. */
export function truthBaseline(s: Sheet, l: Lib, name: string): Experiment {
  const c = s.circuit
  if (isBridge(c)) throw Error('combOnly')
  const ports = portList(c),
    inputs = ports.filter((p) => p.dir === 'in'),
    outputs = ports.filter((p) => p.dir === 'out')
  if (outputs.length > 12) throw Error('complex')
  const table = generateTable(c, l, ports, [], 8)
  if ('issue' in table) throw Error(table.issue)
  if (table.unknown || table.floating) throw Error('floating')
  const o = initialExperiment(s, l, 'digital', name)
  o.steps = table.cases - 1
  o.baseline = true
  o.signals = outputs.map((p) => ({ ...p.target, kind: 'logic', reduce: 'last' }))
  const sources = c.parts.filter((p) => p.type === 'input')
  for (const [step, row] of table.rows.entries()) {
    for (const p of sources) {
      let value = 0
      inputs.forEach(({ target }, j) => {
        if (target.id === p.id) value += Number(row.when[j]) * 2 ** Number(target.pin.slice(1) || 0)
      })
      o.events.push({ step, id: p.id, key: widthOf(p) > 1 ? 'value' : 'level', value })
    }
    o.signals.forEach((_, signal) =>
      o.checks.push({ at: step, signal, op: '=', target: row.then[signal] as Bit }),
    )
  }
  return planExperiments(o, s, l).o
}
