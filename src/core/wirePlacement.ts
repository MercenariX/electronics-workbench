import {
  type Circuit,
  type Geometry,
  type Lib,
  type Part,
  type Wire,
  type Pin,
  type End,
  key,
  transform,
  pinsFor,
  uid,
  wireReadoutSegments,
  geometry,
} from './model'
import { type Point, sub, add, bearing, wrapTurn } from './geometry'
import { usesExactLeadSpan, type LeadPlacement } from './leadPlacement'
import { leadEnd, worldLeadDirection } from './pinLeads'
import { reconcile } from './drawnWire'
import { connect } from './magnet'
import { rewire } from './rewire'
import { lengthOf, path, splitPath } from './metric'

type Hit = {
  w: Wire
  line: Point[]
  i: number
  at: Point
  side?: 'a' | 'b'
  distance: number
  domain: string
}
type PinHit = { end: End; at: Point; outward: Point; domain: string; distance: number }
type Contact = (Hit | PinHit) & { pin: string }
export type Placement = {
  shape: LeadPlacement
  contacts: Contact[]
  series?: boolean
  blocked?: boolean
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const plain = ({ x, y }: Point) => ({ x, y })

// Only the closest conductor participates. A bare crossing is not a node.
export function wireHit(g: Geometry, at: Point, radius: number): Hit | undefined {
  if (!radius) return
  let best: Hit | undefined,
    ambiguous = false
  const near = g.visible({ x: at.x - radius, y: at.y - radius, w: 2 * radius, h: 2 * radius })
  for (const w of near.wires) {
    const line = g.routes.get(w.id)
    if (!line) continue
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i],
        d = sub(b, a),
        u = sub(at, a)
      const len2 = d.x * d.x + d.y * d.y
      if (!len2) continue
      const t = Math.max(0, Math.min(1, (d.x * u.x + d.y * u.y) / len2))
      const side =
        i === 1 && distance(a, at) <= radius
          ? 'a'
          : i === line.length - 1 && distance(b, at) <= radius
            ? 'b'
            : undefined
      const point =
        side === 'a' ? plain(a) : side === 'b' ? plain(b) : { x: a.x + t * d.x, y: a.y + t * d.y }
      const delta = distance(point, at)
      if (delta > radius) continue
      if (best && Math.abs(delta - best.distance) < 1e-6) {
        if (best.w !== w && !(best.side && side && key(w[side]) === key(best.w[best.side])))
          ambiguous = true
        continue
      }
      if (best && delta >= best.distance) continue
      best = {
        w,
        line,
        i,
        at: point,
        distance: delta,
        side,
        domain: g.pins.get(key(w.a))?.domain ?? 'digital',
      }
      ambiguous = false
    }
  }
  return ambiguous ? undefined : best
}
// Bare pins can receive a new part even before the first wire is drawn.
export function placementHit(
  g: Geometry,
  at: Point,
  radius: number,
  exclude?: string,
): Hit | PinHit | undefined {
  if (!radius) return
  const wire = wireHit(g, at, radius)
  if (wire?.side) return wire
  let best: PinHit | undefined
  for (const p of g.visible({ x: at.x - radius, y: at.y - radius, w: 2 * radius, h: 2 * radius })
    .parts) {
    if (p.id === exclude || p.type === 'junction') continue
    for (const pin of g.layout(p)) {
      const end = { id: p.id, pin: pin.id }
      const q = g.pins.get(key(end))
      if (!q) continue
      const delta = distance(q, at)
      if (delta <= radius && (!best || delta < best.distance))
        best = {
          end,
          at: plain(q),
          outward: worldLeadDirection(p, pin),
          domain: q.domain ?? 'digital',
          distance: delta,
        }
    }
  }
  return best ?? wire
}
const target = (h: Hit | PinHit) =>
  'end' in h
    ? { point: h.at, domain: h.domain, end: h.end }
    : {
        point: h.at,
        domain: h.domain,
        ...(h.side ? { end: h.w[h.side] } : { segment: h.w.id }),
      }
const pinAt = (p: Part, pin: Pin) => transform(p, leadEnd(p, pin))
function aligned(p: Part, pin: Pin, at: Point) {
  return { ...p, ...add(p, sub(at, pinAt(p, pin))) }
}
const shapeOf = (p: Part): LeadPlacement => ({
  x: p.x,
  y: p.y,
  turn: p.turn,
  leadSpan: p.leadSpan,
  graphic: p.graphic,
})

