import test from 'node:test'
import assert from 'node:assert/strict'
import { type Circuit, type Part, geometry, part, project, sheet, wire } from '../src/core/model'
import { serialize, readFile } from '../src/core/packages'
import { connect } from '../src/core/magnet'
import { planPlacement, attachPlacement, wireHit } from '../src/core/wirePlacement'
import { operatingPoint } from '../src/simulation/frequency'
import { simulate } from '../src/simulation/digital'
const lib = new Map()
const device = (type: string, id: string, x: number, y = 0): Part => ({
  ...part(type, { x, y }, id),
  id,
})
function contact(c: Circuit, id: string, pin: string) {
  const point = geometry(c, lib).pins.get(id + '.' + pin)!
  return { end: { id, pin }, point, domain: point.domain ?? 'digital' }
}
function loaded(c: Circuit) {
  const saved = readFile(serialize(project('IO', sheet('test', c))))
  assert.ok(saved.format === 'ewb')
  return saved.sheets[0].circuit
}
const near = (value: number, expected: number) =>
  assert.ok(Math.abs(value - expected) < 1e-7, value + ' vs ' + expected)
const load = () => ({
  parts: [
    device('input', 'I', -230),
    device('resistor', 'R', 0),
    device('ground', 'G', 200),
    device('output', 'O', -65, 100),
  ],
  wires: [wire({ id: 'R', pin: 'N' }, { id: 'G', pin: 'G' })],
})
test('R first, input second: an adjustable source drives the load, Output senses the voltage without loading it', () => {
  const c = load()
  c.parts[0].params = { driverR: 100, vLow: -1, vHigh: 3.3 }
  const connected = connect(c, lib, contact(c, 'R', 'P'), contact(c, 'I', 'Y'), [])
  const next = connect(connected, lib, contact(connected, 'O', 'A'), contact(connected, 'R', 'P'), [])
  assert.equal(c.parts[0].domain, undefined)
  assert.equal(next.parts[0].domain, 'analog')
  assert.equal(next.parts[3].domain, 'analog')
  for (const level of [0, 1] as const) {
    next.parts[0].level = level
    const result = operatingPoint(loaded(next), lib).result
    const i = (level ? 3.3 : -1) / 1100
    near(result.readings.get('R')!.i, i)
    near(result.readings.get('O')!.v, i * 1000)
    near(result.readings.get('O')!.i, 0)
    near(result.flow.get(next.wires[1].id)!, -i)
  }
})
test('plain I/O retains its digital signal until connected to a real electrical load', () => {
  const c = load()
  c.parts[0].level = 1
  const io = connect(c, lib, contact(c, 'I', 'Y'), contact(c, 'O', 'A'), [])
  const digital = loaded({ parts: [io.parts[0], io.parts[3]], wires: io.wires.slice(1) })
  assert.equal(simulate(digital, lib).result.values.get('O.A'), '1')
  const mixed = connect(io, lib, contact(io, 'I', 'Y'), contact(io, 'R', 'P'), [])
  near(operatingPoint(loaded(mixed), lib).result.readings.get('R')!.i, 5 / 1000.01)
  assert.equal(io.parts[0].domain, undefined)
})
test('multi-bit inputs and connected gates reject analog loads without altering the original circuit', () => {
  const c = load()
  c.parts[0].params = { bits: 8 }
  assert.equal(connect(c, lib, contact(c, 'I', 'Y'), contact(c, 'R', 'P'), []), c)
  c.parts[0].params = undefined
  c.parts.push(device('and', 'U', -230, 120))
  c.wires.push(wire({ id: 'I', pin: 'Y' }, { id: 'U', pin: 'A' }))
  assert.equal(connect(c, lib, contact(c, 'I', 'Y'), contact(c, 'R', 'P'), []), c)
  assert.equal(c.parts[0].domain, undefined)
})
function insert(c: Circuit, p: Part, radius = 10) {
  const plan = planPlacement(c, geometry(c, lib), lib, p, p, radius, 'click')
  return attachPlacement({ ...c, parts: [...c.parts, { ...p, ...plan.shape }] }, lib, p.id, plan)
}
function stroke(c: Circuit, x: number, y: number, endX: number, endY: number) {
  return connect(
    c,
    lib,
    { point: { x, y }, domain: 'digital' },
    { point: { x: endX, y: endY }, domain: 'digital' },
    [],
    true,
  )
}
test('reversed vertical conductor becomes two independent wires, and a tapped output measures the supply', () => {
  let c = stroke({ parts: [], wires: [] }, 0, 230, 0, -230)
  c = insert(c, device('resistor', 'R', 2))
  assert.equal(c.wires.length, 2)
  assert.deepEqual(
    c.wires.map((w) => [w.a.pin, w.b.pin]),
    [
      ['J', 'N'],
      ['P', 'J'],
    ],
  )
  c = insert(c, { ...device('input', 'I', 0, -230), level: 1 })
  c = insert(c, device('ground', 'G', 0, 230))
  c = insert(c, device('output', 'O', 0, -151))
  assert.equal(c.parts.filter((p) => p.looseEnd).length, 0)
  assert.equal(c.wires.length, 4)
  const result = operatingPoint(loaded(c), lib).result
  near(result.readings.get('R')!.i, 5 / 1000.01)
  near(result.readings.get('O')!.v, 5000 / 1000.01)
})
test('short wires keep both tails after a centered resistor click', () => {
  const c = stroke({ parts: [], wires: [] }, -40, 0, 40, 0)
  const next = loaded(insert(c, device('resistor', 'R', 0)))
  assert.equal(next.wires.length, 2)
  assert.equal(next.parts.filter((p) => p.looseEnd).length, 2)
  assert.equal(next.parts.find((p) => p.id === 'R')!.leadSpan, 68)
})
test('bypass placement does not connect and a bare crossing has no preferred wire', () => {
  let c = stroke({ parts: [], wires: [] }, 0, 220, 0, -220)
  c = stroke(c, -230, 0, 230, 0)
  assert.equal(wireHit(geometry(c, lib), { x: 0, y: 0 }, 12), undefined)
  const placed = insert(c, device('resistor', 'R', 0, 0), 0)
  assert.deepEqual(placed.wires, c.wires)
  assert.equal(placed.parts.filter((p) => p.looseEnd).length, 4)
})
