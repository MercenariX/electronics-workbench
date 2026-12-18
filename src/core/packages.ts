import { decode, encode, share } from './resources'
import { revision } from './revisions'
import { validFamily, fitsFamily } from './families'
import { pngSize, symbolGeometry } from './symbol'
import { validLinks } from './legacyFields'
import { validInterface } from '../simulation/bridge'
import {
  refs,
  dependencies,
  shape,
  modified,
  complete,
  matches,
  validBindings,
  sameSeries,
} from './variants'
import { multi, validParams, gates, widthOf, domain } from './devices'
import { z } from 'zod'
import {
  partDomain,
  isTerminal,
  type Project,
  projectSchema,
  packedProjectSchema,
  defaultsSchema,
  sheetSchema,
  standardSchema,
  type Definition,
  defSchema,
  type Circuit,
  circuitSchema,
  type Lib,
  type End,
  ends,
  library,
  isCustom,
  basic,
  key,
  geometry,
  pinsFor,
  pinTemplates,
  pinShape,
  part,
  uid,
  wire,
  type Port,
  reference,
} from './model'
import { subset, elements } from './edit'
const offset = z.strictObject({ x: z.number().min(-1e12).max(1e12), y: z.number().min(-1e12).max(1e12) })
const headerSchema = sheetSchema
  .omit({ circuit: true, placement: true })
  .extend({ offset: offset.optional() })
