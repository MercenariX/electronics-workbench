import { intersects, type Box } from './geometry'
import type { Circuit, Part, Wire } from './model'
// This grid holds object indices, never pixels. Very long wires are checked once
// per query instead of allocating a cell for every point along their length.
const cellSize = 512
function bounds(b: Box) {
  const a = Math.floor(b.x / cellSize),
    b0 = Math.floor(b.y / cellSize),
    c = Math.floor((b.x + b.w) / cellSize),
    d = Math.floor((b.y + b.h) / cellSize)
  return { a, b: b0, c, d, n: (c - a + 1) * (d - b0 + 1) }
}
function cells(r: ReturnType<typeof bounds>, visit: (k: string) => void) {
  for (let x = r.a; x <= r.c; x++) for (let y = r.b; y <= r.d; y++) visit(x + ',' + y)
}
export function viewportIndex(c: Circuit, boxes: Map<string, Box>) {
  const n = c.parts.length
  let grid: Map<string, number[]> | undefined
  const large: number[] = []
  const item = (i: number) => (i < n ? c.parts[i] : c.wires[i - n])
  function build() {
    const index = new Map<string, number[]>()
    for (let i = 0; i < n + c.wires.length; i++) {
      const box = boxes.get(item(i).id)
      if (!box) continue
      const r = bounds(box)
      if (r.n > 24) {
        large.push(i)
        continue
      }
      cells(r, (key) => {
        const bucket = index.get(key)
        if (bucket) bucket.push(i)
        else index.set(key, [i])
      })
    }
    return index
  }
  return (box: Box): Circuit => {
    const parts: Part[] = [],
      wires: Wire[] = []
    const include = (i: number) => {
      const o = item(i),
        b = boxes.get(o.id)
      if (!b || !intersects(b, box)) return
      if (i < n) parts.push(c.parts[i])
      else wires.push(c.wires[i - n])
    }
    const range = bounds(box)
    if (boxes.size < 256 || range.n > Math.max(256, boxes.size / 4)) {
      for (let i = 0; i < n + c.wires.length; i++) include(i)
    } else {
      grid ??= build()
      const set = new Set(large)
      cells(range, (k) => {
        const bucket = grid!.get(k)
        if (bucket) for (const i of bucket) set.add(i)
      })
      // Preserve stacking order and tie-breaking of magnetic snap candidates.
      for (const i of [...set].sort((a, b) => a - b)) include(i)
    }
    return { parts, wires }
  }
}
