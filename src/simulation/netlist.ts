// Common node identities for the DC, transient and small-signal engines.
// Each occurrence has a distinct path. Slash and @ cannot appear in persisted IDs.
import { type Circuit, type Lib, type Part, partDomain, pinsFor, key } from '../core/model'
import { groundedVoltage, metering, sourceI, sourceV } from '../core/devices'
import { mapped, externalPins } from '../core/variants'
type Edge = { to: string; id: string; sign: number }
// Kirchhoff's current law determines the flow through every cut edge of
// an ideal-wire net. The current split over a cycle is indeterminate. Treat
// all ground symbols as connected to a common invisible reference, so paths
// between two ground symbols are also ambiguous. Compile the reduction once.
type Branch = { child: string; parent: string; sign: number; wire?: string }
function currentPlan(adj: Map<string, Edge[]>, gnd: Set<string>) {
  const order: Branch[] = []
  const discovered = new Map<string, number>()
  type Frame = { node: string; index: number; low: number; next: number; grounded: boolean; via?: Edge }
  const open = (node: string, via?: Edge): Frame => {
    const index = discovered.size
    discovered.set(node, index)
    return { node, index, low: index, next: 0, grounded: gnd.has(node), via }
  }
  // Start at a ground where possible. Use explicit frames so long freehand
  // paths can't exhaust the JS call stack. Parallel wires have distinct IDs.
  for (const root of [...gnd, ...adj.keys()]) {
    if (discovered.has(root)) continue
    const stack = [open(root)]
    while (stack.length) {
      const here = stack[stack.length - 1]
      const edge = adj.get(here.node)![here.next++]
      if (edge) {
        if (edge.id === here.via?.id) continue
        const other = discovered.get(edge.to)
        if (other === undefined) stack.push(open(edge.to, edge))
        else here.low = Math.min(here.low, other)
        continue
      }
      stack.pop()
      if (!here.via) continue
      const parent = stack[stack.length - 1]
      const unique = here.low > parent.index && !here.grounded
      order.push({
        child: here.node,
        parent: parent.node,
        sign: here.via.sign,
        wire: unique ? here.via.id : undefined,
      })
      parent.low = Math.min(parent.low, here.low)
      parent.grounded ||= here.grounded
    }
  }
  return order
}

export type Boundary = {
  id: string
  pins: { node: string; edge: string; name: string }[]
  children: string[]
}

const localSources = new Set([...sourceV, ...sourceI].filter((type) => !groundedVoltage(type)))
const floatingParts = new Set([
  ...localSources, 'resistor', 'rheostat', 'ntc', 'ldr', 'capacitor', 'varcap', 'polar',
  'inductor', 'varind', 'speaker', 'switcher', 'button', 'ammeter',
])

