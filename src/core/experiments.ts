import {
  type Experiment,
  type Range,
  type Setting,
  type Measurement,
  type Quantity,
  type ExperimentMode,
  experimentSchema,
} from './experimentSchema'
import { type Parameter, admits, parameters, assignParameter } from './parameters'
import { type Sheet, type Lib, type Part, partDomain, pinsFor, isNote, key, uid } from './model'
import { sourceV, ac, caps } from './devices'
import { activeModes } from './experimentSchema'

export const units: Record<Quantity, string> = {
  logic: '',
  logicVoltage: 'V',
  voltage: 'V',
  current: 'A',
  power: 'W',
  temp: '°C',
  heat: 'W',
  nodeV: 'V',
  flow: 'A',
  acGain: 'V/V',
  acDb: 'dB',
  phase: '°',
  sourceV: 'V',
  received: 'V',
  reflected: 'V',
  nextV: 'V',
  fextV: 'V',
  z0: 'Ω',
  delay: 's',
  reflection: '',
  attenuation: '',
  capMutual: 'F',
  indMutual: 'H',
  bodyLoss: 'W',
  actualFlow: 'm³/s',
  actualRpm: 'rpm',
  fanPower: 'W',
}
export const summaryUnit = (q: Measurement) =>
  ['riseTime', 'fallTime'].includes(q.reduce) ? 's' : units[q.kind]