export const packageSchema = z.strictObject({
  symbols: standardSchema.optional(),
  header: headerSchema.optional(),
  locations: z
    .array(
      z.strictObject({
        id: sheetSchema.shape.id,
        source: sheetSchema.shape.id,
        name: sheetSchema.shape.name,
        position: offset,
        generatedSize: sheetSchema.shape.generatedSize,
      }),
    )
    .max(511)
    .optional(),
  format: z.literal('ewbs'),
  defaults: defaultsSchema.optional(),
  version: z.literal(1),
  circuit: circuitSchema,
  defs: z.array(defSchema).max(2048),
})
export type Bundle = z.infer<typeof packageSchema>
const fail = (): never => {
  throw Error('invalid')
}
const unique = (ids: string[]) => {
  if (new Set(ids).size !== ids.length) fail()
}
export function closure(
  c: Circuit,
  l: Lib,
  all = false,
  extra: string[] = [],
  choices: Project['defaults'] = [],
) {
  const deps = new Set([...refs(c), ...extra])
  const types = new Set<string>()
  const include = (c: Circuit) => {
    for (const p of c.parts) {
      if (types.has(p.type)) continue
      types.add(p.type)
      for (const item of choices) if (item.base === p.type) deps.add(item.implementation)
      for (const d of l.values()) if (d.association?.base === p.type) deps.add(d.id)
    }
  }
  if (all) include(c)
  for (const id of deps) {
    const d = l.get(id) ?? fail()
    for (const ref of dependencies(d)) deps.add(ref)
    if (all) {
      include(d.circuit)
      for (const alt of l.values())
        if (sameSeries(d, alt) || alt.association?.base === d.id) deps.add(alt.id)
    }
  }
  return [...deps].map((k) => l.get(k)!)
}
export function validate(doc: Project | Bundle) {
  const l = library(doc.defs)
  unique([...basic, ...doc.defs.map((d) => d.id)])
  const layout = pinTemplates(l),
    matched = new Set<string>()
  let size = 0
  function check(c: Circuit) {
    unique(elements(c).map((o) => o.id))
    if (!validLinks(c, l)) fail()
    const pins = new Map<string, string>()
    for (const p of c.parts) {
      if (isCustom(p.type) && !l.has(p.type)) fail()
      if (!validParams(p)) fail()
      if (p.count !== undefined && (!l.has(p.type) || !fitsFamily(l.get(p.type)!, p.count))) fail()
      if (p.looseEnd && p.automatic) fail()
      if (p.type !== 'junction') {
        if (p.automatic !== undefined || p.looseEnd !== undefined) fail()
        if (
          p.domain !== undefined &&
          !(p.domain === 'analog' && isTerminal(p.type) && widthOf(p) === 1 && !p.impl)
        )
          fail()
      }
      if (p.overrides && !l.has(p.impl ?? p.type)) fail()
      const qs = layout(p)
      if (p.impl) {
        if (p.rules || !l.has(p.impl)) fail()
        const contract = p.impl + '|' + pinShape(p)
        if (!matched.has(contract)) {
          if (!matches(p, l.get(p.impl)!, l)) fail()
          matched.add(contract)
        }
      }
      if (
        p.rules &&
        (!gates.includes(p.type) || !complete(p.rules, qs.filter((q) => q.dir === 'in').length, 1))
      )
        fail()
      const def = l.get(p.impl ?? p.type)
      if (p.housing && !def?.housing) fail()
      if (def && (def.bindings?.length || p.overrides) && !validBindings(def, p)) fail()
      for (const q of qs) pins.set(p.id + '.' + q.id, q.domain ?? 'digital')
    }
    size += pins.size + c.wires.length
    if (size > 500000) fail()
    for (const w of c.wires)
      if (
        !pins.has(key(w.a)) ||
        !pins.has(key(w.b)) ||
        pins.get(key(w.a)) !== pins.get(key(w.b)) ||
        key(w.a) === key(w.b)
      )
        fail()
  }
  const done = new Set<string>(),
    todo = new Map<string, string[]>()
  for (const d of doc.defs) {
    if (!validFamily(d)) fail()
    check(d.circuit)
    unique(d.ports.map((p) => p.id))
    if (
      d.symbol &&
      (!symbolGeometry(d.symbol, d.ports).valid ||
        Object.keys(d.symbol.pins).some((id) => !d.ports.some((p) => p.id === id)))
    )
      fail()
    if (d.symbol?.artwork) {
      if (!d.image) fail()
      const actual = pngSize(d.image!)
      if (actual.w !== d.symbol.artwork.w || actual.h !== d.symbol.artwork.h) fail()
    }
    unique(d.ports.map((p) => p.name.trim()))
    const parts = new Map(d.circuit.parts.map((p) => [p.id, p]))
    if (!d.ports.length || !validBindings(d) || !validInterface(d.circuit, l)) fail()
    if ((d.kind === 'analog') !== d.circuit.parts.some((o) => o.type === 'analogPort')) fail()
    if (
      d.kind === 'analog' &&
      (d.rules ||
        d.useTable ||
        d.circuit.parts.filter((o) => o.type === 'analogPort').length !== d.ports.length)
    )
      fail()
    const ins = d.ports.filter((q) => q.dir === 'in').length
    if (
      d.tableOnly &&
      (!d.useTable ||
        d.circuit.wires.length ||
        d.bindings?.length ||
        d.circuit.parts.some((p) => !['input', 'output'].includes(p.type)))
    )
      fail()
    if ((d.useTable && !d.rules) || (d.rules && !complete(d.rules, ins, d.ports.length - ins))) fail()
    for (const q of d.ports) {
      const p = parts.get(q.target.id)
      if (d.kind === 'analog') {
        if (!q.name.trim() || !p || p.type !== 'analogPort' || q.target.pin !== 'J') fail()
        continue
      }
      if (
        !q.name.trim() ||
        !p ||
        !(q.dir === 'in' ? ['input', 'logicDrive'] : ['output', 'logicSense']).includes(p.type) ||
        (domain(p.type) === 'analog'
          ? q.target.pin !== 'P'
          : !pinsFor(p, l).some((pin) => pin.id === q.target.pin))
      )
        fail()
    }
    unique(d.ports.map((q) => key(q.target)))
    for (const p of parts.values())
      if (['input', 'output'].includes(p.type) && widthOf(p) > 1) {
        const exposed = d.ports.filter((q) => q.target.id === p.id)
        if (exposed.length && exposed.length !== widthOf(p)) fail()
      }
    if (d.association) {
      const { base, inputs, count } = d.association
      if (count != null && (!l.has(base) || !fitsFamily(l.get(base)!, count))) fail()
      if (inputs !== undefined && !multi.includes(base)) fail()
      if (!matches(shape(base, inputs, count), d, l)) fail()
    }
    todo.set(d.id, dependencies(d))
  }
  while (todo.size) {
    const n = todo.size
    for (const [id, deps] of todo)
      if (deps.every((k) => done.has(k))) {
        done.add(id)
        todo.delete(id)
      }
    if (todo.size === n) fail()
  }
  unique((doc.defaults ?? []).map((d) => d.base))
  for (const { base, implementation } of doc.defaults ?? []) {
    const d = l.get(implementation) ?? fail()
    if (!matches(shape(base, d.association?.inputs, d.association?.count), d, l)) fail()
  }
  if (doc.format === 'ewb') {
    unique(doc.sheets.map((s) => s.id))
    unique((doc.checkpoints ?? []).map((h) => h.id))
    for (const h of doc.checkpoints ?? []) validate(h.state)
    if (!doc.sheets.some((s) => s.id === doc.active)) fail()
    for (const s of doc.sheets) {
      if (s.source && !l.has(s.source)) fail()
      if (s.placement && !doc.sheets.some((h) => h.id === s.placement!.parent && !h.placement)) fail()
      if (s.generatedSize != null && (!s.source || !fitsFamily(l.get(s.source)!, s.generatedSize)))
        fail()
      if (
        s.dielectric &&
        !s.circuit.parts.some(
          (p) => p.id === s.dielectric && ['substrate', 'dielectric'].includes(p.type),
        )
      )
        fail()
      if (
        s.returnPlane &&
        !s.circuit.parts.some(
          (p) => p.id === s.returnPlane && ['copper', 'surface', 'shield'].includes(p.type),
        )
      )
        fail()
      check(s.circuit)
    }
  } else {
    const h = doc.header
    if (h) {
      if (h.source && !l.has(h.source)) fail()
      if (h.generatedSize != null && (!h.source || !fitsFamily(l.get(h.source)!, h.generatedSize)))
        fail()
      for (const [k, types] of [
        [h.dielectric, ['dielectric', 'substrate']],
        [h.returnPlane, ['copper', 'surface', 'shield']],
      ] as const)
        if (
          k &&
          !doc.circuit.parts.some((p) => p.id === k && (types as readonly string[]).includes(p.type))
        )
          fail()
    }
    unique((doc.locations ?? []).map((s) => s.id))
    for (const s of doc.locations ?? []) {
      const d = l.get(s.source) ?? fail()
      if (s.generatedSize != null && !fitsFamily(d, s.generatedSize)) fail()
    }
    check(doc.circuit)
  }
}
export function readFile(data: string) {
  if (data.length > 10000000) fail()
  const source = JSON.parse(data)
  const verified =
    source?.version === 2 && source.format === 'ewb' && source.payload?.checkpoints?.length
      ? new WeakSet<Circuit>()
      : undefined
  const raw = decode(source, verified) as Record<string, unknown>
  if (raw?.format === 'ewb' && raw.version === 0) {
    raw.version = 1
    raw.speed ??= 1
  }
  const doc =
    raw?.format === 'ewb'
      ? (verified ? packedProjectSchema(verified) : projectSchema).parse(raw)
      : packageSchema.parse(raw)
  validate(doc)
  return share(doc)
}
export function serialize(doc: Project | Bundle) {
  const data = encode(doc)
  if (new TextEncoder().encode(data).length > 10000000) fail()
  readFile(data)
  return data
}
export function bundle(
  circuit: Circuit,
  l: Lib,
  all = false,
  defaults: Project['defaults'] = [],
): Bundle {
  const defs = closure(circuit, l, all, [], defaults)
  const types = new Set(
    [circuit, ...defs.map((d) => d.circuit)].flatMap((c) => c.parts.map((p) => p.type)),
  )
  const included = defaults.filter(
    (o) => types.has(o.base) && defs.some((d) => d.id === o.implementation),
  )
  return {
    format: 'ewbs',
    version: 1,
    circuit,
    defs,
    ...(included.length ? { defaults: included } : {}),
  }
}
export function merge(existing: Definition[], pkg: Bundle) {
  validate(pkg)
  const defs = [...existing],
    l = library(existing),
    map = new Map<string, string>()
  const pending = new Set(pkg.defs)
  const series = new Map<string, string>()
  const additions = new Map<Definition, Definition>()
  const identical = (a: Definition, b: Definition) =>
    JSON.stringify(defSchema.parse(a)) === JSON.stringify(defSchema.parse(b))
  const convert = (c: Circuit): Circuit => ({
    ...c,
    parts: c.parts.map((p) => ({
      ...p,
      type: map.get(p.type) ?? p.type,
      ...(p.impl ? { impl: map.get(p.impl) ?? p.impl } : {}),
    })),
  })
  while (pending.size) {
    for (const def of pending) {
      if (dependencies(def).some((k) => !map.has(k))) continue
      pending.delete(def)
      let d = { ...def, circuit: convert(def.circuit) }
      if (def.association)
        d.association = {
          ...def.association,
          base: map.get(def.association.base) ?? def.association.base,
        }
      const old = l.get(d.id)
      const source = d.series ?? d.id
      if (old && identical(old, d)) {
        map.set(d.id, d.id)
        series.set(source, source)
        continue
      }
      // A second import of a conflicting package must resolve to its existing
      // renamed copy only if the complete converted contents still agree.
      const prior = defs.find(
        (q) =>
          q.imported?.id === d.id &&
          q.imported.name === d.name &&
          q.imported.series === d.series &&
          identical(q, { ...d, id: q.id, name: q.name, series: q.series, imported: q.imported }),
      )
      if (prior) {
        map.set(d.id, prior.id)
        series.set(source, prior.series ?? prior.id)
        continue
      }
      if (old) {
        d.id = uid()
        if (!series.has(source)) series.set(source, d.id)
      }
      additions.set(def, d)
      let i = 2
      while (defs.some((o) => o.name === d.name && o.version === d.version))
        d.name = def.name.slice(0, 110) + ' (' + i++ + ')'
      map.set(def.id, d.id)
      defs.push(d)
      l.set(d.id, d)
    }
  }
  // A later version can be listed before its root, or the root may have more
  // dependencies. Finalize the series only once all ID collisions are resolved.
  for (const [def, d] of additions) {
    d.series = series.get(def.series ?? def.id) ?? def.series
    if (d.name !== def.name || d.id !== def.id || d.series !== def.series)
      d.imported = { id: def.id, name: def.name, series: def.series }
  }
  const defaults = pkg.defaults?.map((o) => ({
    base: map.get(o.base) ?? o.base,
    implementation: map.get(o.implementation)!,
  }))
  return { defs, circuit: convert(pkg.circuit), map, defaults }
}
// Expose cut nets and, when constructing a symbol, any unused device terminals.
export function fragment(c: Circuit, ids: string[], l: Lib, construct = false) {
  const cut = structuredClone(subset(c, ids)),
    g = geometry(c, l),
    selected = new Set(cut.parts.map((p) => p.id))
  const used = new Set(cut.wires.flatMap((w) => ends(w).map(key)))
  const ports = new Set<string>()
  function expose(e: End) {
    const k = key(e),
      info = g.pins.get(k)
    if (!info || ports.has(k)) return
    const src = c.parts.find((p) => p.id === e.id)!
    if (partDomain(src, l) === 'analog') {
      if (src.type === 'analogPort') return
      if (construct && !cut.parts.some((o) => o.type === 'logicDrive' || o.type === 'logicSense')) {
        const name = info.name
        const side = info.dir === 'in' ? -1 : 1
        const ref = reference(cut, 'analogPort')
        const j = part(
          'analogPort',
          { x: info.x + side * 145, y: info.y },
          ref,
          cut.parts.some((o) => o.type === 'analogPort' && o.label === name) ? ref : name,
        )
        j.flip = side < 0
        ports.add(k)
        cut.parts.push(j)
        cut.wires.push(wire(e, { id: j.id, pin: 'J' }))
        return
      }
      const j = part('junction', info, reference(cut, 'junction'))
      j.domain = 'analog'
      cut.parts.push(j)
      ports.add(k)
      cut.wires.push(wire(e, { id: j.id, pin: 'J' }))
      return
    }
    if (src.type === 'input' || src.type === 'output') return
    const input = info.dir === 'in',
      type = input ? 'input' : 'output'
    const p = part(type, { x: info.x + (input ? -130 : 130), y: info.y }, reference(cut, type))
    cut.parts.push(p)
    ports.add(k)
    cut.wires.push(wire(e, { id: p.id, pin: input ? 'Y' : 'A' }))
  }
  for (const w of c.wires)
    if (selected.has(w.a.id) !== selected.has(w.b.id)) expose(selected.has(w.a.id) ? w.a : w.b)
  if (construct)
    for (const p of c.parts)
      if (selected.has(p.id) && p.type !== 'junction')
        for (const q of pinsFor(p, l)) {
          const e = { id: p.id, pin: q.id }
          if (!used.has(key(e))) expose(e)
        }
  return cut
}
export function portList(c: Circuit, prev?: Definition): Port[] {
  return c.parts
    .filter(
      (p) =>
        p.domain !== 'analog' &&
        ['input', 'output', 'logicDrive', 'logicSense', 'analogPort'].includes(p.type),
    )
    .flatMap((p) => {
      const dir: Port['dir'] = (
        p.type === 'analogPort' ? p.flip : ['input', 'logicDrive'].includes(p.type)
      )
        ? 'in'
        : 'out'
      const width = widthOf(p)
      return Array.from({ length: width }, (_, i) => {
        const pin =
          p.type === 'analogPort'
            ? 'J'
            : domain(p.type) === 'analog'
              ? 'P'
              : (p.type === 'input' ? 'Y' : 'A') + (i || '')
        const old = prev?.ports.find((q) => q.target.id === p.id && q.target.pin === pin)
        return (
          old ?? {
            name: (p.label || p.ref) + (width > 1 ? '[' + i + ']' : ''),
            id: uid(),
            dir,
            target: { id: p.id, pin },
          }
        )
      })
    })
}
export const compatible = revision

export function exportSelection(pkg: Bundle, native: Set<string>) {
  const convert = (c: Circuit, scope: string) => ({
    ...c,
    parts: c.parts.map((p) => {
      if (!modified(p) || !native.has(scope + '/' + p.id)) return p
      const o = { ...p }
      delete o.impl
      delete o.rules
      delete o.overrides
      delete o.housing
      return o
    }),
  })
  const circuit = convert(pkg.circuit, '')
  const defs = pkg.defs.map((d) => ({ ...d, circuit: convert(d.circuit, d.id) }))
  return circuit.parts.length ? bundle(circuit, library(defs)) : { ...pkg, defs }
}
