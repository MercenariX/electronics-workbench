import { type Circuit, type Part, isNote } from './model'
import { rotate, sub, type Point } from './geometry'
export const scalable = (p: Part) => !isNote(p) && p.type !== 'junction'
export const scaleOf = (p: Part) => p.graphic ?? { x: 1, y: 1, locked: true }
const clamp = (v: number) => Math.max(0.3, Math.min(8, v))
export function scaleSymbols(
  c: Circuit,
  ids: string[],
  fn: (g: ReturnType<typeof scaleOf>) => Part['graphic'],
): Circuit {
  const set = new Set(ids)
  return {
    ...c,
    parts: c.parts.map((p) => (set.has(p.id) && scalable(p) ? { ...p, graphic: fn(scaleOf(p)) } : p)),
  }
}
export function dragSymbol(
  c: Circuit,
  ids: string[],
  id: string,
  origin: Point,
  at: Point,
  invertLock: boolean,
) {
  const p = c.parts.find((o) => o.id === id)
  if (!p || !scalable(p)) return c
  const a = rotate(sub(origin, p), -p.turn),
    b = rotate(sub(at, p), -p.turn)
  const uniform = scaleOf(p).locked !== invertLock
  const ratio = (b.x * a.x + b.y * a.y) / Math.max(1e-9, a.x * a.x + a.y * a.y)
  const dx = uniform ? ratio : a.x ? b.x / a.x : 1,
    dy = uniform ? ratio : a.y ? b.y / a.y : 1
  if (dx === 1 && dy === 1) return c
  return scaleSymbols(c, ids, (g) => ({ ...g, x: clamp(g.x * dx), y: clamp(g.y * dy) }))
}
