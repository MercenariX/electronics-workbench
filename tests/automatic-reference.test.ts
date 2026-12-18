import assert from 'node:assert/strict'
import test from 'node:test'
import { library, part, wire } from '../src/core/model'
import { analog } from '../src/simulation/analog'
import { frequencyPoint, operatingPoint } from '../src/simulation/frequency'

const l = library([])
const dev = (type: string, id: string, params?: Record<string, number>) => ({ ...part(type, { x: 0, y: 0 }, id), id, params })
const link = (a: string, b: string) => {
  const end = (s: string) => ({ id: s.split('.')[0], pin: s.split('.')[1] })
  return wire(end(a), end(b))
}
function loop(source: string, prefix = '') {
  const v = prefix + 'V', r = prefix + 'R', m = prefix + 'M'
  return {
    parts: [dev(source, v), dev('resistor', r), dev('voltmeter', m)],
    wires: [link(v + '.P', r + '.P'), link(v + '.N', r + '.N'), link(m + '.P', r + '.P'), link(m + '.N', r + '.N')],
  }
}
const near = (a: number | undefined, b: number | undefined) =>
  assert.ok(a !== undefined && b !== undefined && Math.abs(a - b) < 1e-8, [a, b].join(' / '))

test('floating battery and AC loops retain same differential, current and direction as physically grounded loops', () => {
  for (const source of ['battery', 'dcv', 'acv', 'aci']) {
    const c = loop(source)
    const ground = link('V.P', 'G.G')
    const anchored = { parts: [...c.parts, dev('ground', 'G')], wires: [...c.wires, ground] }
    const physical = analog(anchored, l, 0.00025, 1e-5)
    const floating = analog(c, l, 0.00025, 1e-5)
    assert.ok(Math.abs(floating.readings.get('M')!.v) > 0.001)
    near(floating.readings.get('M')!.v, physical.readings.get('M')!.v)
    near(floating.readings.get('R')!.i, physical.readings.get('R')!.i)
    near(floating.flow.get(c.wires[0].id), physical.flow.get(c.wires[0].id))
    near(floating.nodes.get('V.N'), 0)
    near(physical.nodes.get('V.P'), 0)
    assert.equal(floating.localVoltageReferences?.get('M.P'), 'V.N')
    assert.equal(physical.localVoltageReferences?.size, 0)
    assert.equal(c.parts.length, 3)
  }
})

test('an ideal meter never joins isolated local references or defines a voltage between them', () => {
  const a = loop('battery', 'A'), b = loop('dcv', 'B')
  const c = {
    parts: [...a.parts, ...b.parts, dev('voltmeter', 'X')],
    wires: [...a.wires, ...b.wires, link('X.P', 'AR.P'), link('X.N', 'BR.P')],
  }
  const bias = operatingPoint(c, l)
  const s = bias.result
  assert.equal(s.localVoltageReferences?.get('X.P'), 'AV.N')
  assert.equal(s.localVoltageReferences?.get('X.N'), 'BV.N')
  assert.ok(s.undefinedVoltage?.has('X'))
  assert.ok(Number.isNaN(s.readings.get('X')?.v))
  assert.equal(s.readings.get('X')?.i, 0)
  assert.throws(() => frequencyPoint(bias, 'AV', 'X.P', 'X.N', 100), /differentReference/)
  const ground = {
    parts: [...c.parts, dev('ground', 'GA'), dev('ground', 'GB')],
    wires: [...c.wires, link('AV.N', 'GA.G'), link('BV.N', 'GB.G')],
  }
  near(analog(ground, l, 0, Infinity).readings.get('X')!.v, 4 - 4 * (0.01 / 1000.01))
})

test('a disconnected voltmeter terminal stays undefined without masking a valid source loop', () => {
  const c = loop('battery')
  const s = analog({ ...c, wires: c.wires.slice(0, 3) }, l, 0, Infinity)
  assert.equal(s.nodes.has('M.N'), false)
  assert.ok(s.undefinedVoltage?.has('M'))
  assert.ok(Number.isFinite(s.readings.get('R')?.v))
})

test('no-Ground unknown devices, bare meters and passive-only boards do not get artificial voltage references', () => {
  for (const type of ['resistor', 'voltmeter', 'voltageRail', 'timer555']) {
    assert.throws(() => analog({ parts: [dev(type, 'X')], wires: [] }, l, 0, Infinity), /groundNeeded/)
  }
  const c = loop('battery')
  const junctions = [dev('junction', 'J1'), dev('junction', 'J2')]
  const s = analog({ parts: [...c.parts, ...junctions], wires: [...c.wires, link('J1.J', 'J2.J')] }, l, 0, Infinity)
  assert.equal(s.nodes.has('J1.J'), false)
})
