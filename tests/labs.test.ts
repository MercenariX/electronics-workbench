import assert from 'node:assert/strict'
import test from 'node:test'
import { labSheet, cmosLab } from '../src/core/labs'
import {
  wire,
  part,
  library,
  pinsFor,
  geometry,
  project,
  type Part,
  type Circuit,
  type Definition,
} from '../src/core/model'
import { magnetic, connect } from '../src/core/magnet'
import { remove } from '../src/core/edit'
import { exportSelection, portList, readFile, serialize, merge, bundle } from '../src/core/packages'
import { activeField } from '../src/core/parameters'
import { validParams, parseSI, eng, extra, specs, domain } from '../src/core/devices'
import { complete, mapped } from '../src/core/variants'
import { wave, waveStats } from '../src/simulation/wave'
import { analog } from '../src/simulation/analog'
import { dcLogic } from '../src/simulation/bridge'
import { simulate } from '../src/simulation/digital'
import { combinational, table } from '../src/simulation/logic'
import { evaluate } from '../src/simulation/digital'
import { initialize } from './legacyFixture'
import { path, lengthOf } from '../src/core/metric'
import { translate, messages } from '../src/locales/catalog'
const l = new Map(),
  t = translate(0)
const device = (type: string, id: string, x = 0, y = 0, params?: Part['params']) => ({
  ...part(type, { x, y }, id),
  id,
  params,
})
const link = (a: string, b: string) => {
  const pin = (x: string) => ({ id: x.split('.')[0], pin: x.split('.')[1] })
  return wire(pin(a), pin(b))
}
const near = (a: number, b: number, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' != ' + b)
test('magnet works in screen pixels, separates domains, splits and heals only the connected net', () => {
  const c = {
    parts: [device('high', 'H', -150), device('output', 'O', 150), device('output', 'B', 50, 120)],
    wires: [link('H.Y', 'O.A')],
  }
  const g = geometry(c, l)
  assert.equal(magnetic(g, c, { x: 0, y: 6 }, 2, 10), undefined)
  assert.equal(magnetic(g, c, { x: 0, y: 4 }, 2, 10, 'analog'), undefined)
  assert.equal(magnetic(g, c, { x: 0, y: 4 }, 2, 10)!.segment, c.wires[0].id)
  const a = magnetic(g, c, { x: -3, y: 120 }, 2, 10)!,
    b = magnetic(g, c, { x: 0, y: 3 }, 2, 10)!
  const next = connect(c, l, a, b, [])
  assert.equal(c.parts.length, 3)
  assert.equal(next.parts.filter((p) => p.automatic).length, 1)
  assert.equal(next.wires.length, 3)
  assert.equal(simulate(next, l).result.values.get('B.A'), '1')
  const restored = remove(next, ['B'])
  assert.equal(restored.wires.length, 1)
  assert.equal(restored.parts.length, 2)
  assert.equal(simulate(restored, l).result.values.get('O.A'), '1')
})
test('all device defaults validate, fields are translated, and engineering prefixes round trip', () => {
  for (const k of extra) assert.equal(Object.hasOwn(messages, k), domain(k) !== 'thermal', k)
  for (const k of [...extra, 'nand', 'input', 'output']) {
    const p = device(k, 'X')
    assert.ok(validParams(p), k)
    if (domain(k) === 'thermal') continue
    for (const f of Object.keys(specs(k)).filter(activeField))
      assert.ok(f.startsWith('word') || Object.hasOwn(messages, f), f)
  }
  near(parseSI('1.2 kΩ', 'Ω'), 1200)
  near(parseSI('50 µA', 'A'), 0.00005)
  near(parseSI('1,25 cm', 'm'), 0.0125)
  near(parseSI(eng(2.2e-12, 'F'), 'F'), 2.2e-12, 1e-18)
  assert.ok(!validParams(device('resistor', 'R', 0, 0, { resistance: 0 })))
  assert.ok(!validParams(device('nand', 'U', 0, 0, { vil: 4, vih: 3 })))
  assert.ok(!validParams(device('acv', 'V', 0, 0, { wave: 5, rise: 0.1 })))
  assert.ok(!validParams(device('input', 'A', 0, 0, { bits: 3, value: 8 })))
})
test('8-input NAND, inversion, bus pin order, thresholding and inertial delay', () => {
  const p = device('nand', 'U', 0, 0, { inputs: 8 })
  assert.equal(pinsFor(p, l).length, 9)
  assert.deepEqual(combinational(p, Array(8).fill('1'), evaluate), ['0'])
  assert.deepEqual(
    combinational({ ...p, params: { ...p.params, inverted: 128 } }, Array(8).fill('1'), evaluate),
    ['1'],
  )
  const c = {
    parts: [
      device('input', 'A', 0, 0, { bits: 4, value: 10, vHigh: 1.7 }),
      device('output', 'B', 0, 0, { bits: 4 }),
    ],
    wires: ['', '1', '2', '3'].map((k) => link('A.Y' + k, 'B.A' + k)),
  }
  const r = simulate(c, l).result
  assert.equal(r.values.get('B.A1'), 'X')
  assert.equal(r.volts!.get('B.A1'), 1.7)
  assert.equal(r.values.get('B.A'), '0')
  const delay = {
    parts: [device('high', 'A'), device('buf', 'B', 0, 0, { riseDelay: 2e-9 })],
    wires: [link('A.Y', 'B.A')],
  }
  const m = simulate(delay, l)
  assert.equal(m.result.values.get('B.Y'), 'X')
  assert.equal(simulate(delay, l, 1, m.state).result.values.get('B.Y'), 'X')
  assert.equal(simulate(delay, l, 2, m.state).result.values.get('B.Y'), '1')
})
test('compact Boolean cubes prove coverage and reject overlapping, malformed or missing rows', () => {
  const rules = [
    { when: '0-', then: 'Z' },
    { when: '1-', then: 'X' },
  ]
  assert.ok(complete(rules, 2, 1))
  assert.equal(table(rules, ['0', '1'])[0], 'Z')
  assert.equal(table(rules, ['1', '0'])[0], 'X')
  assert.ok(complete([{ when: '-'.repeat(32), then: '0' }], 32, 1))
  assert.ok(!complete([...rules, { when: '11', then: '1' }], 2, 1))
  assert.ok(!complete(rules.slice(1), 2, 1))
  assert.ok(!complete([{ when: '--', then: '2' }], 2, 1))
})
test('DC transistor schematic drives the external NAND, and only the selected model runs', () => {
  const { s, def } = cmosLab()
  const lib = library([def]),
    run = dcLogic(def.circuit, lib, def.ports)
  for (const a of [0, 1] as const)
    for (const b of [0, 1] as const) {
      s.circuit.parts[0].level = a
      s.circuit.parts[1].level = b
      const expected = a && b ? '0' : '1'
      assert.equal(run([a ? '1' : '0', b ? '1' : '0'])[0], expected)
      assert.equal(simulate(s.circuit, lib).result.values.get('Y.A'), expected)
    }
  def.rules = [{ when: '--', then: '1' }]
  def.useTable = true
  assert.equal(simulate(s.circuit, lib).result.values.get('Y.A'), '1')
  const inst = s.circuit.parts[2]
  inst.overrides = { Q3_onR: 10 }
  assert.equal(mapped(def, inst).parts.find((p) => p.id === 'Q3')!.params?.onR, 10)
  assert.equal(def.circuit.parts.find((p) => p.id === 'Q3')!.params, undefined)
  const pkg = bundle(s.circuit, lib)
  const restored = exportSelection(pkg, new Set(['/U1']))
  assert.equal(restored.defs.length, 0)
  assert.equal(simulate(restored.circuit, l).result.values.get('Y.A'), '0')
  assert.equal(inst.impl, def.id)
  assert.equal(readFile(serialize(pkg)).defs.length, 1)
})
test('recursive custom implementations, selective nested export and collision-safe remapping', () => {
  const { s, def } = cmosLab()
  const outer: Definition = {
    id: 'wrapper',
    version: 1,
    description: '',
    name: 'Wrapped NAND',
    ports: portList(s.circuit),
    circuit: s.circuit,
  }
  const c = { parts: [device('wrapper', 'Z')], wires: [] }
  const pkg = bundle(c, library([def, outer]))
  assert.equal(pkg.defs.length, 2)
  assert.equal(exportSelection(pkg, new Set(['wrapper/U1'])).defs.length, 1)
  const result = merge([{ ...def, description: 'local version' }], pkg)
  assert.equal(result.defs.length, 3)
  assert.notEqual(result.defs[2].circuit.parts[2].impl, def.id)
  assert.equal(result.defs[0].description, 'local version')
  assert.doesNotThrow(() => serialize(bundle(result.circuit, library(result.defs))))
})
test('waveform phase, offset, amplitude, RMS, pulse edges, deterministic noise and custom interpolation', () => {
  const p = device('acv', 'V', 0, 0, { wave: 0, amplitude: 2, offset: 1, freq: 1 })
  near(wave(p, 0.25), 3)
  near(waveStats(p).rms, Math.sqrt(3))
  p.params = { wave: 5, freq: 1, rise: 0.1, fall: 0.1, duty: 40, amplitude: 4 }
  near(wave(p, 0.05), 2)
  near(wave(p, 0.35), 2)
  near(waveStats(p).width, 0.4)
  p.params = { wave: 7 }
  near(wave(p, 0.9), wave(p, 0.9))
  p.params = { wave: 8, freq: 1, amplitude: 1 }
  p.samples = [-1, 1]
  near(wave(p, 0.25), 0)
  near(waveStats(p).rms, 1 / Math.sqrt(3))
})
function load(type: string): Circuit {
  return {
    parts: [device(type, 'V'), device('ground', 'G'), device('resistor', 'R')],
    wires: [link('V.P', 'R.P'), link('V.N', 'R.N'), link('R.N', 'G.G')],
  }
}
test('KCL, source impedance, signed wire flow, dissipation and ground diagnostics', () => {
  const c = load('dcv'),
    result = analog(c, l, 0, 0.001),
    r = result.readings.get('R')!
  near(r.i, 5 / 1000.01)
  near(r.heat, r.i ** 2 * 1000)
  near(result.flow.get(c.wires[0].id)!, r.i)
  near(result.flow.get(c.wires[1].id)!, -r.i)
  const ac = analog(load('aci'), l, 0.00025, 0.00001)
  near(ac.readings.get('R')!.v, 1 / 1.000001)
  const floating = analog(remove(c, ['G']), l, 0, 0.001)
  near(floating.readings.get('R')!.i, r.i)
  assert.equal(floating.localVoltageReferences?.get('R.N'), 'V.N')
  assert.throws(
    () => analog({ ...c, parts: [...c.parts, device('resistor', 'R2')] }, l, 0, 0.001),
    /singular/,
  )
})
test('backward Euler RC filter follows analytical step within integration tolerance', () => {
  const c = labSheet('analog', t).circuit
  let s = analog(c, l, 0, 1e-6)
  for (let j = 1; j < 100; j++) s = analog(c, l, j * 1e-6, 1e-6, s)
  near(s.readings.get('V2')!.v, 5 * (1 - Math.exp(-1)), 0.012)
})
test('analog example reopens with settings intact', () => {
  for (const mode of ['analog'] as const) {
    const s = labSheet(mode, t),
      doc = project('lab', s)
    assert.deepEqual(readFile(serialize(doc)), JSON.parse(JSON.stringify(doc)))
  }
})
test('ohmmeter injects a test current and rejects powered circuits', () => {
  const c = load('ohmmeter')
  near(analog(c, l, 0, 0.01).readings.get('V')!.ohms!, 1000)
  c.parts.push(device('dcv', 'V2'))
  assert.throws(() => analog(c, l, 0, 0.01), /ohmError/)
})
test('sample and hold tracks only with the control above its threshold', () => {
  const c = load('dcv')
  c.parts.push(device('sampleHold', 'SH'), device('dcv', 'CLK'))
  c.wires.push(link('CLK.N', 'G.G'), link('CLK.P', 'SH.CLK'), link('SH.IN', 'V.P'), link('SH.G', 'G.G'))
  const state = analog(c, l, 0, 1e-4)
  near(state.readings.get('SH')!.v, 5 / 1.00001)
  c.parts[0].params = { dc: 2 }
  c.parts.at(-1)!.params = { dc: 0 }
  near(analog(c, l, 1e-4, 1e-4, state).readings.get('SH')!.v, 5 / 1.00001)
})
test('series current limiter and latched semiconductor switches carry the expected current', () => {
  for (const type of ['currentLimit', 'triac', 'scr']) {
    const c = load('dcv')
    c.parts.push(device(type, 'K'))
    c.parts[2].params = { resistance: 100 }
    c.wires.splice(0, 1, link('V.P', 'K.P'), link('K.N', 'R.P'))
    if (type !== 'currentLimit') {
      c.parts.push(device('dcv', 'CLK', 0, 0, { dc: 6 }))
      c.wires.push(link('CLK.P', 'K.G'), link('CLK.N', 'G.G'))
    }
    const state = analog(c, l, 0, 1e-4)
    const expected = type === 'currentLimit' ? 0.01 : 5 / 100.51
    near(state.readings.get('R')!.i, expected)
    if (type !== 'currentLimit') {
      c.parts.at(-1)!.params = { dc: 0 }
      near(analog(c, l, 0.0001, 0.0001, state).readings.get('R')!.i, expected)
    }
  }
})
test('each additional electrical model stamps a grounded fixture without NaN', () => {
  for (const type of extra) {
    if (domain(type) !== 'analog' || type === 'ground' || type === 'analogPort' || type === 'ohmmeter')
      continue
    const p = device(type, 'X'),
      g = device('ground', 'G')
    const c = { parts: [p, g], wires: pinsFor(p, l).map((pin) => link('X.' + pin.id, 'G.G')) }
    const out = analog(c, l, 0, 0.001).readings.get('X')!
    assert.ok([out.v, out.i, out.p, out.heat].every(Number.isFinite), type)
  }
})
test('bound discrete values and conditional visibility reject malformed references', () => {
  const { s, def } = cmosLab()
  def.bindings![0].allowed = [0.1, 0.2]
  def.bindings!.push({
    name: 'Q4',
    description: '',
    value: 0.1,
    min: 0.001,
    max: 100,
    target: 'Q4',
    field: 'onR',
    visible: { index: 0, equals: 0.2 },
  })
  const pkg = bundle(s.circuit, library([def]))
  assert.doesNotThrow(() => serialize(pkg))
  s.circuit.parts[2].overrides = { Q3_onR: 0.25 }
  assert.throws(() => serialize(pkg))
  s.circuit.parts[2].overrides = { Q3_onR: 0.2 }
  def.bindings![1].visible = { index: 1, equals: 0.2 }
  assert.throws(() => serialize(pkg))
})
test('splitting and healing a calibrated trace preserves pad positions, length, and original bends', () => {
  const c = initialize(
    {
      parts: [
        device('input', 'A', -265, -95),
        device('output', 'Y', 265, -95),
        device('input', 'B', -265, 95),
        device('output', 'Z', 265, 95),
      ],
      wires: [link('A.Y', 'Y.A'), link('B.Y', 'Z.A')],
    },
    l,
    0.0001,
  )
  const w = c.wires[0],
    a = c.parts[0]
  a.physical!.pads = { Y: { x: 0.0008, y: 0.0002 } }
  w.trace!.via = [
    { x: -0.014, y: -0.003 },
    { x: 0.004, y: -0.003 },
  ]
  const original = path(c, w),
    length = lengthOf(original)
  const g = geometry(c, l),
    pin = magnetic(g, c, g.pins.get('Z.A')!, 1, 15)!,
    target = magnetic(g, c, { x: 20, y: -95 }, 1, 15)!
  assert.ok(target.segment)
  const branched = connect(c, l, pin, target, [])
  const sum = branched.wires
    .filter((o) => o.trace && o.id !== c.wires[1].id)
    .reduce((r, w) => r + lengthOf(path(branched, w)), 0)
  near(sum, length, 1e-12)
  const result = remove(branched, [branched.wires.at(-1)!.id])
  const restored = result.wires.find((o) => o.id === w.id)!
  assert.deepEqual(path(result, restored), original)
})
test('temperature-dependent capacitance conserves charge with the source disconnected', () => {
  const cap = device('capacitor', 'C', 0, 0, {
    capacitance: 0.00001,
    leakage: 1e12,
    initialV: 5,
    tempco: 4000,
    temp: 25,
  })
  const c = { parts: [cap, device('ground', 'G')], wires: [link('G.G', 'C.N')] }
  const before = analog(c, l, 0, 0.001)
  near(before.readings.get('C')!.v, 5)
  cap.params!.temp = 75
  const after = analog(c, l, 0.001, 0.001, before)
  near(after.readings.get('C')!.v, 5 / 1.2)
})

