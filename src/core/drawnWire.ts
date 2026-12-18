import { type Circuit, type End, isTerminal } from './model'
import { widthOf } from './devices'

// Only pencil-created wire-only islands may adopt a domain from the first
// real terminal they meet. Existing circuitry is never silently retagged.
export function adoptDrawnIsland(
  c: Circuit,
  end: End | undefined,
  segment: string | undefined,
  domain: string,
): Circuit | undefined {
  return retarget(c, end, segment, domain, false)
}

// A single-bit terminal (possibly with a wire and other single-bit terminals)
// can be used as an electrical I/O. A real gate, bus or component locks the net.
function retarget(
  c: Circuit,
  end: End | undefined,
  segment: string | undefined,
  domain: string,
  terminals: boolean,
): Circuit | undefined {
  const initial = end?.id ?? c.wires.find((w) => w.id === segment)?.a.id
  if (!initial || (domain !== 'digital' && domain !== 'analog')) return undefined
  const parts = new Map(c.parts.map((p) => [p.id, p]))
  const byPart = new Map<string, typeof c.wires>()
  for (const w of c.wires)
    for (const id of new Set([w.a.id, w.b.id])) {
      if (!byPart.has(id)) byPart.set(id, [])
      byPart.get(id)!.push(w)
    }
  const found = new Set([initial])
  let hasTerminal = false
  for (const id of found) {
    const p = parts.get(id)
    if (!p) return
    if (terminals && isTerminal(p.type) && !p.impl && widthOf(p) === 1) hasTerminal = true
    else if (p.type !== 'junction' || !byPart.get(id)?.length) return
    for (const w of byPart.get(id) ?? []) {
      if (!terminals && !w.drawn) return undefined
      found.add(w.a.id)
      found.add(w.b.id)
    }
  }
  if (terminals && !hasTerminal) return
  return {
    ...c,
    parts: c.parts.map((p) =>
      found.has(p.id)
        ? { ...p, domain: domain === 'digital' && isTerminal(p.type) ? undefined : domain }
        : p,
    ),
  }
}

type Contact = { end?: End; segment?: string; domain: string }
export function reconcile(c: Circuit, a: Contact, b: Contact) {
  if (a.domain === b.domain) return { c, domain: a.domain }
  // Uncommitted wire strokes adopt the model before considering any I/O.
  for (const terminals of [false, true]) {
    for (const [from, to] of a.domain === 'analog'
      ? [
          [b, a],
          [a, b],
        ]
      : [
          [a, b],
          [b, a],
        ]) {
      const next = retarget(c, from.end, from.segment, to.domain, terminals)
      if (next) return { c: next, domain: to.domain }
    }
  }
}
