import { adoptDrawnIsland } from './drawnWire'
import {
  type Circuit,
  type End,
  type Lib,
  type Geometry,
  ends,
  key,
  part,
  reference,
  geometry,
} from './model'
import type { Point } from './geometry'
import { splitWire } from './edit'
import { wireReadoutSegments } from './model'

export type WireSide = 'a' | 'b'

export function rewire(
  c: Circuit,
  l: Lib,
  g: Geometry,
  id: string,
  side: WireSide,
  at: Point,
  target?: End | { wire: string },
): Circuit {
  const old = c.wires.find((w) => w.id === id)
  if (!old) return c
  const original = old[side],
    fixed = old[side === 'a' ? 'b' : 'a']
  const pin = g.pins.get(key(original))
  if (!pin || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return c
  if (target && 'wire' in target) {
    const destId = target.wire
    const dest = c.wires.find((w) => w.id === destId)
    const line = g.routes.get(destId)
    if (!dest || dest === old || !line || ends(dest).some((e) => key(e) === key(fixed))) return c
    const domain = g.pins.get(key(dest.a))?.domain ?? 'digital'
    if (domain !== (pin.domain ?? 'digital')) {
      const adopted = adoptDrawnIsland(c, original, undefined, domain)
      const other = !adopted && adoptDrawnIsland(c, undefined, destId, pin.domain ?? 'digital')
      const candidate = adopted || other
      if (!candidate) return c
      const result = rewire(candidate, l, geometry(candidate, l), id, side, at, target)
      return result === candidate ? c : result
    }
    const split = splitWire(c, dest, line, at)
    const joined = {
      ...split.circuit,
      parts: split.circuit.parts.map((p) =>
        p.id === split.terminal.id
          ? {
              ...p,
              domain: domain === 'analog' ? ('analog' as const) : ('digital' as const),
              automatic: true,
            }
          : p,
      ),
    }
    const next = rewire(joined, l, geometry(joined, l), id, side, at, split.terminal)
    return next === joined ? c : next
  }
  const attaching = target !== undefined
  if (target) {
    const targetKey = key(target)
    const dest = g.pins.get(targetKey)
    if (!dest) return c
    if ((dest.domain ?? 'digital') !== (pin.domain ?? 'digital')) {
      const adopted = adoptDrawnIsland(c, original, undefined, dest.domain ?? 'digital')
      const other = !adopted && adoptDrawnIsland(c, target, undefined, pin.domain ?? 'digital')
      const candidate = adopted || other
      if (!candidate) return c
      const result = rewire(candidate, l, geometry(candidate, l), id, side, at, target)
      return result === candidate ? c : result
    }
    if (
      targetKey === key(original) ||
      targetKey === key(fixed) ||
      c.wires.some(
        (w) =>
          w.id !== id &&
          ends(w).some((e) => key(e) === key(fixed)) &&
          ends(w).some((e) => key(e) === targetKey),
      )
    )
      return c
  }
  const previous = c.parts.find((p) => p.id === original.id)
  const exclusiveLoose =
    previous?.looseEnd && !c.wires.some((w) => w.id !== id && ends(w).some((e) => e.id === previous.id))
  let parts = c.parts
  if (!target) {
    if (exclusiveLoose && previous) {
      parts = parts.map((p) => (p.id === previous.id ? { ...p, ...at } : p))
      target = original
    } else {
      const loose = {
        ...part('junction', at, reference(c, 'junction')),
        domain: pin.domain === 'analog' ? ('analog' as const) : ('digital' as const),
        looseEnd: true as const,
      }
      parts = [...parts, loose]
      target = { id: loose.id, pin: 'J' }
    }
  } else if (exclusiveLoose && previous) {
    parts = parts.filter((p) => p.id !== previous.id)
  }
  if (attaching && target.id !== original.id && parts.some((p) => p.id === target!.id && p.looseEnd))
    parts = parts.map((p) => (p.id === target!.id ? { ...p, looseEnd: undefined } : p))
  // A physical trace keeps its own route/parameters; the graphical connection and via are separate.
  let next = { ...old, [side]: target }
  const wires = c.wires.map((w) => (w === old ? next : w))
  if (old.readouts) {
    const route = geometry({ parts, wires }, l).routes.get(id) ?? []
    const retained = Object.fromEntries(
      wireReadoutSegments(old, route).map(({ segment, flags }) => [segment, flags]),
    )
    next = { ...next, readouts: Object.keys(retained).length ? retained : undefined }
  }
  return {
    ...c,
    parts,
    wires: next === wires.find((w) => w.id === id) ? wires : wires.map((w) => (w.id === id ? next : w)),
  }
}
