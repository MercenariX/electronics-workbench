import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { example } from '../src/core/example'
import { cmosLab, labSheet } from '../src/core/labs'
import {
  type Part,
  type Sheet,
  type Definition,
  part,
  project,
  sheet,
  library,
  wire,
} from '../src/core/model'
import { readFile, serialize, portList } from '../src/core/packages'
import { initialExperiment } from '../src/core/experiments'
import { mark } from '../src/core/checkpoints'
import { beside, draft, portable } from '../src/core/spatial'
import { setDefault } from '../src/core/revisions'
import { contract } from '../src/simulation/contract'
import { runExperiment, statusOf } from '../src/simulation/experiments'
import { translate } from '../src/locales/catalog'

const t = translate(0)
const device = (type: string, id: string, x: number, y = 0): Part => ({
  ...part(type, { x, y }, id),
  id,
})
function link(a: string, b: string, via: number[][] = []) {
  const end = (s: string) => {
    const [id, pin] = s.split('.')
    return { id, pin }
  }
  return wire(
    end(a),
    end(b),
    via.map(([x, y]) => ({ x, y })),
  )
}
// Independent binary vectors, not a recording of the simulator's own output.
function binary(
  s: Sheet,
  inputs: string[],
  outputs: string[],
  expected: (bits: number[]) => number[],
  name: string,
) {
  const o = initialExperiment(s, lib, 'digital', name)
  o.steps = 2 ** inputs.length - 1
  o.signals = outputs.map((id) => ({ id, pin: 'A', kind: 'logic', reduce: 'last' }))
  for (let step = 0; step <= o.steps; step++) {
    const bits = inputs.map((id, i) => {
      const value = (step >> (inputs.length - 1 - i)) & 1
      o.events.push({ step, id, key: 'level', value })
      return value
    })
    expected(bits).forEach((v, signal) =>
      o.checks.push({ at: step, signal, op: '=', target: v ? '1' : '0' }),
    )
  }
  return o
}

const { def: transistor, s: gate } = cmosLab()
gate.name = 'NAND models'
const alternate = {
  parts: [
    device('input', 'A', -285, -85),
    device('input', 'B', -285, 85),
    device('and', 'G1', -75),
    device('not', 'G2', 90),
    device('output', 'Y', 280),
  ],
  wires: [link('A.Y', 'G1.A'), link('B.Y', 'G1.B'), link('G1.Y', 'G2.A'), link('G2.Y', 'Y.A')],
}
const ports = portList(alternate)
const gates: Definition = {
  id: 'AndInverter',
  name: 'AND + inverter',
  description: 'Y = ¬(A ∧ B)',
  version: 1,
  ports,
  association: { base: 'nand', inputs: 2, pins: Object.fromEntries(ports.map((p) => [p.id, p.name])) },
  circuit: alternate,
}
const lib = library([transistor, gates])
const u = gate.circuit.parts.find((p) => p.id === 'U1')!
u.overrides = { Q3_onR: 0.25 }
assert.deepEqual(contract(u, lib), { cases: 4 })
assert.deepEqual(contract({ ...u, impl: gates.id, overrides: undefined }, lib), { cases: 4 })
gate.experiments = [binary(gate, ['A', 'B'], ['Y'], ([a, b]) => [1 - a * b], 'NAND • 4 combinations')]
const doc = project('Engineering tests', gate)
doc.defs = [transistor, gates]
const region = beside(doc, gate, draft(transistor, lib, { w: 1000, h: 680 }), lib)
region.name = 'CMOS network'
doc.sheets.push(region)
const adder = example().sheets[0]
adder.experiments = [
  binary(
    adder,
    ['A', 'B', 'Cin'],
    ['Sum', 'Cout'],
    ([a, b, c]) => [(a + b + c) % 2, Math.floor((a + b + c) / 2)],
    'Addition • 8 combinations',
  ),
]
const en = device('input', 'EN', -245, -115)
en.level = 1
const clk = device('clock', 'CLK', -245, 115)
clk.period = 1
const counter = sheet('Counter', {
  parts: [
    en,
    device('input', 'RST', -245),
    clk,
    device('count4', 'U1', 0),
    device('sevenSegment', 'HEX1', 235),
  ],
  wires: [
    ...['EN', 'RST', 'CLK'].map((id) => link(id + '.Y', 'U1.' + id)),
    ...[0, 1, 2, 3].map((k) => link('U1.Q' + k, 'HEX1.D' + k)),
  ],
})
const count = initialExperiment(counter, lib, 'digital', 'Count, reset, hold and wrap')
count.steps = 41
count.signals = [
  ...['CLK', 'RST', 'EN'].map((id) => ({
    id,
    pin: 'Y',
    kind: 'logic' as const,
    reduce: 'last' as const,
  })),
  ...[0, 1, 2, 3].map((i) => ({
    id: 'U1',
    pin: 'Q' + i,
    kind: 'logic' as const,
    reduce: 'last' as const,
  })),
]
count.events = [
  { id: 'RST', key: 'level', value: 1, step: 3 },
  { id: 'RST', key: 'level', value: 0, step: 4 },
  { id: 'EN', key: 'level', value: 0, step: 7 },
  { id: 'EN', key: 'level', value: 1, step: 11 },
]
count.axes = [{ id: 'U1', key: 'initialValue', range: { kind: 'list', values: [0, 1, 14, 15] } }]
let state = 0
for (let at = 3; at <= count.steps; at++) {
  if (at > 3 && at % 2 && (at < 7 || at >= 11)) state = (state + 1) % 16
  for (let k = 0; k < 4; k++)
    count.checks.push({ at, signal: k + 3, op: '=', target: (state >> k) & 1 ? '1' : '0' })
}
counter.experiments = [count]

