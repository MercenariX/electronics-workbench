import { key, type Wire } from '../core/model'
import type { compile, Signals } from './digital'

type Graph = ReturnType<typeof compile>
type Edge = { id: string; next: string; sign: 1 | -1 }

// Digital logic resolves voltage levels, not amperes. Orient signal markers
// from a single active output toward receivers, independently of draw order.
// Junctions are passive. Do not invent a source on a floating or contended bus.
export function signalPaths(wires: Wire[], graph: Graph, levels: Signals, drivers: Signals) {
  const edges = new Map<string, Edge[]>()
  const sources = new Map<string, string | null>()
  const singleDriver = new Map<string, string | null>()
  const add = (pin: string, edge: Edge) => {
    if (!edges.has(pin)) edges.set(pin, [])
    edges.get(pin)!.push(edge)
  }
  for (const w of wires) {
    const a = key(w.a),
      b = key(w.b)
    if (levels.get(a) !== '1' && levels.get(b) !== '1') continue
    add(a, { id: w.id, next: b, sign: 1 })
    add(b, { id: w.id, next: a, sign: -1 })
  }
  for (const pin of edges.keys()) {
    if (graph.roles.get(pin) !== 'out') continue
    const net = graph.nets.root(pin)
    if (graph.multiple.has(net)) {
      // A disabled tri-state output reads the bus voltage too. Check its
      // actual drive, including any driver inside a hierarchical component.
      if (!singleDriver.has(net)) {
        const active = graph.multiple.get(net)!.filter((id) => drivers.get(id) === '1')
        singleDriver.set(net, active.length === 1 ? active[0] : null)
      }
      const active = singleDriver.get(net)
      if (!active || (active !== pin && !active.startsWith(pin.split('.')[0] + '/'))) continue
    }
    sources.set(net, sources.has(net) ? null : pin)
  }
  const queue: string[] = []
  const depth = new Map<string, number>()
  for (const pin of sources.values())
    if (pin) {
      queue.push(pin)
      depth.set(pin, 0)
    }
  for (let i = 0; i < queue.length; i++) {
    const pin = queue[i]
    for (const { next } of edges.get(pin)!)
      if (!depth.has(next)) {
        queue.push(next)
        depth.set(next, depth.get(pin)! + 1)
      }
  }
  // Walk back only along paths ending at a receiving pin. Dead stubs
  // may have a valid logic level but carry no transmitted signal.
  const reached = new Set<string>()
  const directions = new Map<string, number>()
  for (let i = queue.length - 1; i >= 0; i--) {
    const pin = queue[i]
    if (graph.roles.get(pin) !== 'in' && !reached.has(pin)) continue
    for (const { id, next, sign } of edges.get(pin)!)
      if (depth.get(next) === depth.get(pin)! - 1) {
        directions.set(id, -sign)
        reached.add(next)
      }
  }
  return directions
}
