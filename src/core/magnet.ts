import { reconcile } from './drawnWire'
import {
  type Circuit,
  type End,
  type Geometry,
  type Lib,
  type Part,
  key,
  geometry,
  ends,
  partBox,
  transform,
  part,
  reference,
} from './model'
import { type Box, type Point, sub } from './geometry'
import { path, simplify } from './metric'
import { splitWire, addWire } from './edit'
export type Target = { point: Point & { exit?: Point }; end?: End; segment?: string; domain: string }
export type Guide = { axis: 'x' | 'y'; at: number; from: number; to: number }

const anchors = (p: Part, box: Box, pins: Point[]) => ({
  x: [[p.x, p.y, 0], [box.x, p.y, 1], [box.x + box.w, p.y, 1], ...pins.map((q) => [q.x, q.y, 2])],
  y: [[p.y, p.x, 0], [box.y, p.x, 1], [box.y + box.h, p.x, 1], ...pins.map((q) => [q.y, q.x, 2])],
})

// Grid rounding is only the fallback. Compare the unrounded pointer against
// real geometry so an off-grid row or pin can be aligned exactly.
export function alignPart(
  g: Geometry,
  l: Lib,
  p: Part,
  raw: Point,
  fallback: Point,
  z: number,
  radius: number,
  excluded: ReadonlySet<string> = new Set(),
) {
  const guides: Guide[] = [],
    point = { ...fallback }
  if (!radius || p.type === 'region' || p.type === 'text') return { point, guides }
  const here = { ...p, ...raw },
    box = partBox(here, l, g.layout(here)),
    range = Math.min(300 / z, 650),
    tolerance = Math.min(9, radius) / z,
    nearby = g.visible({
      x: box.x - range,
      y: box.y - range,
      w: box.w + 2 * range,
      h: box.h + 2 * range,
    }).parts
  const moving = anchors(
    here,
    box,
    g.layout(here).map((q) => transform(here, q)),
  )
  const fixedParts = []
  for (const other of nearby) {
    if (excluded.has(other.id) || other.id === p.id || other.type === 'region' || other.type === 'text')
      continue
    const otherBox = g.boxes.get(other.id)
    if (!otherBox) continue
    fixedParts.push(
      anchors(
        other,
        otherBox,
        g.layout(other).map((q) => g.pins.get(other.id + '.' + q.id)!),
      ),
    )
  }
  for (const axis of ['x', 'y'] as const) {
    let score = Infinity,
      guide: Guide | undefined
    for (const fixed of fixedParts) {
      for (const [at, from, kind] of moving[axis])
        for (const [target, to, otherKind] of fixed[axis]) {
          if (kind !== otherKind) continue
          const delta = target - at
          if (Math.abs(delta) > tolerance) continue
          const rank = Math.abs(delta) + Math.abs(to - from) * 0.002 + (kind * 0.1) / z
          if (rank >= score) continue
          score = rank
          point[axis] = raw[axis] + delta
          guide = { axis, at: target, from, to }
        }
    }
    if (guide) guides.push(guide)
  }
  return { point, guides }
}

// Only take over close to an axis. A far-off pointer keeps its free angle.
// Use screen pixels plus a slope threshold to prevent jumping around the origin.
export function wireAxis(raw: Point, anchor: Point, z: number, radius: number) {
  if (!radius) return undefined
  const dx = Math.abs(raw.x - anchor.x),
    dy = Math.abs(raw.y - anchor.y),
    distance = Math.min(10, radius) / z
  if (dy <= distance && dy * 3 <= dx && dx > 0) return 'y' as const
  if (dx <= distance && dx * 3 <= dy && dy > 0) return 'x' as const
}

export const alignWire = (raw: Point, fallback: Point, anchor: Point, z: number, radius: number) => {
  const axis = wireAxis(raw, anchor, z, radius)
  return axis ? { ...fallback, [axis]: anchor[axis] } : fallback
}