const rc = labSheet('analog', t)
rc.name = 'RC filter'
const freq = initialExperiment(rc, lib, 'frequency', 'Gain and phase • two decades')
const corner = 1 / (2 * Math.PI * 1e3 * 1e-7)
freq.axes = [
  { id: '@', key: 'hz', range: { kind: 'log', start: corner / 10, stop: corner * 10, count: 21 } },
]
freq.signals.push({ id: '@', kind: 'phase', reduce: 'last' })
freq.checks = [
  { signal: 0, op: '≤', target: 0 },
  { signal: 1, op: '≥', target: -90 },
]
const rise = initialExperiment(rc, lib, 'analog', 'Capacitance • 2.5 V crossing')
rise.dt = 1e-6
rise.steps = 400
rise.signals = [
  { id: 'C1', kind: 'voltage', reduce: 'riseTime', threshold: 2.5 },
  { id: 'R1', kind: 'current', reduce: 'maximum' },
]
rise.axes = [
  {
    id: 'C1',
    key: 'capacitance',
    range: { kind: 'list', values: [22e-9, 47e-9, 100e-9, 220e-9, 470e-9] },
  },
]
rise.events = [
  { id: 'V1', key: 'amplitude', step: 0, value: 0 },
  { id: 'V1', key: 'offset', step: 10, value: 5 },
]
rise.checks = [
  { at: 0, until: 9, signal: 0, op: '=', target: 0, tolerance: 1e-6 },
  { signal: 0, op: '≤', target: 350e-6 },
]
rc.experiments = [freq, rise]
const divider = labSheet('analog', t)
divider.name = 'Divider'
const load = divider.circuit.parts[2]
load.type = 'resistor'
load.id = load.ref = 'R2'
load.params = { resistance: 2000 }
for (const w of divider.circuit.wires) for (const pin of [w.a, w.b]) if (pin.id === 'C1') pin.id = 'R2'
const source = divider.circuit.parts[0]
source.type = 'dcv'
source.params = { dc: 5 }
const dc = initialExperiment(divider, lib, 'dc', 'Current and power • R × V')
dc.axes = [
  { id: 'R1', key: 'resistance', range: { kind: 'linear', start: 500, stop: 2500, count: 9 } },
  { id: 'V1', key: 'dc', range: { kind: 'list', values: [3, 5, 9] } },
]
dc.signals = [
  { id: 'R1', kind: 'current', reduce: 'last' },
  { id: 'R1', kind: 'power', reduce: 'last' },
  { id: 'R2', kind: 'voltage', reduce: 'last' },
]
dc.checks = [{ signal: 1, op: '≤', target: 0.011 }]
divider.experiments = [dc]

doc.sheets.push(adder, counter, rc, divider)
const saved = mark(setDefault(doc, 'nand', transistor.id), 'Initial configuration')
const text = serialize(saved)
const loaded = readFile(text)
assert.ok(loaded.format === 'ewb')
let runs = 0,
  checks = 0
for (const s of loaded.sheets)
  for (const o of s.experiments ?? []) {
    const r = runExperiment(o, s, library(loaded.defs))
    console.log(
      s.name,
      o.name,
      statusOf(r),
      r.runs.length,
      r.checked,
      r.runs[0].summary,
      r.runs.at(-1)?.summary,
    )
    assert.equal(
      statusOf(r),
      'testPass',
      JSON.stringify(r.runs.find((k) => k.error || k.failed)?.failures.slice(0, 2)) ??
        r.runs.find((k) => k.error)?.error,
    )
    runs += r.runs.length
    checks += r.checked
  }
const pkg = serialize(portable(saved, gate, gate.circuit, true, true))
assert.equal(readFile(pkg).defs.length, 2)
mkdirSync('examples', { recursive: true })
writeFileSync('examples/Engineering-Tests.ewb', text)
writeFileSync('examples/Gate-Variants.ewbs', pkg)
console.log(runs, 'simulations and', checks, 'checks after export and re-open')