// The preview and the commit use this same result. Never infer a connection
// just because the component body crosses a wire.
export function planPlacement(
  c: Circuit,
  g: Geometry,
  l: Lib,
  p: Part,
  at: Point,
  radius: number,
  mode: 'click' | 'drag' | 'move',
): Placement {
  const normal: Placement = { shape: shapeOf(p), contacts: [] }
  if (!radius || !c.parts.length) return normal
  let pins = pinsFor(p, l)
  if (!pins.length) return normal
  const pair = usesExactLeadSpan(p.type) && pins.length === 2
  const direct = mode === 'click' ? placementHit(g, at, radius, p.id) : undefined
  let exactInsert = false
  if (direct && 'end' in direct) {
    const pin = pins.find((q) => q.dir === 'in') ?? pins[0]
    if (p.type !== 'ground') p = { ...p, turn: wrapTurn(bearing(direct.outward) + (pin.x > 0 ? 2 : 0)) }
    p = aligned(p, pin, direct.at)
  } else if (direct) {
    const { line, i, side } = direct
    const a = line[i - 1],
      b = line[i]
    const horizontal = a.y === b.y
    if (side) {
      // A click on a free end starts the symbol there, extending away from the wire.
      const pin = pins.find((q) => q.dir === 'in') ?? pins[0]
      const delta = side === 'b' ? sub(b, a) : sub(a, b)
      if (p.type !== 'ground') p = { ...p, turn: wrapTurn(bearing(delta) + (pin.x > 0 ? 2 : 0)) }
      p = aligned(p, pin, direct.at)
    } else if (pair) {
      const [from, to] = a.x < b.x || (a.x === b.x && a.y < b.y) ? [a, b] : [b, a]
      const length = distance(from, to)
      const margin = Math.min(6, length / 6)
      const span = Math.min(120, length - 2 * margin)
      if (span < 1) return normal
      // Preserve both tails. A second full-radius search could grab the ends
      // of a short wire and make the whole conductor disappear.
      exactInsert = true
      const inset = span / 2 + margin
      const fraction = Math.max(inset, Math.min(length - inset, distance(from, direct.at))) / length
      const delta = sub(to, from)
      p = {
        ...p,
        x: from.x + fraction * delta.x,
        y: from.y + fraction * delta.y,
        turn: wrapTurn(bearing(delta)),
        leadSpan: span,
      }
      pins = pinsFor(p, l)
    } else if (pins.length === 1) {
      const pin = pins[0]
      if (p.type !== 'ground' && horizontal) p = { ...p, turn: 1 }
      p = aligned(p, pin, direct.at)
    }
  }
  const find = (p: Part, r: number) =>
    pins.flatMap((pin) => {
      const h = placementHit(g, pinAt(p, pin), r, p.id)
      return h ? [{ ...h, pin: pin.id }] : []
    })
  const near = find(p, exactInsert ? 1e-5 : radius).sort((a, b) => a.distance - b.distance)
  if (!near.length) return normal
  const first = near[0]
  p = aligned(
    p,
    pins.find((q) => q.id === first.pin)!,
    first.at,
  )
  // Snap a second lead to a collinear loose end even on an off-grid drawing.
  if (
    mode !== 'move' &&
    Number.isInteger(p.turn) &&
    pair &&
    near.length === 2 &&
    !p.pinLeads &&
    !p.graphic
  ) {
    const [a, b] = near,
      axis = p.turn % 2 ? 'y' : 'x'
    const span = Math.abs(a.at[axis] - b.at[axis])
    if (
      span >= 1 &&
      span <= 1e9 &&
      Math.abs(span - (p.leadSpan ?? 120)) <= 2 * radius &&
      Math.abs(a.at[axis === 'x' ? 'y' : 'x'] - b.at[axis === 'x' ? 'y' : 'x']) < 1e-6
    ) {
      p = { ...p, x: (a.at.x + b.at.x) / 2, y: (a.at.y + b.at.y) / 2, leadSpan: span }
      pins = pinsFor(p, l)
    }
  }
  let contacts = find(p, 1e-5)
  if (!contacts.length) return normal
  const [a, b] = contacts
  const series = !!(
    pair &&
    b &&
    'w' in a &&
    'w' in b &&
    a.w.id === b.w.id &&
    a.i === b.i &&
    distance(a.at, b.at) > 0.99
  )
  // Don't short multiple pins together by landing across a bent wire.
  if (!series) {
    const used = new Set<string>()
    contacts = contacts.filter((h) => {
      const id = 'w' in h ? h.w.id : key(h.end)
      if (used.has(id)) return false
      used.add(id)
      return true
    })
  }
  const blocked = contacts.some((h) => {
    const domain = pins.find((pin) => pin.id === h.pin)?.domain ?? 'digital'
    return (
      domain !== h.domain &&
      !reconcile(
        { ...c, parts: mode === 'move' ? c.parts : [...c.parts, p] },
        { domain, end: { id: p.id, pin: h.pin } },
        target(h),
      )
    )
  })
  return { shape: shapeOf(p), contacts, series, blocked }
}