export function electricalGraph(c: Circuit, l: Lib) {
  const parts: Part[] = [],
    boundaries: Boundary[] = []
  const adj = new Map<string, Edge[]>(),
    gnd = new Set<string>()
  function connect(a: string, b: string, id: string) {
    if (!adj.has(a) || !adj.has(b)) throw Error('unsupported')
    adj.get(a)!.push({ to: b, id, sign: 1 })
    adj.get(b)!.push({ to: a, id, sign: -1 })
  }
  const scopes = [{ c, prefix: '', level: 0 }],
    pending: { a: string; b: string; id: string }[] = []
  let budget = 0
  while (scopes.length) {
    const { c, prefix, level } = scopes.pop()!
    if (level > 128) throw Error('complex')
    const ids = new Set<string>()
    for (const p of c.parts) {
      if (partDomain(p, l) !== 'analog') continue
      const id = prefix + p.id
      ids.add(p.id)
      const pins = pinsFor(p, l)
      budget += pins.length * (1 + prefix.length)
      if (budget > 2e6 || adj.size > 20000) throw Error('complex')
      for (const q of pins) adj.set(id + '.' + q.id, [])
      if (p.type === 'ground') gnd.add(id + '.G')
      const def = l.get(p.impl ?? p.type)
      if (def?.kind === 'analog') {
        const inner = mapped(def, p),
          scope = id + '/'
        const exposed = externalPins(p, def, l)
        const terminals = pins.map((q) => {
          const port = exposed.find((r) => r.id === q.id)
          if (!port) throw Error('unsupported')
          const node = id + '.' + q.id,
            edge = id + '@' + q.id
          pending.push({ a: node, b: scope + key(port.target), id: edge })
          return { node, edge, name: q.name }
        })
        boundaries.push({ id, pins: terminals, children: inner.parts.map((o) => scope + o.id) })
        scopes.push({ c: inner, prefix: scope, level: level + 1 })
      } else if (!['junction', 'analogPort'].includes(p.type)) {
        parts.push(prefix ? { ...p, id } : p)
      }
    }
    for (const w of c.wires)
      if (ids.has(w.a.id)) connect(prefix + key(w.a), prefix + key(w.b), prefix + w.id)
  }
  for (const { a, b, id } of pending) connect(a, b, id)
  if (!parts.length) throw Error('needAnalog')
  const physical = parts.filter((p) => !metering.includes(p.type))
  const terminals = new Set(gnd)
  const pins = new Map(physical.map((p) => [
    p.id, pinsFor(p, l).map((q) => p.id + '.' + q.id),
  ]))
  for (const group of pins.values()) for (const pin of group) terminals.add(pin)
  const nets: Set<string>[] = []
  const net = new Map<string, number>()
  for (const addr of adj.keys()) {
    if (net.has(addr)) continue
    const set = new Set([addr])
    for (const o of set) for (const e of adj.get(o)!) set.add(e.to)
    const id = nets.length
    for (const a of set) net.set(a, id)
    nets.push(set)
  }
  // This union operates on whole ideal-wire nets, not solver rows.
  // Ideal meters observe their two terminals without joining the islands.
  const parent = nets.map((_, i) => i)
  const root = (i: number) => {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (const group of pins.values()) {
    for (const pin of group.slice(1)) parent[root(net.get(pin)!)] = root(net.get(group[0])!)
  }
  const grounded = new Set([...gnd].map((pin) => root(net.get(pin)!)))
  const sourceReturns = new Map<number, string>()
  const unsupported = new Set<number>()
  for (const p of physical) {
    const group = pins.get(p.id)!
    if (!group.length) continue
    const island = root(net.get(group[0])!)
    if (gnd.size && (groundedVoltage(p.type) || p.type === 'input')) grounded.add(island)
    if (!floatingParts.has(p.type) || group.length !== 2) unsupported.add(island)
    if (localSources.has(p.type) && group.length === 2) {
      const candidate = p.id + '.N'
      const previous = sourceReturns.get(island)
      if (!previous || candidate < previous) sourceReturns.set(island, candidate)
    }
  }

  const references = new Map<string, string>()
  const index = new Map<string, number>()
  let n = 0
  for (const [id, set] of nets.entries()) {
    const pins = [...set]
    if (!pins.some((pin) => terminals.has(pin))) {
      // A bare wire or observer-only net has no electrical voltage.
      for (const pin of set) adj.delete(pin)
      continue
    }
    const island = root(id)
    const local = !grounded.has(island) && !unsupported.has(island) ? sourceReturns.get(island) : undefined
    if (!local && !gnd.size) throw Error('groundNeeded')
    const row = pins.some((pin) => gnd.has(pin)) || (local != null && net.get(local) === id) ? -1 : n++
    for (const pin of set) {
      index.set(pin, row)
      if (local != null) references.set(pin, local)
    }
  }
  if (!index.size && !gnd.size) throw Error('groundNeeded')
  const differentReferences = (a: string, b: string) =>
    !index.has(a) || !index.has(b) || references.get(a) !== references.get(b)
  const undefinedMeters = new Set(
    parts.filter((p) => metering.includes(p.type) && differentReferences(p.id + '.P', p.id + '.N')).map((p) => p.id),
  )
  // The implicit return is 0 V, not a wireable terminal. Keep it out of the
  // adjacency graph so measured wire currents use only visible conductors.
  for (const p of parts) if (groundedVoltage(p.type)) index.set(p.id + '.N', -1)
  if (n > 200) throw Error('complex')
  return {
    parts,
    boundaries: boundaries.filter((b) => b.pins.every((p) => index.has(p.node))),
    adj,
    gnd,
    references,
    undefinedMeters,
    currentPlan: currentPlan(adj, gnd),
    index,
    n,
  }
}
export type Network = ReturnType<typeof electricalGraph>

export const differentReferences = (g: Network, a: string, b: string) =>
  !g.index.has(a) || !g.index.has(b) || g.references.get(a) !== g.references.get(b)