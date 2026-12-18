import { readFileSync } from 'node:fs'
import { analog } from '../src/simulation/analog'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  part,
  empty,
  geometry,
  partBox,
  partSize,
  transform,
  pinsFor,
  project,
  sheet,
  wire,
  type Circuit,
} from '../src/core/model'
import { rotate, sub } from '../src/core/geometry'
import { leadPlacement, fittedPlacement } from '../src/core/leadPlacement'
import { runCircuit, runTarget } from '../src/core/runScope'
import { planPlacement, attachPlacement } from '../src/core/wirePlacement'
import { connect } from '../src/core/magnet'
import { readFile, serialize } from '../src/core/packages'
import { simulate } from '../src/simulation/digital'
const l = new Map()
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const make = (type: string, id: string, x = 0, y = 0) => ({ ...part(type, { x, y }, id), id })
test('full circle angles preserve inverse transform, bounds and the actual lead positions', () => {
  const start = { x: 31, y: 27 }
  for (const degrees of [0, 13.7, 45, 90, 122, 180, 236, 270, 323, 359.99]) {
    const delta = rotate({ x: 120, y: 0 }, degrees / 90)
    const end = { x: start.x + delta.x, y: start.y + delta.y }
    const p = { ...make('resistor', 'R'), ...leadPlacement(start, end, delta, true) }
    near(p.turn * 90, degrees)
    const box = partBox(p, l)
    const { w, h } = partSize(p, l)
    for (const x of [-w / 2, w / 2])
      for (const y of [-h / 2, h / 2]) {
        const point = transform(p, { x, y })
        assert.ok(point.x >= box.x - 1e-7 && point.x <= box.x + box.w + 1e-7)
        assert.ok(point.y >= box.y - 1e-7 && point.y <= box.y + box.h + 1e-7)
        const q = rotate(sub(point, p), -p.turn)
        near(q.x, x)
        near(q.y, y)
      }
    const g = geometry({ parts: [p], wires: [] }, l)
    const a = g.pins.get('R.P')!,
      b = g.pins.get('R.N')!
    near(a.x, start.x)
    near(a.y, start.y)
    near(b.x, end.x)
    near(b.y, end.y)
  }
})
test('a tilted gate fits the actual input and output and forms two links without an extra drawing gesture', () => {
  const start = { x: -180, y: -120 },
    end = { x: 60, y: 10 }
  const gate = make('and', 'U')
  const a = make('input', 'I', start.x - 50, start.y),
    b = make('output', 'O', end.x + 50, end.y)
  const c = { parts: [a, b], wires: [] }
  const p = { ...gate, ...fittedPlacement(start, end, sub(end, start), pinsFor(gate, l), 120, true) }
  const plan = planPlacement(c, geometry(c, l), l, p, start, 12, 'drag')
  assert.equal(plan.contacts.length, 2)
  const next = attachPlacement({ ...c, parts: [a, b, { ...p, ...plan.shape }] }, l, p.id, plan)
  assert.deepEqual(new Set(next.wires.map((w) => w.a.pin)), new Set(['A', 'Y']))
  const doc = readFile(serialize(project('test', sheet('x', next))))
  assert.ok(doc.format === 'ewb')
  assert.deepEqual(doc.sheets[0].circuit.wires, next.wires)
})
test('clicking a sloping conductor inserts a rotated load in series with no bypass', () => {
  const c = connect(
    empty(),
    l,
    { point: { x: 220, y: 110 }, domain: 'digital' },
    { point: { x: -220, y: -110 }, domain: 'digital' },
    [],
    true,
  )
  const p = make('resistor', 'R')
  const plan = planPlacement(c, geometry(c, l), l, p, p, 10, 'click')
  assert.ok(plan.series)
  near(plan.shape.turn * 90, (Math.atan(0.5) * 180) / Math.PI)
  const next = attachPlacement({ ...c, parts: [...c.parts, { ...p, ...plan.shape }] }, l, p.id, plan)
  assert.equal(next.wires.length, 2)
  for (const w of next.wires) assert.ok(w.a.id === 'R' || w.b.id === 'R')
})
test('region scope uses rotated centers, excludes neighbors and refuses partially enclosed networks', () => {
  const region = { ...make('region', 'box'), turn: 0.5, w: 260, h: 70 }
  const a = make('high', 'A', -60, -60),
    b = make('output', 'B', 60, 60)
  const c: Circuit = {
    parts: [region, a, b, make('clock', 'C', 60, -60)],
    wires: [wire({ id: 'A', pin: 'Y' }, { id: 'B', pin: 'A' })],
  }
  const target = runTarget(c, l, 'digital', ['box'])
  const subcircuit = runCircuit(c, target)
  assert.deepEqual(
    subcircuit.parts.map((p) => p.id),
    ['A', 'B'],
  )
  assert.equal(simulate(subcircuit, l).result.values.get('B.A'), '1')
  assert.deepEqual(runTarget(c, l, 'analog', ['box']), { region: 'box', issue: 'regionIncompatible' })
  region.x = -50
  region.y = -50
  assert.equal(runTarget(c, l, 'digital', ['box']).issue, 'regionBoundary')
  region.x = 1200
  assert.equal(runTarget(c, l, 'analog', ['box']).issue, 'regionEmpty')
})
test('AC voltage and current presets both expose two distinct electrical nodes', () => {
  for (const k of ['acv', 'aci']) {
    const pins = pinsFor(make(k, 'V'), l)
    assert.deepEqual(
      pins.map((p) => p.id),
      ['P', 'N'],
    )
    assert.ok(pins.every((p) => p.domain === 'analog'))
  }
  assert.equal(pinsFor(make('acRail', 'V'), l).length, 1)
})
test('distributed region example measures 5 mA DC and opposite currents at the 50 Hz peaks', () => {
  const sample = readFile(readFileSync('examples/Run-Region.ewb', 'utf8'))
  assert.ok(sample.format === 'ewb')
  const c = sample.sheets[0].circuit
  for (const [id, t, expected] of [
    ['DC', 0, 1],
    ['AC', 0.005, 1],
    ['AC', 0.015, -1],
  ] as const) {
    const scope = runTarget(c, l, 'analog', [id])
    const branch = runCircuit(c, scope)
    assert.equal(branch.parts.length, 3)
    assert.equal(branch.wires.length, 3)
    const result = analog(branch, l, t, 0.00005)
    near(result.flow.get(id + 'load')!, (expected * 5) / 1000.01)
  }
})