// Keep the original order, bends and still-valid segment measurements on
// either side of a new two-terminal part. No bypass remains under the part.
function insertSeries(
  c: Circuit,
  id: string,
  a: Hit & { pin: string },
  b: Hit & { pin: string },
): Circuit {
  const { w, line, i } = a
  const [left, right] = distance(a.at, line[i - 1]) < distance(b.at, line[i - 1]) ? [a, b] : [b, a]
  const gone = new Set<string>()
  const tracePath = w.trace ? path(c, w) : []
  const total = lengthOf(line)
  const halves: Wire[] = []
  function half(h: Hit & { pin: string }, side: 'a' | 'b', route: Point[]) {
    if (h.side === side && c.parts.some((p) => p.id === w[side].id && p.looseEnd)) {
      gone.add(w[side].id)
      return
    }
    const pin: End = { id, pin: h.pin }
    const readouts = Object.fromEntries(
      wireReadoutSegments(w, route).map((row) => [row.segment, row.flags]),
    )
    const trace = tracePath.length
      ? splitPath(tracePath, lengthOf([...line.slice(0, i), h.at]) / total)
      : undefined
    halves.push({
      ...w,
      id: halves.length ? uid() : w.id,
      [side === 'a' ? 'b' : 'a']: pin,
      via: route.slice(1, -1).map(plain),
      readouts: Object.keys(readouts).length ? readouts : undefined,
      trace: w.trace && trace ? { ...w.trace, via: side === 'a' ? trace.before : trace.after } : w.trace,
    })
  }
  half(left, 'a', [...line.slice(0, i), left.at])
  half(right, 'b', [right.at, ...line.slice(i)])
  return {
    ...c,
    parts: c.parts.filter((p) => !gone.has(p.id)),
    wires: c.wires.flatMap((old) => (old.id === w.id ? halves : [old])),
  }
}

// c already includes the new or moved part. Publish the entire edit or none
// of its wiring, including any necessary draft/terminal domain changes.
export function attachPlacement(c: Circuit, l: Lib, id: string, plan?: Placement): Circuit {
  if (!plan?.contacts.length || plan.blocked) return c
  let next = c
  for (const hit of plan.contacts) {
    const end = { id, pin: hit.pin }
    const p = next.parts.find((p) => p.id === id)!
    const pin = pinsFor(p, l).find((q) => q.id === hit.pin)
    if (!pin || distance(pinAt(p, pin), hit.at) > 1e-4) return c
    const to = target(hit)
    const peer = 'w' in hit ? hit.w.a : hit.end
    const source = next.parts.find((p) => p.id === peer.id)!
    to.domain = pinsFor(source, l).find((q) => q.id === peer.pin)?.domain ?? 'digital'
    const resolved = reconcile(next, { end, domain: pin.domain ?? 'digital' }, to)
    if (!resolved) return c
    next = resolved.c
    if ('end' in hit) {
      const changed = connect(
        next,
        l,
        { end, point: hit.at, domain: resolved.domain },
        { ...to, domain: resolved.domain },
        [],
      )
      if (changed === next) return c
      next = changed
      continue
    }
    const other = plan.contacts[1]
    if (plan.series && 'w' in other) return insertSeries(next, id, hit, other)
    const w = next.wires.find((o) => o.id === hit.w.id)!
    const loose = hit.side && next.parts.some((o) => o.id === w[hit.side!].id && o.looseEnd)
    const changed =
      loose && hit.side
        ? rewire(next, l, geometry(next, l), w.id, hit.side, hit.at, end)
        : connect(
            next,
            l,
            { point: hit.at, domain: resolved.domain, end },
            { ...to, domain: resolved.domain },
            [],
          )
    if (changed === next) return c
    next = changed
  }
  return next
}
