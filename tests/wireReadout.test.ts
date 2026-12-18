import assert from 'node:assert/strict'
import test from 'node:test'
import {
  geometry,
  part,
  project,
  sheet,
  wire,
  wireReadoutSegments,
  wireSegmentKey,
} from '../src/core/model'
import { move, splitWire } from '../src/core/edit'
import { readFile, serialize } from '../src/core/packages'

test('segment readouts round-trip, follow whole-circuit moves, and do not jump across routing edits', () => {
  const parts = [
    { ...part('input', { x: -200, y: 0 }, 'A'), id: 'A' },
    { ...part('output', { x: 200, y: 0 }, 'Z'), id: 'Z' },
  ]
  const w = wire({ id: 'A', pin: 'Y' }, { id: 'Z', pin: 'A' }, [
    { x: -40, y: 0 },
    { x: -40, y: 80 },
    { x: 100, y: 80 },
    { x: 100, y: 0 },
  ])
  const c = { parts, wires: [w] }
  const l = new Map()
  const route = geometry(c, l).routes.get(w.id)!
  w.readouts = {
    [wireSegmentKey(route[0], route[1])]: { voltage: true },
    [wireSegmentKey(route[1], route[2])]: { current: true },
  }
  const doc = readFile(serialize(project('Readout', sheet('Test', c))))
  assert.equal(doc.format, 'ewb')
  if (doc.format === 'ewb') assert.deepEqual(doc.sheets[0].circuit.wires[0].readouts, w.readouts)
  const translated = move(c, ['A', 'Z'], { x: 25, y: 19 }, 0, l)
  const rw = translated.wires[0]
  assert.deepEqual(
    wireReadoutSegments(rw, geometry(translated, l).routes.get(w.id)!).map((item) => item.flags),
    [{ voltage: true }, { current: true }],
  )
  const changed = [route[0], { ...route[1], x: -60 }, ...route.slice(2)]
  assert.equal(wireReadoutSegments(w, changed).length, 0)
  const { circuit: separated } = splitWire(c, w, route, { x: -40, y: 40 })
  const after = geometry(separated, l)
  assert.deepEqual(
    separated.wires.flatMap((w) =>
      wireReadoutSegments(w, after.routes.get(w.id) ?? []).map((item) => item.flags),
    ),
    [{ voltage: true }],
  )
})
