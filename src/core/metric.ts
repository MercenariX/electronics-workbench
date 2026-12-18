import type { Part, End, Wire, Circuit } from './model'
import { type Point, add, sub } from './geometry'

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const lengthOf = (p: Point[]) => p.slice(1).reduce((sum, b, i) => sum + distance(p[i], b), 0)
export function pad(p: Part, id: string): Point | undefined {
  const body = p.physical
  if (!body) return
  return add(body, body.pads?.[id] ?? { x: 0, y: 0 })
}
export function path(c: Circuit, w: Wire, byId?: Map<string, Part>): Point[] {
  function endpoint(e: End) {
    const p = byId ? byId.get(e.id) : c.parts.find((o) => o.id === e.id)
    return p && pad(p, e.pin)
  }
  const a = endpoint(w.a),
    b = endpoint(w.b)
  return a && b && w.trace ? [a, ...w.trace.via, b] : []
}
// Use arclength to interpolate between two independent representations of the same trace.
export function splitPath(points: Point[], fraction: number) {
  const length = lengthOf(points)
  let remaining = length * Math.max(0, Math.min(1, fraction))
  for (let j = 1; j < points.length; j++) {
    const a = points[j - 1],
      b = points[j],
      span = distance(a, b)
    if (remaining <= span || j === points.length - 1) {
      const u = span ? Math.min(1, remaining / span) : 0
      const point = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
      const before = points.slice(1, j),
        after = points.slice(j, -1)
      if (before.length && distance(before.at(-1)!, point) < 1e-14) before.pop()
      if (after.length && distance(after[0], point) < 1e-14) after.shift()
      return { point, before, after }
    }
    remaining -= span
  }
}
export function simplify(points: Point[]) {
  const out: Point[] = []
  for (const c of points) {
    if (out.length && distance(c, out.at(-1)!) < 1e-14) continue
    while (out.length > 1) {
      const a = out.at(-2)!,
        b = out.at(-1)!
      const u = sub(b, a),
        v = sub(c, b)
      if (
        Math.abs(u.x * v.y - u.y * v.x) > distance(a, b) * distance(b, c) * 1e-10 ||
        u.x * v.x + u.y * v.y < 0
      )
        break
      out.pop()
    }
    out.push(c)
  }
  return out
}