export const axisValues = (a: Range): number[] => {
  if (a.kind === 'list') return a.values
  if (
    a.count > 1024 ||
    a.count < 2 ||
    !Number.isInteger(a.count) ||
    a.stop === a.start ||
    (a.kind === 'log' && !(a.start > 0 && a.stop > 0))
  )
    throw Error('badRange')
  return Array.from({ length: a.count }, (_, i) => {
    if (i === 0) return a.start
    if (i === a.count - 1) return a.stop
    const u = i / (a.count - 1)
    return a.kind === 'log'
      ? Math.exp((1 - u) * Math.log(a.start) + u * Math.log(a.stop))
      : a.start + (a.stop - a.start) * u
  })
}
export const stepsOf = (o: Experiment) => (o.mode === 'dc' || o.mode === 'frequency' ? 0 : o.steps)
export type Dimension = Parameter & { id: string; ref: string; initialOnly?: boolean }
export const token = (a: Pick<Setting, 'id' | 'key'>) => a.id + '/' + a.key
export const channelId = (q: Measurement) => [q.id, q.pin, q.kind].join('/')
const globalSettings = (mode: ExperimentMode): Dimension[] => {
  const item = (
    key: string,
    label: string,
    value: number,
    unit: string,
    min: number,
    max: number,
  ): Dimension => ({ id: '@', ref: '', key, label, value, unit, min, max, default: value })
  if (mode === 'frequency') return [item('hz', 'freq', 1000, 'Hz', 1e-6, 1e12)]
  return []
}
export function dimensionsFor(s: Sheet, l: Lib, mode: ExperimentMode): Dimension[] {
  const list = globalSettings(mode)
  for (const p of s.circuit.parts) {
    if (isNote(p) || p.type === 'junction') continue
    const domain = partDomain(p, l)
    if (domain !== (mode === 'digital' ? 'digital' : 'analog')) continue
    for (const o of parameters(p, l)) {
      if (
        o.topology ||
        [
          'radix',
          'brightness',
          'muted',
          'wave',
          'toneHz',
          'tolerance',
          'maxPower',
          'rating',
          'maxCurrent',
        ].includes(o.key)
      )
        continue
      if (
        (mode === 'dc' || mode === 'frequency') &&
        ['initialV', 'initialI', 'freq', 'rise', 'fall', 'duty', 'phase', 'delay'].includes(o.label)
      )
        continue
      if (
        mode === 'dc' &&
        ([
          'capacitance',
          'inductance',
          'secondary',
          'coupling',
          'esr',
          'ctrlCap',
          'reverseCap',
          'tuning',
        ].includes(o.label) ||
          (caps.includes(p.type) && ['tempco', 'temp'].includes(o.label)))
      )
        continue
      if ((mode === 'dc' || mode === 'frequency') && ac.includes(p.type) && o.key === 'amplitude')
        continue
      list.push({
        ...o,
        label: o.key === 'level' && p.type === 'input' ? 'levelCondition' : o.label,
        id: p.id,
        ref: p.ref,
        initialOnly: o.key === 'level' && p.type !== 'input',
      })
    }
  }
  return list
}
export function eventAllowed(o: Dimension, step: number, mode: ExperimentMode) {
  if (!step) return true
  if (o.initialOnly) return false
  if (mode === 'digital') return ['level', 'value', 'period'].includes(o.key) && !o.topology
  if (['initialValue', 'initialV', 'initialI'].includes(o.key)) return false
  return mode === 'analog'
}
export function probeList(s: Sheet, l: Lib, mode: ExperimentMode) {
  const result: Measurement[] = []
  const add = (id: string, kind: Quantity, pin?: string) =>
    result.push({ id, kind, pin, reduce: 'last' })
  if (mode === 'frequency') {
    add('@', 'acDb')
    add('@', 'phase')
    add('@', 'acGain')
    return result
  }
  const analog = new Set<string>()
  for (const p of s.circuit.parts) {
    const domain = partDomain(p, l)
    if (mode === 'digital') {
      if (domain !== 'digital' || isNote(p)) continue
      for (const q of pinsFor(p, l)) {
        add(p.id, 'logic', q.id)
        add(p.id, 'logicVoltage', q.id)
      }
    } else {
      if (domain !== 'analog') continue
      analog.add(p.id)
      if (!['ground', 'junction', 'analogPort'].includes(p.type)) {
        for (const k of ['voltage', 'current', 'power', 'heat'] as const) add(p.id, k)
      }
      for (const q of pinsFor(p, l)) add(p.id, 'nodeV', q.id)
    }
  }
  for (const w of s.circuit.wires) if (analog.has(w.a.id)) add(w.id, 'flow')
  return result
}
export function configure(s: Sheet, l: Lib, patches: Setting[]): Sheet {
  if (!patches.length) return s
  const changes = new Map<string, Part>()
  const byId = new Map(s.circuit.parts.map((p) => [p.id, p]))
  for (const change of patches) {
    if (change.id === '@') continue
    const part = changes.get(change.id) ?? byId.get(change.id)
    if (!part) throw Error('lostProbe')
    changes.set(change.id, assignParameter(part, l, change.key, change.value))
  }
  return changes.size
    ? { ...s, circuit: { ...s.circuit, parts: s.circuit.parts.map((p) => changes.get(p.id) ?? p) } }
    : s
}
export function initialExperiment(
  s: Sheet,
  l: Lib,
  mode: ExperimentMode = s.mode ?? 'digital',
  name = '1',
): Experiment {
  const choices = probeList(s, l, mode)
  const scope = s.circuit.parts.find((p) => p.type === (mode === 'digital' ? 'output' : 'scope'))?.id
  const analog = s.circuit.parts.filter((p) => partDomain(p, l) === 'analog')
  const output =
    analog.find((p) => p.id === scope) ??
    analog.find((p) => p.type === 'capacitor') ??
    analog.find((p) => p.type === 'resistor')
  const point = (i: number) => {
    const pin = output && pinsFor(output, l)[i]
    return output && pin ? key({ id: output.id, pin: pin.id }) : undefined
  }
  const dt =
    mode === 'digital' ? 1e-9 : ((s.mode === mode ? s.timestep : undefined) ?? s.analogInterval ?? 1e-5)
  const signal =
    choices.find((q) => q.id === scope) ?? choices.find((q) => q.kind === 'voltage') ?? choices[0]
  return {
    id: uid(),
    name,
    mode,
    steps: mode === 'digital' ? 12 : 200,
    dt,
    ...(mode === 'frequency'
      ? {
          hz: 1000,
          drive: analog.find((p) => sourceV.includes(p.type) && !p.impl)?.id,
          positive: point(0),
          negative: point(1),
        }
      : {}),
    signals: signal ? [signal] : [],
    events: [],
    checks: [],
    axes: [],
  }
}
export const limits = { runs: 1024, total: 250000, values: 1000000, work: 70000000 }
export function planExperiments(
  v: Experiment,
  s: Sheet,
  l: Lib,
  catalog?: { byKey: Map<string, Dimension>; byProbe: Map<string, Measurement> },
) {
  const config = experimentSchema.safeParse(v)
  if (!config.success) throw Error('badRange')
  if (!activeModes.some((mode) => mode === v.mode)) throw Error('unsupported')
  if (v.mode === 'digital' && v.dt !== 1e-9) throw Error('badRange')
  if (
    v.mode === 'frequency' &&
    v.hz == null &&
    !v.axes.some((a) => a.key === 'hz') &&
    !v.events.some((e) => e.key === 'hz')
  )
    throw Error('badRange')
  const o = config.data,
    steps = stepsOf(o)
  const series = o.axes.map((a) => axisValues(a.range))
  const runs = series.reduce((n, v) => n * v.length, 1),
    count = runs * (steps + 1)
  if (runs > limits.runs || count > limits.total || count * o.signals.length > limits.values)
    throw Error('complex')
  const options = catalog?.byKey ?? new Map(dimensionsFor(s, l, o.mode).map((d) => [token(d), d]))
  const probes = catalog?.byProbe ?? new Set(probeList(s, l, o.mode).map(channelId))
  const keys = new Set<string>()
  for (const [i, a] of o.axes.entries()) {
    const k = token(a),
      option = options.get(k)
    if (!option) throw Error('lostProbe')
    if (keys.has(k) || series[i].some((n) => !admits(option, n))) throw Error('badRange')
    keys.add(k)
  }
  const events = new Map<number, Setting[]>()
  for (const e of o.events) {
    const k = token(e),
      option = options.get(k)
    if (!option) throw Error('lostProbe')
    if (
      e.step > steps ||
      keys.has(k) ||
      keys.has(k + '@' + e.step) ||
      !admits(option, e.value) ||
      !eventAllowed(option, e.step, o.mode)
    )
      throw Error('badRange')
    keys.add(k + '@' + e.step)
    if (!events.has(e.step)) events.set(e.step, [])
    events.get(e.step)!.push(e)
  }
  for (const q of o.signals) {
    if (!probes.has(channelId(q))) throw Error('lostProbe')
    if (q.kind === 'logic' && q.reduce !== 'last') throw Error('badRange')
    if ((q.reduce === 'riseTime' || q.reduce === 'fallTime') && (q.threshold == null || !steps))
      throw Error('badRange')
  }
  let checks = 0
  for (const test of o.checks) {
    const q = o.signals[test.signal]
    if (
      !q ||
      (test.at != null && test.at > steps) ||
      (test.until != null && (test.at == null || test.until < test.at || test.until > steps))
    )
      throw Error('badRange')
    if (
      q.kind === 'logic'
        ? typeof test.target !== 'string' || test.op !== '=' || test.tolerance
        : typeof test.target !== 'number'
    )
      throw Error('badRange')
    checks += test.until == null ? 1 : 1 + test.until - test.at!
  }
  if (runs * checks > 1e6) throw Error('complex')
  if (o.mode === 'frequency' && (!o.positive || !o.negative || !o.drive)) throw Error('needSweep')
  if (o.mode === 'frequency') {
    const parts = s.circuit.parts
    if (!parts.some((p) => p.id === o.drive && !p.impl && sourceV.includes(p.type)))
      throw Error('needSweep')
    const terminals = new Set(
      parts
        .filter((p) => partDomain(p, l) === 'analog')
        .flatMap((p) => pinsFor(p, l).map((q) => key({ id: p.id, pin: q.id }))),
    )
    if (!terminals.has(o.positive!) || !terminals.has(o.negative!)) throw Error('lostProbe')
  }
  return { o, steps, series, runs, count, events, checks }
}
export function assignments(o: Experiment, series: number[][], index: number): Setting[] {
  return o.axes.map((a, i) => ({
    id: a.id,
    key: a.key,
    value: series[i][i === 0 ? index % series[i].length : Math.floor(index / series[0].length)],
  }))
}
export function remapExperiment(e: Experiment, ids: Map<string, string>): Experiment {
  const missing = new Map<string, string>()
  const id = (k: string) => {
    if (k === '@') return k
    if (ids.has(k)) return ids.get(k)!
    if (!missing.has(k)) missing.set(k, uid())
    return missing.get(k)!
  }
  const remap = <T extends { id: string }>(o: T) => ({ ...o, id: id(o.id) })
  const address = (k?: string) =>
    k &&
    k
      .split('.')
      .map((v, i) => (i ? v : id(v)))
      .join('.')
  return {
    ...e,
    id: uid(),
    events: e.events.map(remap),
    axes: e.axes.map(remap),
    signals: e.signals.map(remap),
    drive: e.drive && id(e.drive),
    positive: address(e.positive),
    negative: address(e.negative),
    pair: e.pair && [id(e.pair[0]), id(e.pair[1])],
  }
}
