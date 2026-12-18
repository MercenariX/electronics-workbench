import {
  circuitSchema,
  type Circuit,
  type Part,
  type Project,
  type Snapshot,
  type Wire,
  type Definition,
} from './model'
import type { Bundle } from './packages'
// A packed file is still JSON. Resource numbers are local to a file. IDs used
// for ownership, links, versions and simulation paths are never content hashes.
type File = Project | Bundle
type Dict = Record<string, unknown>
const error = (): never => {
  throw Error('invalid')
}
const maxExpanded = 64_000_000
const common = new Set([
  'image',
  'symbol',
  'bindings',
  'rules',
  'housing',
  'ports',
  'params',
  'overrides',
  'heat',
  'physical',
  'samples',
  'graphic',
  'leadSpan',
  'pinLeads',
  'links',
  'trace',
  'si',
  'heatOptions',
  'experiments',
])
const defaults = { turn: 0, flip: false, level: 0, period: 2, w: 300, h: 180, label: '' }
function compact(doc: File) {
  // Edits replace objects. An unchanged block needs neither re-encoding nor a
  // second content comparison, even in an otherwise changed circuit.
  const blocks =
    doc.format === 'ewb' && doc.checkpoints?.length
      ? new WeakMap<object, { items: object[]; ref: unknown; row: unknown }>()
      : undefined
  function chunks<T extends object>(a: T[], row: (o: T) => unknown) {
    const list: unknown[] = []
    for (let i = 0; i < a.length; i += 64) {
      const old = blocks?.get(a[i])
      if (
        old &&
        old.row === row &&
        old.items.length === Math.min(a.length - i, 64) &&
        old.items.every((o, j) => a[i + j] === o)
      ) {
        list.push(old.ref)
      } else {
        const items = a.slice(i, i + 64)
        const ref = intern(items.map(row))
        blocks?.set(a[i], { items, ref, row })
        list.push(ref)
      }
    }
    return list
  }
  const pool: unknown[] = [],
    keys = new Map<string, number>(),
    cached = new WeakMap<object, unknown>()
  function intern(o: unknown) {
    const key = JSON.stringify(o)
    if (!key || key.length < 42) return o
    let n = keys.get(key)
    if (n == null) {
      n = pool.length
      keys.set(key, n)
      pool.push(o)
    }
    return { $: n }
  }
  function fields(o: object) {
    const result = { ...o } as Dict
    for (const key of Object.keys(result))
      if (common.has(key) && result[key] != null) result[key] = intern(result[key])
    return result
  }
  function partRow(p: Part) {
    const { id, type, x, y, ref, turn, flip, level, period, w, h, label, ...extra } = p
    const more = fields(extra)
    if (turn !== 0) more.turn = turn
    if (flip !== false) more.flip = flip
    if (level !== 0) more.level = level
    if (period !== 2) more.period = period
    if (w !== 300) more.w = w
    if (h !== 180) more.h = h
    if (label !== '') more.label = label
    return Object.keys(more).length ? [id, type, x, y, ref, more] : [id, type, x, y, ref]
  }
  function wireRow(o: Wire) {
    const { id, a, b, label, via, ...extra } = o
    const more = fields(extra)
    if (label !== '') more.label = label
    if (via.length) more.via = via
    return Object.keys(more).length
      ? [id, a.id, a.pin, b.id, b.pin, more]
      : [id, a.id, a.pin, b.id, b.pin]
  }
  function circuit(c: Circuit) {
    if (!cached.has(c))
      cached.set(c, intern({ $parts: chunks(c.parts, partRow), $wires: chunks(c.wires, wireRow) }))
    return cached.get(c)
  }
  function definition(d: Definition) {
    if (!cached.has(d)) cached.set(d, intern({ ...fields(d), circuit: circuit(d.circuit) }))
    return cached.get(d)
  }
  const snapshot = (p: Snapshot) => ({
    ...p,
    defs: p.defs.map(definition),
    sheets: p.sheets.map((s) => ({ ...fields(s), circuit: circuit(s.circuit) })),
  })
  const payload =
    doc.format === 'ewb'
      ? {
          ...snapshot(doc),
          checkpoints: doc.checkpoints?.map((h) => ({ ...h, state: snapshot(h.state) })),
        }
      : { ...doc, defs: doc.defs.map(definition), circuit: circuit(doc.circuit) }
  return JSON.stringify({ format: doc.format, version: 2, payload, resources: pool })
}
export function encode(doc: File) {
  // Small projects remain readable in the original format. Checkpoint-heavy files
  // go directly through block storage to avoid building a large intermediate JSON.
  if (doc.format === 'ewb' && doc.checkpoints?.length) return compact(doc)
  const plain = JSON.stringify(doc)
  if (plain.length < 16000 && !doc.defs.some((d) => d.image)) return plain
  const packed = compact(doc)
  return packed.length < plain.length ? packed : plain
}
export function decode(raw: unknown, verified?: WeakSet<Circuit>): unknown {
  const partBlocks = new WeakMap<object, Part[]>(),
    wireBlocks = new WeakMap<object, Wire[]>()
  const root = raw as Dict
  if (root?.version !== 2) return raw
  if (
    !['ewb', 'ewbs'].includes(String(root.format)) ||
    !Array.isArray(root.resources) ||
    root.resources.length > 180000 ||
    Object.keys(root).length !== 4 ||
    !root.payload
  )
    return error()
  const resources: unknown[] = [],
    cost: number[] = [],
    depth: number[] = []
  let mass = 0,
    maxDepth = 0
  function account(n: number) {
    mass += n
    if (mass > maxExpanded) error()
  }
  const pointer = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
  function visit(
    v: unknown,
    level = 0,
    blocks?: WeakMap<object, Part[]> | WeakMap<object, Wire[]>,
  ): unknown {
    if (level > 48) error()
    maxDepth = Math.max(maxDepth, level)
    if (v == null || typeof v !== 'object') {
      account(typeof v === 'string' ? v.length + 2 : 8)
      return v
    }
    if (Array.isArray(v)) {
      account(2 + v.length * 2)
      return v.map((o) => visit(o, level + 1))
    }
    const o = v as Dict,
      keys = Object.keys(o)
    if (Object.hasOwn(o, '$')) {
      const i = o.$ as number
      if (
        keys.length !== 1 ||
        !Number.isSafeInteger(i) ||
        i < 0 ||
        i >= resources.length ||
        level + depth[i] > 48
      )
        error()
      maxDepth = Math.max(maxDepth, level + depth[i])
      const resource = resources[i]
      // Charge for references only when the actual object is reused after parsing.
      // Arbitrary array/object references still pay their full expanded cost.
      account(verified?.has(resource as Circuit) || blocks?.has(resource as object) ? 8 : cost[i])
      return resource
    }
    if (Object.hasOwn(o, '$parts')) {
      const build = (chunks: unknown, part: boolean) => {
        if (!Array.isArray(chunks) || chunks.length > (part ? 782 : 1563)) return error()
        const output: (Part | Wire | Dict)[] = []
        const cache = verified && (part ? partBlocks : wireBlocks)
        for (const group of chunks) {
          const block = visit(group, level + 1, cache)
          if (!Array.isArray(block) || block.length > 64) return error()
          account(8 * block.length)
          if (output.length + block.length > (part ? 50000 : 100000)) error()
          const prior = cache?.get(block)
          if (prior) {
            output.push(...prior)
            continue
          }
          const rows: Dict[] = []
          for (const r of block) {
            if (!Array.isArray(r) || (r.length !== 5 && r.length !== 6)) return error()
            const [id, a, b, c, d, extra] = r
            if (r.length === 6 && !pointer(extra)) error()
            const reserved = part ? ['id', 'type', 'x', 'y', 'ref'] : ['id', 'a', 'b']
            if (extra && reserved.some((k) => Object.hasOwn(extra, k))) error()
            account(112)
            rows.push(
              part
                ? { ...defaults, id, type: a, x: b, y: c, ref: d, ...extra }
                : { id, a: { id: a, pin: b }, b: { id: c, pin: d }, label: '', via: [], ...extra },
            )
          }
          if (!verified) output.push(...rows)
          else if (part) {
            const items = circuitSchema.shape.parts.parse(rows)
            partBlocks.set(block, items)
            output.push(...items)
          } else {
            const items = circuitSchema.shape.wires.parse(rows)
            wireBlocks.set(block, items)
            output.push(...items)
          }
        }
        return output
      }
      if (keys.length !== 2) return error()
      const circuit = { parts: build(o.$parts, true), wires: build(o.$wires, false) } as Circuit
      verified?.add(circuit)
      return circuit
    }
    const copy: Dict = Object.create(null)
    account(2)
    for (const k of keys) {
      if (k.startsWith('$') || Object.hasOwn(Object.prototype, k)) error()
      account(k.length + 4)
      copy[k] = visit(o[k], level + 1)
    }
    return copy
  }
  for (const item of root.resources) {
    const start = mass
    maxDepth = 0
    resources.push(visit(item))
    cost.push(mass - start)
    depth.push(maxDepth)
  }
  const doc = visit(root.payload) as Dict
  if (doc.format !== root.format || doc.version !== 1) error()
  return doc
}
// Zod deliberately returns clean objects. Restore sharing only across immutable
// model data, never across solver memories or independently edited instances.
export function share<T extends File>(doc: T): T {
  const seen = new Map<string, unknown>()
  function shared<A>(v: A): A {
    if (v == null) return v
    const key = JSON.stringify(v)
    if (!seen.has(key)) seen.set(key, v)
    return seen.get(key) as A
  }
  function apply(p: File) {
    for (const d of p.defs) {
      d.circuit = shared(d.circuit)
      if (d.rules) d.rules = shared(d.rules)
      if (d.bindings) d.bindings = shared(d.bindings)
      if (d.symbol) d.symbol = shared(d.symbol)
      if (d.image) d.image = shared(d.image)
      d.ports = shared(d.ports)
    }
    if (p.format === 'ewb') {
      if (p.checkpoints?.length) for (const cp of p.checkpoints) apply(cp.state)
      for (const s of p.sheets) if (s.source) s.circuit = shared(s.circuit)
    }
  }
  apply(doc)
  return doc
}
