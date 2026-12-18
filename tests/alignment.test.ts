import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alignPart, alignWire, finishWire } from '../src/core/magnet'
import { empty, geometry, part } from '../src/core/model'

test('part alignment chooses exact off-grid geometry, independently for each axis', () => {
  const l = new Map()
  const a = part('and', { x: 23, y: 17 }, 'A')
  const b = part('and', { x: 157, y: 180 }, 'B')
  const moving = part('and', { x: 155, y: 13 }, 'C')
  const g = geometry({ ...empty(), parts: [a, b] }, l)
  const align = (z: number, radius = 15, excluded?: Set<string>) =>
    alignPart(g, l, moving, { x: 155, y: 13 }, { x: 160, y: 10 }, z, radius, excluded)
  assert.deepEqual(align(1).point, { x: 157, y: 17 })
  assert.equal(align(1).guides.length, 2)
  assert.deepEqual(align(1, 0).point, { x: 160, y: 10 })
  assert.deepEqual(align(1, 15, new Set([a.id, b.id])).point, { x: 160, y: 10 })
  assert.deepEqual(align(4).point, { x: 160, y: 10 })
})

test('wire alignment applies gently to all four axes and leaves diagonals alone', () => {
  const anchor = { x: 13, y: 17 }
  for (const x of [-80, 80]) {
    assert.deepEqual(alignWire({ x, y: 19 }, { x, y: 20 }, anchor, 1, 15), { x, y: 17 })
  }
  for (const y of [-80, 80]) {
    assert.deepEqual(alignWire({ x: 15, y }, { x: 20, y }, anchor, 1, 15), { x: 13, y })
  }
  const diagonal = { x: 99, y: 99 }
  assert.deepEqual(alignWire(diagonal, diagonal, anchor, 1, 15), diagonal)
  assert.deepEqual(alignWire({ x: 80, y: 19 }, { x: 80, y: 20 }, anchor, 1, 0), { x: 80, y: 20 })
  const to = { x: 100, y: 20 }
  assert.deepEqual(finishWire([anchor], to, 1, 15), [anchor, { x: 100, y: 17 }])
  assert.deepEqual(finishWire([], to, 1, 15), [])
})