test('pin capacitances load their entire net in either wiring order and add to the common delay', () => {
  const p = device('input', 'A', 0, 0, { driverR: 1000, propDelay: 1e-9 })
  p.level = 1
  const c = {
    parts: [p, device('buf', 'B', 0, 0, { loadC: 1e-12 }), device('buf', 'C', 0, 0, { loadC: 1e-12 })],
    wires: [link('A.Y', 'B.A'), link('B.A', 'C.A')],
  }
  for (const direction of [0, 1]) {
    if (direction) c.wires = c.wires.map((o) => ({ ...o, a: o.b, b: o.a }))
    const start = simulate(c, l)
    assert.equal(simulate(c, l, 2, start.state).result.values.get('B.Y'), '0')
    assert.equal(simulate(c, l, 3, start.state).result.values.get('C.Y'), '1')
  }
})
test('bus source delays are independent for rising and falling bits', () => {
  const p = device('input', 'A', 0, 0, {
    bits: 2,
    initialValue: 1,
    value: 2,
    riseDelay: 2e-9,
    fallDelay: 1e-9,
  })
  const c = { parts: [p], wires: [] }
  const start = simulate(c, l)
  const bits = (s: typeof start) => [s.result.values.get('A.Y1'), s.result.values.get('A.Y')].join('')
  assert.equal(bits(start), '01')
  const next = simulate(c, l, 1, start.state)
  assert.equal(bits(next), '00')
  assert.equal(bits(simulate(c, l, 2, next.state)), '10')
})

