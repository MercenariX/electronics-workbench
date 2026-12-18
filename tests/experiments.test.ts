import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/core/example'
import { labSheet } from '../src/core/labs'
import { part, sheet, wire, project, type Sheet } from '../src/core/model'
import { dimensionsFor, initialExperiment, planExperiments, axisValues } from '../src/core/experiments'
import { serialize, readFile } from '../src/core/packages'
import { portable, insertPackage } from '../src/core/spatial'
import { translate } from '../src/locales/catalog'
import { truthBaseline, runExperiment, statusOf, summarize } from '../src/simulation/experiments'
const t = translate(0),
  l = new Map()
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
function counter(): Sheet {
  const parts = ['input', 'input', 'clock', 'count4'].map((type, i) => ({
    ...part(type, { x: 100 * i, y: 0 }, 'X' + i),
    id: 'P' + i,
    period: 1,
  }))
  parts[0].level = 1
  const wires = ['EN', 'RST', 'CLK'].map((pin, i) => wire({ id: 'P' + i, pin: 'Y' }, { id: 'P3', pin }))
  return sheet('Counting', { parts, wires })
}
test('capture a full adder truth baseline, rerun and detect an actual changed output', () => {
  const s = example().sheets[0],
    old = structuredClone(s),
    o = truthBaseline(s, l, 'baseline')
  const result = runExperiment(o, s, l)
  assert.equal(result.checked, 16)
  assert.equal(statusOf(result), 'testPass')
  assert.deepEqual(s, old)
  s.circuit.parts[4].type = 'or'
  const after = runExperiment(o, s, l)
  assert.equal(statusOf(after), 'testFail')
  assert.equal(after.failed, 2)
  assert.equal(after.runs[0].failures[0].actual, '1')
  assert.equal(after.runs[0].failures[0].at, 3)
  assert.equal(o.checks[after.runs[0].failures[0].criterion].target, '0')
})
test('counter initial values, rising edges, synchronous reset sequence and comparison windows', () => {
  const s = counter(),
    o = initialExperiment(s, l)
  assert.throws(() => truthBaseline(s, l, 'bad'), /combOnly|statefulModel/)
  o.steps = 7
  o.events = [
    { id: 'P1', key: 'level', value: 1, step: 3 },
    { id: 'P1', key: 'level', value: 0, step: 4 },
  ]
  o.signals = [
    { id: 'P3', kind: 'logic', pin: 'Q0', reduce: 'last' },
    { id: 'P3', kind: 'logic', pin: 'Q1', reduce: 'last' },
  ]
  o.axes = [{ id: 'P3', key: 'initialValue', range: { kind: 'list', values: [0, 1] } }]
  o.checks = [
    { at: 3, until: 4, signal: 0, op: '=', target: '0' },
    { at: 7, signal: 1, op: '=', target: '1' },
  ]
  const report = runExperiment(o, s, l)
  assert.equal(report.checked, 6)
  assert.equal(statusOf(report), 'testPass')
  assert.equal(report.runs[0].samples[0].join(''), '01100110')
  assert.equal(report.runs[1].samples[0].join(''), '10000110')
  assert.equal(report.runs[1].samples[1].join(''), '01100001')
})
test('sweep two real DC parameters and compare every signed reading against Ohm’s law', () => {
  const s = labSheet('analog', t),
    o = initialExperiment(s, l, 'dc')
  s.circuit.parts[2].type = 'resistor'
  s.circuit.parts[2].params = { resistance: 2000 }
  const old = structuredClone(s)
  o.axes = [
    { id: 'R1', key: 'resistance', range: { kind: 'linear', start: 500, stop: 1500, count: 3 } },
    { id: 'V1', key: 'offset', range: { kind: 'list', values: [3, 5] } },
  ]
  o.signals = [
    { id: 'R1', kind: 'current', reduce: 'last' },
    { id: 'R1', kind: 'power', reduce: 'last' },
  ]
  const r = runExperiment(o, s, l)
  assert.equal(statusOf(r), 'measuredOnly')
  assert.equal(r.runs.length, 6)
  for (const [i, k] of r.runs.entries()) {
    const R = 500 * (1 + (i % 3)),
      V = i >= 3 ? 5 : 3,
      A = V / (R + 2000.01)
    near(+k.summary[0], A, 1e-9)
    near(+k.summary[1], A * A * R, 1e-8)
  }
  assert.deepEqual(s, old)
})
test('AC sweep follows the one-pole transfer function and phase at the corner', () => {
  const s = labSheet('analog', t),
    o = initialExperiment(s, l, 'frequency'),
    fc = 1 / (2 * Math.PI * 1000 * 1e-7)
  o.axes = [{ id: '@', key: 'hz', range: { kind: 'log', start: fc / 10, stop: fc * 10, count: 3 } }]
  o.signals.push({ id: '@', kind: 'phase', reduce: 'last' })
  o.checks = [
    { signal: 0, op: '≤', target: 0 },
    { signal: 1, op: '≥', target: -90 },
  ]
  const r = runExperiment(o, s, l)
  assert.equal(statusOf(r), 'testPass')
  near(+r.runs[1].summary[0], 20 * Math.log10(Math.SQRT1_2), 0.0003)
  near(+r.runs[1].summary[1], -45, 0.001)
})
test('timed step on a transient RC, sub-sample crossing and tolerance, absent crossing gives no pass', () => {
  const s = labSheet('analog', t),
    o = initialExperiment(s, l, 'analog')
  o.dt = 1e-6
  o.steps = 250
  o.signals = [{ id: 'C1', kind: 'voltage', reduce: 'riseTime', threshold: 2.5 }]
  o.events = [
    { id: 'V1', key: 'amplitude', step: 0, value: 0 },
    { id: 'V1', key: 'offset', step: 10, value: 5 },
  ]
  o.checks = [
    { signal: 0, target: 79e-6, op: '=', tolerance: 1e-6 },
    { at: 0, until: 9, signal: 0, target: 0, op: '=', tolerance: 1e-6 },
  ]
  const r = runExperiment(o, s, l)
  assert.equal(r.checked, 11)
  assert.equal(statusOf(r), 'testPass')
  near(+r.runs[0].summary[0], 79e-6, 1e-6)
  o.signals[0].threshold = 6
  const missing = runExperiment(o, s, l)
  assert.equal(missing.runs[0].error, 'noCrossing')
  assert.equal(statusOf(missing), 'runError')
})
test('limits, progress, cancellation, corrupted configurations and unbiased summary math', () => {
  const s = counter(),
    o = initialExperiment(s, l)
  o.steps = 500
  let last = -1
  assert.throws(
    () =>
      runExperiment(o, s, l, {
        progress: (p) => {
          assert.ok(p.done >= last)
          last = p.done
        },
        cancelled: () => last > 50,
      }),
    /cancelledRun/,
  )
  assert.ok(last < 500)
  const q = { id: 'X', kind: 'voltage' as const }
  near(+summarize({ ...q, reduce: 'rms' }, [3, -4], 1), Math.sqrt(12.5))
  near(+summarize({ ...q, reduce: 'mean' }, [3, -4], 1), -0.5)
  near(+summarize({ ...q, reduce: 'fallTime', threshold: 2 }, [4, 4, 0], 1), 1.5)
  assert.throws(() => axisValues({ kind: 'log', start: 0, stop: 1, count: 4 }), /badRange/)
  assert.deepEqual(axisValues({ kind: 'linear', start: 4, stop: 0, count: 3 }), [4, 2, 0])
  o.axes = [{ id: 'P2', key: 'period', range: { kind: 'linear', start: 1, stop: 1024, count: 1024 } }]
  assert.throws(() => planExperiments(o, s, l), /complex/)
  o.axes = []
  o.events = [{ step: 2, id: 'P3', key: 'initialValue', value: 4 }]
  assert.throws(() => planExperiments(o, s, l), /badRange/)
  o.events = []
  o.signals[0].id = 'gone'
  assert.throws(() => planExperiments(o, s, l), /lostProbe/)
})
test('saved experiments survive project and package round trips including pasted ID conflicts', () => {
  const source = example(),
    s = source.sheets[0]
  s.experiments = [truthBaseline(s, l, 'test')]
  const saved = readFile(serialize(source))
  assert.ok(saved.format === 'ewb')
  assert.equal(saved.sheets[0].experiments?.[0].checks.length, 16)
  const pkg = readFile(serialize(portable(source, s, s.circuit, false, true)))
  assert.ok(pkg.format === 'ewbs')
  const target = project('dest', structuredClone(s))
  const imported = insertPackage(target, pkg, { x: 1200, y: 100 }, { w: 1400, h: 900 }).doc.sheets[0]
  const tests = imported.experiments!
  assert.equal(tests.length, 2)
  assert.notEqual(tests[0].signals[0].id, tests[1].signals[0].id)
  for (const o of tests) assert.equal(statusOf(runExperiment(o, imported, l)), 'testPass')
})
test('Importing on an emptied test fixture preserves saved checks and never retargets missing probes', () => {
  const doc = example(),
    s = doc.sheets[0]
  s.experiments = [truthBaseline(s, l, 'Original')]
  const pkg = portable(doc, s, s.circuit, false, true)
  const emptied = project('Target', { ...s, circuit: { parts: [], wires: [] } })
  const target = insertPackage(emptied, pkg, { x: 0, y: 0 }, { w: 1000, h: 700 }).doc.sheets[0]
  const tests = target.experiments!
  assert.equal(tests.length, 2)
  assert.equal(tests[0].id, s.experiments[0].id)
  assert.throws(() => planExperiments(tests[0], target, l), /lostProbe/)
  assert.equal(statusOf(runExperiment(tests[1], target, l)), 'testPass')
})

test('DC sweeps avoid time and reactance parameters, while AC and transient cases retain them', () => {
  const s = labSheet('analog', t)
  const fields = (mode: 'analog' | 'dc' | 'frequency') => dimensionsFor(s, l, mode).map((o) => o.key)
  assert.ok(!fields('dc').includes('capacitance'))
  assert.ok(!fields('dc').includes('delay'))
  assert.ok(fields('dc').includes('leakage'))
  assert.ok(fields('frequency').includes('capacitance'))
  assert.ok(!fields('frequency').includes('delay'))
  assert.ok(fields('analog').includes('delay'))
})
