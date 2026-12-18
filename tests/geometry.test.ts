import { test } from 'node:test'
import assert from 'node:assert/strict'
import { project, unproject, fit, zoom, rotate, snapped, home } from '../src/core/geometry'
test('cursor zoom preserves model coordinates across scales', () => {
  const s = { w: 804, h: 570 },
    p = { x: 38, y: 106 }
  for (const x of [0, -1e8, 2e9])
    for (const z of [0.025, 0.5, 10]) {
      const v = { x, y: x / 8, z },
        m = unproject(p, v, s),
        w = zoom(v, s, p, 3.27),
        a = project(m, w, s)
      assert.ok(Math.hypot(a.x - p.x, a.y - p.y) < 1e-5)
      assert.ok(w.z <= 10)
    }
})
test('fit, reset, quarter turns and negative grid', () => {
  assert.deepEqual(fit({ x: -10, y: -10, w: 20, h: 20 }, { w: 40, h: 40 }, 10), home)
  assert.deepEqual(rotate(snapped({ x: -22, y: 28 }, 10), 1), { x: -30, y: -20 })
})
import { segmentIntersects } from '../src/core/geometry'
test('rectangle selection only includes actual conductor segments', () => {
  const b = { x: 20, y: 20, w: 10, h: 10 }
  assert.equal(segmentIntersects({ x: 0, y: 0 }, { x: 50, y: 50 }, b), true)
  assert.equal(segmentIntersects({ x: 0, y: 20 }, { x: 50, y: 50 }, b), false)
})
