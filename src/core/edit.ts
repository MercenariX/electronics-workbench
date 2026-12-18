import { lengthOf, path, splitPath } from './metric'
import { filterLinks } from './legacyFields'
import { prune } from './magnet'
import {
  type Circuit,
  type End,
  type Part,
  type Wire,
  type Lib,
  part,
  wire,
  uid,
  key,
  ends,
  geometry,
  moveWireReadouts,
  wireReadoutSegments,
  extent,
} from './model'
import { add, midpoint, rotate, sub, type Point } from './geometry'
export const elements = (c: Circuit) => [...c.parts, ...c.wires]
export function expand(c: Circuit, ids: string[]) {
  const selected = new Set(ids),
    groups = new Set(
      elements(c)
        .filter((o) => selected.has(o.id) && o.group)
        .map((o) => o.group),
    )
  return elements(c)
    .filter((o) => selected.has(o.id) || (o.group && groups.has(o.group)))
    .map((o) => o.id)
}
export function connected(c: Circuit, ids: string[]) {
  const adj = new Map<string, string[]>()
  for (const w of c.wires)
    for (const e of ends(w)) {
      for (const [a, b] of [
        [w.id, e.id],
        [e.id, w.id],
      ]) {
        if (!adj.has(a)) adj.set(a, [])
        adj.get(a)!.push(b)
      }
    }
  const found = new Set(ids)
  for (const id of found) adj.get(id)?.forEach((k) => found.add(k))
  return [...found]
}
export function remove(c: Circuit, ids: string[]): Circuit {
  const s = new Set(ids)
  return prune({
    parts: filterLinks(c.parts.filter((p) => !s.has(p.id))),
    wires: c.wires.filter((w) => !s.has(w.id) && ends(w).every((e) => !s.has(e.id))),
  })
}
export function modify(
  c: Circuit,
  ids: string[],
  f: (p: Part) => Part,
  g: (w: Wire) => Wire = (w) => w,
) {
  const s = new Set(ids)
  return {
    parts: c.parts.map((p) => (s.has(p.id) ? f(p) : p)),
    wires: c.wires.map((w) => (s.has(w.id) ? g(w) : w)),
  }
}
export function move(c: Circuit, ids: string[], d: Point, turn = 0, l: Lib = new Map()): Circuit {
  const s = new Set(ids),
    center = turn ? midpoint(extent(geometry(c, l), ids)) : { x: 0, y: 0 }
  const change = (v: Point) => (turn ? add(center, rotate(sub(v, center), turn)) : add(v, d))
  return {
    parts: c.parts.map((p) => (s.has(p.id) ? { ...p, ...change(p), turn: (p.turn + turn + 4) % 4 } : p)),
    wires: c.wires.map((w) =>
      ends(w).every((e) => s.has(e.id)) || s.has(w.id)
        ? {
            ...w,
            via: w.via.map(change),
            ...(w.readouts && ends(w).every((e) => s.has(e.id))
              ? { readouts: moveWireReadouts(w, change) }
              : {}),
          }
        : w,
    ),
  }
}
export function addWire(c: Circuit, a: End, b: End, via: Point[]) {
  if (
    key(a) === key(b) ||
    c.wires.some((w) => ends(w).some((e) => key(e) === key(a)) && ends(w).some((e) => key(e) === key(b)))
  )
    return c
  return { ...c, wires: [...c.wires, wire(a, b, via)] }
}
export function paste(c: Circuit, fragment: Circuit, d: Point) {
  const ids = new Map<string, string>()
  function id(k: string) {
    if (!ids.has(k)) ids.set(k, uid())
    return ids.get(k)!
  }
  const clone = <T extends Part | Wire>(o: T) => ({
    ...o,
    id: id(o.id),
    group: o.group ? id(o.group) : undefined,
  })
  const refs = new Set(c.parts.map((o) => o.ref))
  const counts = new Map<string, number>()
  const parts = fragment.parts.map((p) => {
    const base = p.ref.replace(/\d+$/, '') || 'U'
    let ref = p.ref,
      n = counts.get(base) || 1
    while (refs.has(ref)) ref = base + n++
    counts.set(base, n)
    refs.add(ref)
    return {
      ...clone(p),
      ref,
      ...add(p, d),
      ...(p.links ? { links: p.links.map((a) => ({ ...a, target: id(a.target) })) } : {}),
    }
  })
  const wires = fragment.wires.map((w) => ({
    ...clone(w),
    a: { ...w.a, id: id(w.a.id) },
    b: { ...w.b, id: id(w.b.id) },
    via: w.via.map((v) => add(v, d)),
    ...(w.readouts ? { readouts: moveWireReadouts(w, (v) => add(v, d)) } : {}),
  }))
  return {
    circuit: { parts: [...c.parts, ...parts], wires: [...c.wires, ...wires] },
    ids: [...parts, ...wires].map((p) => p.id),
    map: ids,
  }
}
export function subset(c: Circuit, ids: string[]) {
  const s = new Set(ids)
  return {
    parts: filterLinks(c.parts.filter((p) => s.has(p.id))),
    wires: c.wires.filter((w) => ends(w).every((e) => s.has(e.id))),
  }
}
export function splitWire(c: Circuit, w: Wire, route: Point[], at: Point) {
  let best = Infinity,
    point = at,
    idx = 0
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      d = sub(route[i], a),
      o = sub(at, a)
    const f = Math.max(0, Math.min(1, (d.x * o.x + d.y * o.y) / (d.x * d.x + d.y * d.y || 1)))
    const p = { x: a.x + d.x * f, y: a.y + d.y * f },
      dist = Math.hypot(at.x - p.x, at.y - p.y)
    if (dist < best) {
      best = dist
      point = p
      idx = i
    }
  }
  const j = part('junction', point, 'J' + (c.parts.filter((p) => p.type === 'junction').length + 1))
  const terminal = { id: j.id, pin: 'J' }
  const portion = lengthOf([...route.slice(0, idx), point]) / (lengthOf(route) || 1)
  const split = w.trace && splitPath(path(c, w), portion)
  if (split)
    j.physical = {
      ...split.point,
      width: w.trace!.width,
      height: w.trace!.width,
      depth: w.trace!.thickness,
    }
  const readouts = (points: Point[]) =>
    w.readouts
      ? Object.fromEntries(wireReadoutSegments(w, points).map(({ segment, flags }) => [segment, flags]))
      : undefined
  const first = split ? { ...w.trace!, via: split.before } : undefined
  const last = split ? { ...w.trace!, via: split.after } : undefined
  const plain = (p: Point) => ({ x: p.x, y: p.y })
  return {
    terminal,
    circuit: {
      parts: [...c.parts, j],
      wires: [
        ...c.wires.filter((o) => o !== w),
        {
          ...w,
          trace: first,
          b: terminal,
          via: route.slice(1, idx).map(plain),
          readouts: readouts([...route.slice(0, idx), point]),
        },
        {
          ...w,
          id: uid(),
          trace: last,
          a: terminal,
          via: route.slice(idx, -1).map(plain),
          readouts: readouts([point, ...route.slice(idx)]),
        },
      ],
    },
  }
}
