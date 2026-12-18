export type Point = { x: number; y: number }
export type View = Point & { z: number }
export type Size = { w: number; h: number }
export type Box = Point & Size
export const home: View = { x: 0, y: 0, z: 1 }
export const add = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })
export const snap = (v: number, step: number) => (step ? Math.round(v / step) * step : v)
export const snapped = (p: Point, s: number) => ({ x: snap(p.x, s), y: snap(p.y, s) })
export const center = (s: Size) => ({ x: s.w / 2, y: s.h / 2 })
export const midpoint = (b: Box) => add(b, center(b))
export const project = (p: Point, v: View, s: Size) => ({
  x: (p.x - v.x) * v.z + s.w / 2,
  y: (p.y - v.y) * v.z + s.h / 2,
})
export const unproject = (p: Point, v: View, s: Size) => ({
  x: (p.x - s.w / 2) / v.z + v.x,
  y: (p.y - s.h / 2) / v.z + v.y,
})
export function zoom(v: View, s: Size, p: Point, scale: number) {
  const z = Math.max(0.025, Math.min(10, v.z * scale))
  return { ...add(v, sub(unproject(p, v, s), unproject(p, { ...v, z }, s))), z }
}
export function fit(b: Box, s: Size, pad = 70, max = 2): View {
  return {
    ...midpoint(b),
    z: Math.max(
      0.025,
      Math.min(max, (s.w - pad * 2) / Math.max(1, b.w), (s.h - pad * 2) / Math.max(1, b.h)),
    ),
  }
}
export function bounds(points: Point[]): Box {
  if (!points.length) return { x: -100, y: -100, w: 200, h: 200 }
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const p of points) {
    x = Math.min(x, p.x)
    y = Math.min(y, p.y)
    r = Math.max(r, p.x)
    b = Math.max(b, p.y)
  }
  return { x, y, w: r - x, h: b - y }
}
export const corners = (b: Box) => [b, { x: b.x + b.w, y: b.y + b.h }]
export const intersects = (a: Box, b: Box) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
// File angles are in quarter turns. Preserve exact cardinal transforms.
export const wrapTurn = (turn: number) => ((turn % 4) + 4) % 4
export const bearing = (d: Point) => (Math.atan2(d.y, d.x) * 2) / Math.PI
export function rotate(p: Point, turn: number): Point {
  if (!Number.isInteger(turn)) {
    const a = (turn * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a)
    return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
  }
  switch ((turn + 4) % 4) {
    case 1:
      return { x: -p.y, y: p.x }
    case 2:
      return { x: -p.x, y: -p.y }
    case 3:
      return { x: p.y, y: -p.x }
    default:
      return { x: p.x, y: p.y }
  }
}
// Parametric line clipping avoids selecting an empty corner of a bent wire's box.
export function segmentIntersects(a: Point, b: Point, box: Box) {
  let first = 0,
    last = 1
  for (const k of ['x', 'y'] as const) {
    const lo = box[k],
      hi = lo + (k === 'x' ? box.w : box.h),
      delta = b[k] - a[k]
    if (!delta) {
      if (a[k] < lo || a[k] > hi) return false
      continue
    }
    const t0 = (lo - a[k]) / delta,
      t1 = (hi - a[k]) / delta
    first = Math.max(first, Math.min(t0, t1))
    last = Math.min(last, Math.max(t0, t1))
    if (first > last) return false
  }
  return true
}
