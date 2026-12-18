import { test } from 'node:test'
import assert from 'node:assert/strict'
import { envelope, domain, nearest, coordinates, lines, csvText, type Reading } from '../src/core/plot'
test('100k samples retain narrow spikes, dips, X/Z states and gaps in order', () => {
  const a = Array.from({ length: 100000 }, (_, i) => i * 0.001),
    v: Reading[] = a.map(() => 0)
  v[93] = 99
  v[95] = -8
  v[96] = 'Z'
  v[97] = 'X'
  v[98] = NaN
  const kept = envelope(a, v, 0, a.at(-1)!, 300)
  assert.ok(kept.length < 1000)
  assert.deepEqual(
    kept,
    [...new Set(kept)].sort((a, b) => a - b),
  )
  for (const k of [0, 93, 95, 96, 97, 98, 99999]) assert.ok(kept.includes(k))
  assert.deepEqual(domain(v), { min: -8, max: 99 })
  assert.equal(
    lines(
      v,
      kept,
      (i) => i,
      (n) => n,
    ).length,
    2,
  )
  assert.ok(envelope(a, v, 0.11, 0.15, 500).includes(109))
})
test('cursor search is exact on irregular grids and step plots hold a state until its edge', () => {
  const a = [1, 10, 100, 1000]
  assert.equal(nearest(a, 39), 1)
  assert.equal(nearest(a, 99), 2)
  assert.equal(nearest(a, -1), 0)
  assert.equal(nearest(a, 1001), 3)
  assert.deepEqual(coordinates(a, true), [0, 1, 2, 3])
  assert.deepEqual(coordinates([3, 1, 4]), [0, 1, 2])
  assert.deepEqual(
    lines(
      ['0', '1', '1'],
      [0, 1, 2],
      (i) => i,
      (n) => n,
      true,
    ),
    ['0,0 1,0 1,1 2,1'],
  )
})
test('CSV keeps numerical precision and quotes unsafe text', () => {
  assert.equal(
    csvText(
      ['a,b', '=cmd'],
      [
        [1e-12, 'Z'],
        [-3, NaN],
      ],
    ),
    '"a,b",\'=cmd\r\n1e-12,Z\r\n-3,',
  )
})
