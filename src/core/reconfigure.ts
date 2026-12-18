import { type Circuit, type Part, type Lib, pinsFor } from './model'
import { remove } from './edit'
import { fitsFamily } from './families'

export function reconnect(c: Circuit, l: Lib, changes: Map<string, Part>) {
  const pins = new Map<string, Set<string>>(),
    affected = new Set<string>()
  const parts = c.parts.map((p) => {
    const next = changes.get(p.id)
    if (!next) return p
    if (next.count !== undefined && (!l.has(next.type) || !fitsFamily(l.get(next.type)!, next.count)))
      throw Error('badSymbol')
    const keep = new Set(pinsFor(next, l).map((q) => q.id))
    pins.set(p.id, keep)
    if (!next.physical?.pads) return next
    const pads = { ...next.physical.pads }
    for (const id of Object.keys(pads))
      if (!keep.has(id)) {
        delete pads[id]
        affected.add(p.ref + '.' + id)
      }
    return { ...next, physical: { ...next.physical, pads } }
  })
  const refs = new Map(parts.map((p) => [p.id, p.ref]))
  const drop = c.wires
    .filter((w) => {
      let disconnected = false
      for (const e of [w.a, w.b])
        if (pins.has(e.id) && !pins.get(e.id)!.has(e.pin)) {
          affected.add(refs.get(e.id) + '.' + e.pin)
          disconnected = true
        }
      return disconnected
    })
    .map((w) => w.id)
  const next = { ...c, parts }
  return { circuit: drop.length ? remove(next, drop) : next, pins: [...affected], removed: drop }
}
