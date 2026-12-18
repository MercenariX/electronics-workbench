import assert from 'node:assert/strict'
import test from 'node:test'
import {
  part,
  pinsFor,
  wire,
  library,
  type Part,
  type Definition,
  type Circuit,
} from '../src/core/model'
import { analog } from '../src/simulation/analog'
import { simulate } from '../src/simulation/digital'
import { fragment, portList, readFile, serialize, exportSelection, bundle } from '../src/core/packages'
import { matches } from '../src/core/variants'
const device = (type: string, id: string, params?: Part['params']): Part => ({
  ...part(type, { x: 0, y: 0 }, id),
  id,
  params,
})
const link = (s: string, t: string) => {
  const pin = (k: string) => {
    const [id, pin] = k.split('.')
    return { id, pin }
  }
  return wire(pin(s), pin(t))
}
const near = (a: number, b: number, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const ports = [device('analogPort', 'P'), device('analogPort', 'N')]
ports[0].flip = true
function model(c: Circuit, id: string): Definition {
  return {
    kind: 'analog',
    id,
    name: id,
    circuit: c,
    version: 1,
    description: '',
    ports: portList(c).map((q) => ({ ...q, id: 'p' + q.name })),
  }
}
function load(p: Part, custom = false): Circuit {
  return {
    parts: [device('dcv', 'V'), device('ground', 'G'), p],
    wires: [
      link('V.P', p.id + (custom ? '.pP' : '.P')),
      link('V.N', p.id + (custom ? '.pN' : '.N')),
      link('V.N', 'G.G'),
    ],
  }
}
test('analog component construction exposes unconnected terminals and preserves domains', () => {
  const l = new Map(),
    r = device('resistor', 'R')
  const c = fragment({ parts: [r], wires: [] }, ['R'], l, true)
  const d = model(c, 'load')
  assert.deepEqual(
    d.ports.map((p) => p.name),
    ['P', 'N'],
  )
  l.set(d.id, d)
  assert.ok(matches(r, d, l))
  assert.equal(pinsFor(device('load', 'R1'), l)[1].domain, 'analog')
  assert.equal(matches(device('and', 'A'), d, l), false)
  assert.equal(matches(device('npn', 'Q'), d, l), false)
  const ckt = load(device('load', 'R1'), true)
  assert.doesNotThrow(() => serialize(bundle(ckt, l)))
  near(analog(ckt, l, 0, 1).readings.get('R1')!.i, 5 / 1000.01)
  const v = simulate(ckt, l).result
  assert.deepEqual(v.issues, [])
  assert.equal(v.values.size, 0)
})
test('two separately configured occurrences and a native substitution match a flat series load', () => {
  const inner = model(
    { parts: [...ports, device('resistor', 'R')], wires: [link('P.J', 'R.P'), link('R.N', 'N.J')] },
    'inner',
  )
  inner.bindings = [
    { target: 'R', field: 'resistance', name: 'R', description: '', min: 1, max: 1e6, value: 220 },
  ]
  const a = device('inner', 'A'),
    b = device('inner', 'B')
  a.overrides = { R_resistance: 330 }
  const series = model(
    { parts: [...ports, a, b], wires: [link('P.J', 'A.pP'), link('A.pN', 'B.pP'), link('B.pN', 'N.J')] },
    'series',
  )
  const l = library([inner, series])
  const r = device('resistor', 'X', { resistance: 1234 })
  r.impl = 'series'
  const c = load(r),
    pkg = bundle(c, l),
    copy = readFile(serialize(pkg))
  if (copy.format !== 'ewbs') throw Error()
  assert.equal(copy.defs.length, 2)
  const nested = analog(copy.circuit, library(copy.defs), 0, 0.001)
  const flat = analog(load(device('resistor', 'X', { resistance: 550 })), l, 0, 0.001)
  const expected = flat.readings.get('X')!,
    actual = nested.readings.get('X')!
  for (const k of ['v', 'i', 'p', 'heat'] as const) near(actual[k], expected[k])
  near(nested.nodes.get('X/A/R.N')!, (5 * 220) / 550.01)
  near(nested.flow.get(c.wires[0].id)!, expected.i)
  const original = exportSelection(pkg, new Set(['/X']))
  assert.deepEqual(original.defs, [])
  near(analog(original.circuit, l, 0, 0.001).readings.get('X')!.i, 5 / 1234.01)
  assert.equal(r.impl, 'series')
  series.ports[0].name = 'INVALID'
  assert.throws(() => serialize(pkg))
})

import { verifyRules } from '../src/simulation/verification'
test('two-bit interface pins retain order, identity, hierarchy and table checks', () => {
  const c = {
    parts: [device('input', 'U', { bits: 2 }), device('output', 'V', { bits: 2 })],
    wires: [link('U.Y', 'V.A'), link('U.Y1', 'V.A1')],
  }
  const ports = portList(c).map((q, i) => ({ ...q, id: 'p' + i }))
  const d: Definition = { id: 'bus', name: 'Bus', version: 1, circuit: c, description: '', ports }
  assert.deepEqual(
    ports.map((q) => q.name),
    ['U[0]', 'U[1]', 'V[0]', 'V[1]'],
  )
  assert.deepEqual(portList(c, d), ports)
  const spec = ['00', '01', '10', '11'].map((when) => ({ when, then: when }))
  const lib = library([d])
  assert.equal(verifyRules(c, lib, ports, [], spec), 'checkedTable')
  assert.deepEqual(verifyRules(c, lib, ports, [], [{ when: '--', then: '00' }]), {
    input: '01',
    actual: '01',
    expected: '00',
  })
  const outer = {
    parts: [device('bus', 'B'), ...c.parts],
    wires: [link('U.Y', 'B.p0'), link('U.Y1', 'B.p1'), link('B.p2', 'V.A'), link('B.p3', 'V.A1')],
  }
  assert.equal(verifyRules(outer, lib, ports, [], spec), 'checkedTable')
  d.rules = spec
  d.useTable = true
  assert.equal(verifyRules(outer, lib, ports, [], spec), 'checkedTable')
  assert.doesNotThrow(() => readFile(serialize(bundle(outer, lib))))
  d.ports.pop()
  assert.throws(() => serialize(bundle(outer, lib)))
})

test('a disabled driver contributes no voltage and different active supply rails conflict', () => {
  const tri = device('tri', 'T', { vHigh: 1.2 }),
    out = device('output', 'Y')
  const c = {
    parts: [device('high', 'H'), device('high', 'V'), device('low', 'L'), tri, out],
    wires: [link('H.Y', 'T.A'), link('L.Y', 'T.EN'), link('V.Y', 'Y.A'), link('T.Y', 'Y.A')],
  }
  let s = simulate(c, new Map()).result
  assert.equal(s.volts!.get('Y.A'), 5)
  assert.equal(s.values.get('Y.A'), '1')
  c.wires[1] = link('H.Y', 'T.EN')
  s = simulate(c, new Map()).result
  assert.ok(s.issues.includes('conflict'))
  assert.equal(s.values.get('Y.A'), 'X')
  c.wires.splice(2, 1)
  s = simulate(c, new Map()).result
  assert.equal(s.volts!.get('Y.A'), 1.2)
  assert.equal(s.values.get('Y.A'), 'X')
})

import {initialize} from './legacyFixture'
test('a table-only definition keeps legacy package data across save and load', () => {
  const c = { parts: [device('input', 'U'), device('output', 'V')], wires: [] }
  const housing = {
    width: 0.016,
    height: 0.009,
    depth: 0.003,
    thermalMass: 0.1,
    resAmbient: 20,
    power: 2,
    conductivity: 1.2,
  }
  const d: Definition = {
    id: 'table',
    name: 'Always enabled',
    version: 1,
    circuit: c,
    description: '',
    ports: portList(c),
    rules: [{ when: '-', then: '1' }],
    tableOnly: true,
    useTable: true,
    housing,
  }
  const lib = library([d])
  const ckt = initialize({ parts: [{ ...device('table', 'IC'), housing }], wires: [] }, lib, 0.005)
  near(ckt.parts[0].physical!.width, 0.016)
  near(ckt.parts[0].physical!.height, 0.009)
  const restored = readFile(serialize(bundle(ckt, lib)))
  assert.deepEqual(restored.defs[0].housing, housing)
  d.useTable = false
  assert.throws(() => serialize(bundle(ckt, lib)))
  d.useTable = true
  ckt.parts[0].housing!.thermalMass = -1
  assert.throws(() => serialize(bundle(ckt, lib)))
})
