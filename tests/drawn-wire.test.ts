import assert from 'node:assert/strict'
import { test } from 'node:test'
import { part, empty, geometry, type Circuit, type Lib } from '../src/core/model'
import { connect } from '../src/core/magnet'
import { rewire } from '../src/core/rewire'

const l: Lib = new Map()
const spot = (x: number, y: number, domain = 'digital') => ({ point: { x, y }, domain })
test('new pencil wire follows a direct line and adopts its first real terminal domain', () => {
  const start = empty()
  const c = connect(start, l, spot(0, 0), spot(100, 70), [], true)
  const w = c.wires[0]
  assert.equal(w.drawn, true)
  assert.equal(c.parts.filter((p) => p.looseEnd).length, 2)
  assert.deepEqual(
    geometry(c, l)
      .routes.get(w.id)!
      .map((p) => [p.x, p.y]),
    [
      [0, 0],
      [100, 70],
    ],
  )
  const resistor = part('resistor', { x: 240, y: 40 }, 'R1')
  const next = { ...c, parts: [...c.parts, resistor] }
  const g = geometry(next, l)
  const dest = { id: resistor.id, pin: 'P' }
  const reconnected = rewire(next, l, g, w.id, 'b', g.pins.get(resistor.id + '.P')!, dest)
  assert.deepEqual(reconnected.wires[0].b, dest)
  assert.equal(reconnected.parts.find((p) => p.id === w.a.id)?.domain, 'analog')
  const digital = part('input', { x: 300, y: 0 }, 'I1')
  const mixed = { ...reconnected, parts: [...reconnected.parts, digital] }
  const incompatible = { id: digital.id, pin: 'Y' }
  const mixedGeometry = geometry(mixed, l)
  assert.equal(
    rewire(mixed, l, mixedGeometry, w.id, 'a', mixedGeometry.pins.get(digital.id + '.Y')!, incompatible),
    mixed,
  )
})
test('a second pencil stroke can connect a floating drawn segment to a real analog pin in one edit', () => {
  const base: Circuit = connect(empty(), l, spot(0, 0), spot(96, 0), [], true)
  const r = part('resistor', { x: 200, y: 40 }, 'R1')
  const c = { ...base, parts: [...base.parts, r] }
  const cut = { ...spot(48, 0), segment: c.wires[0].id }
  const to = { ...spot(140, 40, 'analog'), end: { id: r.id, pin: 'P' } }
  const d = connect(c, l, cut, to, [], true)
  assert.equal(d.wires.length, 3)
  assert.equal(d.parts.filter((p) => p.type === 'junction' && p.domain === 'analog').length, 3)
  assert.equal(d.parts.filter((p) => p.automatic).length, 1)
  assert.equal(connect(c, l, cut, { ...cut, point: { x: 80, y: 0 } }, [], true), c)
})
