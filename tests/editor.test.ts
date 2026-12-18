import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/core/example'
import { geometry, area, partSchema } from '../src/core/model'
import { connected, move, subset, paste, expand, remove, splitWire, modify } from '../src/core/edit'
const c = example().sheets[0].circuit,
  l = new Map(),
  g = geometry(c, l)
test('placement, area, grouping, movement and connected components', () => {
  const ids = area(g, { x: -410, y: -240, w: 50, h: 150 })
  assert.deepEqual(ids, ['A', 'B'])
  const group = modify(c, ids, (p) => ({ ...p, group: 'group' }))
  assert.deepEqual(expand(group, ['A']), ids)
  const next = move(c, ids, { x: -10, y: 0 })
  assert.equal(geometry(next, l).pins.get('A.Y')!.x, -330)
  assert.equal(next.wires[0].a.id, 'A')
  assert.equal(connected(c, ['B']).length, c.parts.length + c.wires.length)
})
test('duplicates remap terminals, deletion removes incident wires', () => {
  const copy = subset(c, ['A', 'J1'])
  const clone = paste(c, copy, { x: 50, y: 80 })
  assert.equal(clone.ids.length, 3)
  assert.equal(clone.circuit.wires.at(-1)!.a.id, clone.ids[0])
  assert.deepEqual(remove(clone.circuit, clone.ids), c)
  assert.equal(remove(c, ['A']).wires.length, c.wires.length - 1)
})
test('junction splits wire explicitly, invalid parameters rejected', () => {
  const w = c.wires[0],
    s = splitWire(c, w, g.routes.get(w.id)!, { x: -280, y: -221 })
  assert.equal(s.circuit.parts.at(-1)?.y, -220)
  assert.equal(s.circuit.wires.length, c.wires.length + 1)
  assert.equal(partSchema.safeParse({ ...c.parts[0], period: -1 }).success, false)
})