import { operatingPoint, acSweep } from '../src/simulation/frequency'
test('MOS gate parasitics set a measurable input pole without generating fictitious heat', () => {
  const c = {
    parts: [
      device('dcv', 'V', 0, 0, { dc: 1, impedance: 1000 }),
      device('nmos', 'M', 0, 0, { ctrlCap: 80e-12, reverseCap: 20e-12 }),
      device('ground', 'G'),
    ],
    wires: [link('V.P', 'M.G'), link('V.N', 'G.G'), link('M.S', 'G.G'), link('M.D', 'G.G')],
  }
  const t = 1e-7
  const s = analog(c, l, t, t)
  near(s.nodes.get('M.G')!, 0.5)
  near(s.readings.get('M')!.heat, 0)
  const f = 1 / (2 * Math.PI * t)
  const first = acSweep(operatingPoint(c, l), 'V', 'M.G', 'G.G', f, f * 10, 2)[0]
  near(first.gain, Math.SQRT1_2)
  near(first.phase, -45)
})
test('thermal junction slope changes the channel threshold at the given temperature', () => {
  const c = {
    parts: [
      device('dcv', 'V', 0, 0, { dc: 1.8 }),
      device('nmos', 'M', 0, 0, { threshold: 2, junctionSlope: -0.003, temp: 25 }),
      device('ground', 'G'),
    ],
    wires: [link('V.P', 'M.G'), link('V.P', 'M.D'), link('V.N', 'G.G'), link('M.S', 'G.G')],
  }
  const cold = analog(c, l, 0, 1).readings.get('M')!.i
  c.parts[1].params!.temp = 125
  const hot = analog(c, l, 0, 1).readings.get('M')!.i
  assert.ok(hot > 100 * cold)
})
test('linear regulator conserves current and dissipates the actual forward loss in regulation and dropout', () => {
  for (const dc of [9, 4, 0.5]) {
    const c = {
      parts: [
        device('dcv', 'V', 0, 0, { dc }),
        device('regulator', 'L'),
        device('resistor', 'R', 0, 0, { resistance: 100 }),
        device('ground', 'G'),
      ],
      wires: [
        link('V.P', 'L.IN'),
        link('V.N', 'G.G'),
        link('L.OUT', 'R.P'),
        link('R.N', 'G.G'),
        link('L.G', 'G.G'),
      ],
    }
    const r = analog(c, l, 0, 1e-4).readings
    const reg = r.get('L')!,
      source = r.get('V')!,
      load = r.get('R')!
    near(load.i, dc === 9 ? 5 / 100.1 : dc > 1 ? (dc - 1) / 100.11 : 0, 1e-8)
    near(-source.i, load.i, 1e-8)
    near(reg.heat, (source.v - load.v) * load.i, 1e-8)
    near(source.p + reg.p + load.p, 0, 1e-8)
  }
})
