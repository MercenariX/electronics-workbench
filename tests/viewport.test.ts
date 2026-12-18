import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  part,
  wire,
  geometry,
  area,
  transform,
  pinsFor,
  type Part,
  type Circuit,
} from '../src/core/model'
import { intersects, segmentIntersects } from '../src/core/geometry'
import { magnetic } from '../src/core/magnet'
import { compile, solve } from '../src/simulation/digital'
const lib = new Map()
function grid(): Circuit {
  const parts: Part[] = Array.from({ length: 900 }, (_, i) => ({
    ...part(
      i % 3 ? 'nand' : 'or',
      { x: ((i % 30) - 15) * 221, y: (Math.floor(i / 30) - 15) * 162 },
      'R' + i,
    ),
    id: 'U' + i,
    turn: (i % 4) as Part['turn'],
    graphic: { locked: false, x: 0.75 + (i % 4) * 0.21, y: 1 + (i % 7) / 10 },
    params: { inputs: 2 + (i % 7) },
  }))
  parts.push({ ...part('input', { x: -1e11, y: 27 }, 'IN'), id: 'IN' })
  const wires = parts
    .slice(1, 900)
    .map((p, j) => wire({ id: parts[j].id, pin: 'Y' }, { id: p.id, pin: 'A' }))
  wires.push(
    wire({ id: 'IN', pin: 'Y' }, { id: 'U320', pin: 'B' }, [
      { x: 1e10, y: 28 },
      { x: 1e10, y: 122 },
    ]),
  )
  return { parts, wires }
}
test('sparse viewport, distant and oversized routes agree with exact selection and stacking order', () => {
  const c = grid(),
    g = geometry(c, lib)
  const boxes = [
    { x: -1e12, y: -1e12, w: 2e12, h: 2e12 },
    { x: 2e9, y: 26, w: 10, h: 4 },
    { x: -3000, y: -2500, w: 6000, h: 5000 },
    ...Array.from({ length: 127 }, (_, i) => ({
      x: ((i * 19283) % 8267) - 4041,
      y: ((i * 8833) % 5327) - 2477,
      w: 31 + i,
      h: 70 + (i % 19),
    })),
  ]
  for (const b of boxes) {
    const visible = [...g.boxes].filter(([, v]) => intersects(v, b)).map(([id]) => id)
    const exact = visible.filter(
      (k) =>
        !g.routes.has(k) ||
        g.routes.get(k)!.some((a, i, line) => i && segmentIntersects(a, line[i - 1], b)),
    )
    const frame = g.visible(b)
    assert.deepEqual(
      [...frame.parts, ...frame.wires].map((p) => p.id),
      visible,
    )
    assert.deepEqual(area(g, b), exact)
  }
})
test('rotated and nonuniform scaled pins, segment snaps and ties match the full scan', () => {
  const c = grid(),
    g = geometry(c, lib)
  const full = geometry(c, lib)
  full.visible = () => c
  for (let i = 0; i < c.parts.length; i += 13) {
    const p = c.parts[i]
    const at = transform(p, pinsFor(p, lib).at(-1)!)
    const hit = magnetic(g, c, at, 1, 13)
    assert.equal(hit?.end?.id, p.id)
    assert.deepEqual(hit, magnetic(full, c, at, 1, 13))
    const x = { x: p.x - 64, y: p.y + 48 }
    assert.deepEqual(magnetic(g, c, x, 0.25, 13), magnetic(full, c, x, 0.25, 13))
  }
  const far = { x: 2e9, y: 26 }
  assert.equal(magnetic(g, c, far, 1, 8)?.segment, c.wires.at(-1)?.id)
})
test('clock, delay, hysteresis and independent storage invalidate time-invariant optimization', () => {
  for (const type of [
    'dff',
    'reg4',
    'count4',
    'clock',
    'schmitt',
    'latch',
    'tff',
    'nand',
    'and',
    'input',
  ]) {
    const p = part(type, { x: 0, y: 0 }, 'X')
    const c = { parts: [p], wires: [] }
    const graph = compile(c, lib)
    assert.equal(graph.dynamic, !['nand', 'and', 'input'].includes(type))
    if (type === 'input') {
      p.params = { propDelay: 3e-9 }
      const timed = compile(c, lib)
      assert.equal(timed.dynamic, true)
      assert.equal(solve(timed, 0).result.values.get(p.id + '.Y'), '0')
    }
  }
})
test('a disconnected active clock still advances while its symbol is far outside the viewport', () => {
  const p = part('clock', { x: 1e9, y: -1e9 }, 'OSC')
  const c = { parts: [p], wires: [] }
  const g = geometry(c, lib),
    graph = compile(c, lib)
  assert.equal(g.visible({ x: 0, y: 0, w: 800, h: 600 }).parts.length, 0)
  assert.equal(solve(graph, 0).result.values.get(p.id + '.Y'), '0')
  assert.equal(solve(graph, p.period).result.values.get(p.id + '.Y'), '1')
})