// A near-axis end can acquire a short final leg without moving the real pin.
// Direct wires use the existing automatic orthogonal route instead.
export function finishWire(via: Point[], end: Point, z: number, radius: number) {
  const anchor = via.at(-1)
  if (!anchor) return via
  const axis = wireAxis(end, anchor, z, radius)
  return axis && anchor[axis] !== end[axis]
    ? [...via, { x: end.x, y: end.y, [axis]: anchor[axis] }]
    : via
}
export function magnetic(
  g: Geometry,
  c: Circuit,
  p: Point,
  z: number,
  radius: number,
  domain?: string,
  filterWire?: (id: string) => boolean,
): Target | undefined {
  let best = radius / z,
    found: Target | undefined
  const test = (q: Point & { exit?: Point }, d: string, end?: End, segment?: string) => {
    if (domain && d !== domain) return
    const distance = Math.hypot(q.x - p.x, q.y - p.y)
    if (distance <= best) {
      best = distance
      found = { point: { x: q.x, y: q.y, ...(q.exit && { exit: q.exit }) }, end, segment, domain: d }
    }
  }
  const near =
    c.parts.length + c.wires.length < 256
      ? c
      : g.visible({ x: p.x - best, y: p.y - best, w: 2 * best, h: 2 * best })
  for (const part of near.parts)
    for (const q of g.layout(part)) {
      const id = part.id,
        pin = g.pins.get(id + '.' + q.id)!
      test(pin, pin.domain ?? 'digital', { id, pin: q.id })
    }
  if (found) return found
  for (const w of near.wires) {
    if (filterWire && !filterWire(w.id)) continue
    const points = g.routes.get(w.id)!
    if (!points) continue
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        delta = sub(points[i], a),
        v = sub(p, a)
      const f = Math.max(
        0,
        Math.min(1, (delta.x * v.x + delta.y * v.y) / (delta.x ** 2 + delta.y ** 2 || 1)),
      )
      test(
        { x: a.x + delta.x * f, y: a.y + delta.y * f },
        g.pins.get(key(w.a))?.domain ?? 'digital',
        undefined,
        w.id,
      )
    }
  }
  return found
}
// A pending branch doesn't alter the graph until both ends are confirmed.
export function connect(c: Circuit, l: Lib, a: Target, b: Target, via: Point[], drawn = false) {
  if (a.segment && a.segment === b.segment) return c
  if (drawn && a.point.x === b.point.x && a.point.y === b.point.y && !via.length) return c
  let next = c
  if (a.domain !== b.domain) {
    const resolved = reconcile(c, a, b)
    if (!resolved) return c
    next = resolved.c
    a = { ...a, domain: resolved.domain }
    b = { ...b, domain: resolved.domain }
  }
  function materialize(t: Target) {
    if (t.end) return t.end
    if (!t.segment) {
      const p: Part = { ...part('junction', t.point, reference(next, 'junction')),
        looseEnd: true, domain: t.domain === 'analog' ? 'analog' : 'digital' }
      next = { ...next, parts: [...next.parts, p] }
      return { id: p.id, pin: 'J' }
    }
    const w = next.wires.find((w) => w.id === t.segment)!
    const { circuit, terminal } = splitWire(next, w, geometry(next, l).routes.get(w.id)!, t.point)
    next = {
      ...circuit,
      parts: circuit.parts.map((p) =>
        p.id === terminal.id ? { ...p, automatic: true, domain: t.domain as 'digital' | 'analog' } : p,
      ),
    }
    return terminal
  }
  if (
    [a, b].some(
      (o, i) =>
        o.segment &&
        c.wires.some(
          (w) =>
            w.id === o.segment &&
            ends(w).some((e) => {
              const target = [b, a][i].end
              return target && key(e) === key(target)
            }),
        ),
    )
  )
    return c
  const first = materialize(a),
    last = materialize(b)
  const added = addWire(next, first, last, via)
  if (added === next) return c
  const result = drawn ? { ...added, wires: [...added.wires.slice(0, -1), { ...added.wires.at(-1)!, drawn: true as const }] } : added
  const joined = new Set([a.end?.id, b.end?.id])
  return result.parts.some((p) => p.looseEnd && joined.has(p.id))
    ? { ...result, parts: result.parts.map((p) => p.looseEnd && joined.has(p.id) ? { ...p, looseEnd: undefined } : p) }
    : result
}
export function prune(c: Circuit) {
  const nodes = c.parts.filter((p) => p.type === 'junction' && p.automatic)
  let changed = true
  const gone = new Set<string>()
  while (changed) {
    changed = false
    for (const p of nodes) {
      if (gone.has(p.id)) continue
      const attached = c.wires.filter((w) => ends(w).some((e) => e.id === p.id))
      if (attached.length > 2) continue
      const [a, b] = attached
      const wires = c.wires.filter((w) => !attached.includes(w))
      if (a && b) {
        const tail = a.a.id === p.id,
          head = b.b.id === p.id
        const first = tail ? a.b : a.a,
          last = head ? b.a : b.b
        let trace
        if (a.trace && b.trace && p.physical) {
          const pa = path(c, a),
            pb = path(c, b)
          if (pa.length && pb.length) {
            const route = simplify([...(tail ? pa.reverse() : pa), ...(head ? pb.reverse() : pb)])
            trace = { ...a.trace, via: route.slice(1, -1) }
          }
        }
        if (key(first) !== key(last))
          wires.push({
            ...a,
            trace,
            a: first,
            b: last,
            via: [
              ...(tail ? [...a.via].reverse() : a.via),
              { x: p.x, y: p.y },
              ...(head ? [...b.via].reverse() : b.via),
            ],
          })
      }
      gone.add(p.id)
      changed = true
      c = { parts: c.parts.filter((o) => o.id !== p.id), wires }
    }
  }
  const attached = new Set(c.wires.flatMap((w) => ends(w).map((e) => e.id)))
  return c.parts.some((p) => p.looseEnd && !attached.has(p.id))
    ? { ...c, parts: c.parts.filter((p) => !p.looseEnd || attached.has(p.id)) }
    : c
}
