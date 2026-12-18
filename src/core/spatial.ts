import { remapExperiment } from './experiments'
import { importStyles } from './appearance'
import { type Point, type Size, type Box, midpoint, bounds, add, sub, fit } from './geometry'
import {
  type Lib,
  type Sheet,
  type Project,
  type Circuit,
  type Definition,
  geometry,
  extent,
  library,
  sheet,
  uid,
} from './model'
import { familyView } from './families'
import { type Bundle, closure, merge, validate } from './packages'
import { paste, move, elements } from './edit'

export const host = (s: Sheet) => s.placement?.parent ?? s.id
export const origin = (s: Sheet): Point =>
  s.placement ? { x: s.placement.x, y: s.placement.y } : { x: 0, y: 0 }
export const world = (s: Sheet) => ({ ...add(origin(s), s.view), z: s.view.z })
export const onCanvas = (doc: Project, s: Sheet) => doc.sheets.filter((h) => host(h) === host(s))
const footprints = new WeakMap<Circuit, { lib: Lib; box: Box }>()
export function footprint(c: Circuit, l: Lib) {
  const cached = footprints.get(c)
  if (cached?.lib === l) return cached.box
  const { x, y, w, h } = extent(geometry(c, l))
  const box = { x: x - 76, y: y - 98, w: w + 152, h: h + 174 }
  footprints.set(c, { lib: l, box })
  return box
}
export function frameBox(s: Sheet, l: Lib, active: Sheet) {
  const box = footprint(s.circuit, l),
    relative = sub(origin(s), origin(active))
  return { ...box, ...add(box, relative) }
}
export function canvasBox(doc: Project, s: Sheet, l: Lib) {
  return bounds(
    onCanvas(doc, s).flatMap((o) => {
      const b = frameBox(o, l, s)
      return [b, { x: b.x + b.w, y: b.y + b.h }]
    }),
  )
}
export function beside(doc: Project, current: Sheet, other: Sheet, l: Lib): Sheet {
  const root = doc.sheets.find((s) => s.id === host(current))!
  const box = canvasBox(doc, root, l),
    local = footprint(other.circuit, l)
  return {
    ...other,
    placement: {
      parent: root.id,
      x: Math.round(box.x + box.w + 160 - local.x),
      y: Math.round(midpoint(box).y - midpoint(local).y),
    },
  }
}
export function draft(d: Definition, l: Lib, size: Size) {
  return {
    ...sheet(
      (d.name + ' v' + d.version + (d.family ? ' × ' + d.family.size : '')).slice(0, 128),
      d.circuit,
      fit(footprint(d.circuit, l), size, 30, 1.2),
    ),
    source: d.id,
    experiments: d.experiments,
    generatedSize: d.family?.size,
    mode:
      d.kind === 'analog' || d.circuit.parts.some((o) => o.type === 'logicSense')
        ? ('analog' as const)
        : ('digital' as const),
  }
}
// Locations have stable sheet IDs. A focused region's camera is in local units,
// which keeps saved wire bends unchanged when a region moves.
export function relocate(doc: Project, id: string, point?: Point): Project {
  const s = doc.sheets.find((q) => q.id === id)
  if (!s?.placement) throw Error('invalid')
  const placement = point ? { ...s.placement, ...point } : undefined
  if (placement && [placement.x, placement.y].some((n) => !Number.isFinite(n) || Math.abs(n) > 1e12))
    throw Error('invalid')
  return { ...doc, sheets: doc.sheets.map((q) => (q === s ? { ...s, placement } : q)) }
}
export function withoutSheet(doc: Project, id: string): Project {
  const s = doc.sheets.find((o) => o.id === id)
  if (!s || doc.sheets.length === 1) return doc
  // If a host goes away, its remaining boards become standalone tabs.
  const sheets = doc.sheets
    .filter((o) => o !== s)
    .map((o) => (o.placement?.parent === id ? { ...o, placement: undefined } : o))
  return {
    ...doc,
    sheets,
    active: id === doc.active ? (s.placement?.parent ?? sheets[0].id) : doc.active,
  }
}
export function portable(
  doc: Project,
  tab: Sheet,
  circuit: Circuit,
  all = false,
  whole = false,
): Bundle {
  const l = library(doc.defs)
  const { circuit: _, placement, ...header } = tab
  const extra = whole && header.source ? [header.source] : []
  // Old files can use an implementation without registration metadata.
  // Include choices actually used with the relevant types, never a blanket
  // search for every model with the same number of pins.
  const choices = [...(doc.defaults ?? [])]
  if (all) {
    const seen = new Set(choices.map((q) => q.base + '/' + q.implementation))
    for (const s of doc.sheets)
      for (const p of s.circuit.parts) {
        if (!p.impl || l.get(p.impl)?.association) continue
        const key = p.type + '/' + p.impl
        if (!seen.has(key)) {
          choices.push({ base: p.type, implementation: p.impl })
          seen.add(key)
        }
      }
  }
  const defs = closure(circuit, l, all, extra, choices)
  const keep = new Set(defs.map((o) => o.id))
  const locations = onCanvas(doc, tab).flatMap((s) =>
    s.id !== tab.id && s.placement && s.source && keep.has(s.source)
      ? [
          {
            id: s.id,
            name: s.name,
            source: s.source,
            generatedSize: s.generatedSize,
            position: sub(origin(s), origin(tab)),
          },
        ]
      : [],
  )
  const types = new Set(
    [circuit, ...defs.map((d) => d.circuit)].flatMap((c) => c.parts.map((p) => p.type)),
  )
  const defaults = doc.defaults?.filter((o) => keep.has(o.implementation) && types.has(o.base))
  return {
    format: 'ewbs',
    symbols: doc.symbols,
    version: 1,
    circuit,
    defs,
    defaults: defaults?.length ? defaults : undefined,
    header: whole ? { ...header, offset: placement && origin(tab) } : undefined,
    locations: locations.length ? locations : undefined,
  }
}
export function insertPackage(doc: Project, pkg: Bundle, delta: Point, size: Size) {
  const tab = doc.sheets.find((s) => s.id === doc.active)!
  const { circuit: imported, defs, map, defaults } = merge(doc.defs, pkg),
    l = library(defs)
  const pristine = doc.defs.length === 0 && doc.sheets.every((s) => !s.circuit.parts.length)
  const circuit = pristine ? imported : importStyles(imported, pkg.symbols, doc.symbols)
  const positions: Sheet[] = []
  const used = new Set(doc.sheets.map((s) => s.id))
  const reserve = (id: string) => {
    const key = used.has(id) ? uid() : id
    used.add(key)
    return key
  }
  const src = (id?: string) => (id ? map.get(id) : undefined)
  const preferences = [...(doc.defaults ?? [])]
  for (const choice of defaults ?? [])
    if (!preferences.some((a) => a.base === choice.base)) preferences.push(choice)
  const base: Project = { ...doc, defs, defaults: preferences.length ? preferences : undefined }
  if (pristine && pkg.symbols) base.symbols = pkg.symbols
  if (!circuit.parts.length) return { doc: base, ids: [] }
  const h = pkg.header
  let ids: string[] = [],
    anchor = add(origin(tab), delta)
  if (h?.offset) {
    const { offset: _, ...rest } = h
    const s = {
      ...rest,
      id: reserve(h.id),
      circuit,
      source: src(h.source),
      view: fit(footprint(circuit, l), size, 30, 1.2),
      placement: { parent: host(tab), ...anchor },
    }
    positions.push(s)
    base.active = s.id
  } else {
    // An emptied test fixture or a model draft still owns its settings and IDs.
    const fresh =
      !tab.circuit.parts.length &&
      !tab.circuit.wires.length &&
      !tab.experiments?.length &&
      !tab.source &&
      h
    const keys = fresh ? elements(circuit).map((p) => p.id) : []
    const result = fresh
      ? { circuit: move(circuit, keys, delta), ids: keys, map: new Map(keys.map((k) => [k, k])) }
      : paste(tab.circuit, circuit, delta)
    ids = result.ids
    const next = { ...tab, circuit: result.circuit }
    if (fresh && h) {
      const { id: _, name: __, view: ___, offset: ____, ...settings } = h
      Object.assign(next, settings, {
        source: src(h.source),
        returnPlane: result.map.get(h.returnPlane ?? ''),
        dielectric: result.map.get(h.dielectric ?? ''),
      })
    } else if (h?.experiments?.length) {
      next.experiments = [
        ...(tab.experiments ?? []),
        ...h.experiments.map((e) => remapExperiment(e, result.map)),
      ]
      if (next.experiments.length > 48) throw Error('complex')
    }
    base.sheets = doc.sheets.map((s) => (s === tab ? next : s))
  }
  for (const item of pkg.locations ?? []) {
    const source = src(item.source)!
    if (
      [...base.sheets, ...positions].some(
        (s) => host(s) === host(tab) && s.source === source && s.generatedSize === item.generatedSize,
      )
    )
      continue
    const d = familyView(l.get(source), { count: item.generatedSize })!
    positions.push({
      ...draft(d, l, size),
      id: reserve(item.id),
      name: item.name,
      placement: { parent: host(tab), ...add(anchor, item.position) },
    })
  }
  base.sheets = [...base.sheets, ...positions]
  if (base.sheets.length > 512 || defs.length > 2048) throw Error('complex')
  validate(base)
  return { doc: base, ids }
}
