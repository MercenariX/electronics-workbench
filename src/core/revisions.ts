import {
  type Project,
  type Part,
  type Lib,
  type Circuit,
  type Definition,
  type Sheet,
  library,
  uid,
  pinsFor,
  isCustom,
} from './model'
import { fitsFamily } from './families'
import { association, dependencies, matches, refs, sameSeries, shape, validBindings } from './variants'
import { validParams } from './devices'

export const activeModel = (p: Part) => p.impl ?? p.type
export function revision(old: Definition, next: Definition) {
  return (
    old.kind === next.kind &&
    sameSeries(old, next) &&
    old.version < next.version &&
    !!old.family === !!next.family &&
    old.family?.kind === next.family?.kind &&
    old.ports.length === next.ports.length &&
    old.ports.every((p) => next.ports.some((q) => q.id === p.id && q.dir === p.dir))
  )
}
export function revisionOf(old: Definition, next: Definition, l: Lib): Definition {
  const series = old.series ?? old.id
  const version =
    1 + Math.max(old.version, ...[...l.values()].filter((d) => sameSeries(d, old)).map((d) => d.version))
  // A revision with changed pins is a separate choice. It cannot claim its predecessor's contract.
  const result = { ...next, series, version, association: undefined } as Definition
  if (old.association && revision(old, result)) {
    const { base, inputs, pins, count } = old.association
    result.association = association(shape(base, inputs, count), result, l, pins)
  }
  return result
}
export function fork(d: Definition, name: string): Definition {
  const id = uid()
  return { ...d, imported: undefined, name: name.trim(), version: 1, id, series: id }
}
export function pinCompatible(a: Part, b: Part, l: Lib) {
  const pins = pinsFor(a, l),
    next = pinsFor(b, l)
  return (
    pins.length === next.length &&
    pins.every((q) =>
      next.some(
        (r) => q.id === r.id && q.dir === r.dir && (q.domain ?? 'digital') === (r.domain ?? 'digital'),
      ),
    )
  )
}
export type Change = {
  next?: Part
  loss: string[]
  problem?: 'incompatiblePins' | 'badRange' | 'cyclicModel'
}
const blocked: Change = { problem: 'incompatiblePins', loss: [] }
// A preview never mutates a part. The caller must confirm any reported losses.
export function replacement(p: Part, target: string, l: Lib, upgrade = false): Change {
  const previous = l.get(activeModel(p)),
    d = l.get(target)
  if (!d && target !== p.type) return blocked
  if (target === activeModel(p) && !p.rules) return { next: p, loss: [] }
  const direct = upgrade && !p.impl
  if (upgrade && (!previous || !d || !revision(previous, d))) return blocked
  if (d && !(direct || target === p.type) && !matches(p, d, l)) return blocked
  const next: Part = {
    ...p,
    type: direct ? target : p.type,
    impl: !direct && target !== p.type ? target : undefined,
    rules: undefined,
    overrides: undefined,
    housing: d?.housing,
  }
  if (
    (next.count != null && (!l.has(next.type) || !fitsFamily(l.get(next.type)!, next.count))) ||
    !pinCompatible(p, next, l)
  )
    return blocked
  const loss: string[] = p.rules ? ['#'] : [],
    overrides: Record<string, number> = {}
  if (
    p.housing &&
    (!previous?.housing ||
      Object.keys(p.housing).some(
        (k) =>
          p.housing![k as keyof typeof p.housing] !== previous.housing![k as keyof typeof p.housing],
      ))
  ) {
    if (d?.housing) next.housing = p.housing
    else loss.push('@')
  }
  // Cross-topology transfers require an unambiguous semantic name, device kind and field.
  const used = new Set<string>()
  for (const [k, v] of Object.entries(p.overrides ?? {})) {
    const old = previous?.bindings?.find((q) => q.target + '_' + q.field === k)
    const device = previous?.circuit.parts.find((q) => q.id === old?.target)
    const possible =
      d && !d.useTable
        ? (d.bindings ?? []).filter(
            (q) =>
              q.field === old?.field &&
              d.circuit.parts.find((x) => x.id === q.target)?.type === device?.type,
          )
        : []
    const named = possible.filter((q) => q.name === old?.name)
    const dest =
      (previous && d && sameSeries(previous, d)
        ? possible.find((q) => q.target === old?.target)
        : undefined) ?? (named.length === 1 ? named[0] : undefined)
    const to = dest && dest.target + '_' + dest.field
    if (
      !to ||
      used.has(to) ||
      !d ||
      v < dest!.min ||
      v > dest!.max ||
      (dest!.allowed && !dest!.allowed.includes(v))
    )
      loss.push(old?.name ?? k)
    else {
      overrides[to] = v
      used.add(to)
    }
  }
  if (used.size) next.overrides = overrides
  if (!validParams(next) || (d && !validBindings(d, next))) return { problem: 'badRange', loss: [] }
  return { next, loss }
}
export function canRemove(doc: Project, id: string) {
  return (
    !doc.sheets.some((s) => s.source === id || refs(s.circuit).includes(id)) &&
    !doc.defs.some((d) => dependencies(d).includes(id)) &&
    !doc.defaults?.some((o) => o.base === id || o.implementation === id)
  )
}
export function preferred(p: Part, doc: Project, l: Lib) {
  const id = doc.defaults?.find((a) => a.base === p.type)?.implementation
  if (!id) return p
  const spec = l.get(id)?.association
  // New multi-input gates and family instances inherit the registered interface.
  // Preserve an explicit size on an already configured part.
  const base =
    spec?.inputs && p.params?.inputs == null
      ? { ...p, params: { ...p.params, inputs: spec.inputs } }
      : spec?.count && p.count == null && l.get(p.type)?.family?.size !== spec.count
        ? { ...p, count: spec.count }
        : p
  const next = replacement(base, id, l)
  return next.next && !next.loss.length ? next.next : p
}
export function setDefault(doc: Project, base: string, implementation?: string) {
  const defaults = doc.defaults?.filter((a) => a.base !== base) ?? []
  if (implementation && implementation !== base) {
    const l = library(doc.defs)
    const spec = l.get(implementation)?.association
    const result = replacement(shape(base, spec?.inputs, spec?.count), implementation, l)
    if (!result.next || result.loss.length) throw Error('incompatiblePins')
    defaults.push({ base, implementation })
  }
  return { ...doc, defaults: defaults.length ? defaults : undefined }
}

export type Target = { sheet: string; ids: string[] }
export type Plan = { doc: Project; changed: number; skipped: string[]; loss: string[]; created: number }
export function planChange(
  doc: Project,
  targets: Target[],
  change: (p: Part, l: Lib, s: Sheet) => Change,
) {
  const l = library(doc.defs),
    scope = new Map(targets.map((a) => [a.sheet, new Set(a.ids)]))
  let changed = 0
  const skipped: string[] = [],
    loss: string[] = []
  const sheets = doc.sheets.map((s) => {
    const ids = scope.get(s.id)
    if (!ids) return s
    let dirty = false
    const parts = s.circuit.parts.map((p) => {
      if (!ids.has(p.id)) return p
      const out = change(p, l, s)
      const ref = s.name + ' / ' + p.ref
      if (!out.next) {
        skipped.push(ref)
        return p
      }
      if (out.loss.length) loss.push(ref + ' (' + out.loss.join(', ') + ')')
      if (out.next !== p) {
        dirty = true
        changed++
      }
      return out.next
    })
    return dirty ? { ...s, circuit: { ...s.circuit, parts } } : s
  })
  return { doc: changed ? { ...doc, sheets } : doc, changed, skipped, loss, created: 0 }
}
export type Migration = 'keep' | 'selected' | 'all'
// All active occurrences are migrated bottom-up. Parent versions are copied
// once, only when their active child reference actually changes. Historical
// definitions and the new version's own intentional references stay immutable.
export function migrate(
  doc: Project,
  old: Definition,
  next: Definition,
  scope: Migration,
  selected: Target[] = [],
): Plan {
  const l = library(doc.defs)
  if (!l.has(next.id) || !l.has(old.id)) throw Error('invalid')
  const update = (p: Part) =>
    activeModel(p) === old.id ? replacement(p, next.id, l, true) : { next: p, loss: [] }
  if (scope !== 'all') return planChange(doc, scope === 'keep' ? [] : selected, update)
  let changed = 0
  const skipped: string[] = [],
    loss: string[] = [],
    added: Definition[] = []
  const seen = new Map<string, string>([
    [old.id, next.id],
    [next.id, next.id],
  ])
  const roots = new Set(doc.sheets.flatMap((s) => s.circuit.parts.map(activeModel)).filter(isCustom))
  for (const id of roots) {
    if (seen.has(id)) continue
    const d = l.get(id)
    if (!d) throw Error('invalid')
    for (const p of d.circuit.parts) if (isCustom(activeModel(p))) roots.add(activeModel(p))
  }
  function transform(c: Circuit, name: string) {
    let dirty = false
    const parts = c.parts.map((p) => {
      const target = seen.get(activeModel(p))
      if (!target || target === activeModel(p)) return p
      const out = replacement(p, target, l, true)
      if (!out.next) {
        skipped.push(name + ' / ' + p.ref)
        return p
      }
      if (out.loss.length) loss.push(name + ' / ' + p.ref + ' (' + out.loss.join(', ') + ')')
      dirty = true
      changed++
      return out.next
    })
    return dirty ? { ...c, parts } : c
  }
  const pending = new Set([...roots].filter((id) => !seen.has(id)))
  while (pending.size) {
    const before = pending.size
    for (const id of pending) {
      const d = l.get(id)!
      if (d.circuit.parts.some((p) => pending.has(activeModel(p)))) continue
      const circuit = transform(d.circuit, d.name)
      if (circuit !== d.circuit) {
        const copy = revisionOf(d, { ...d, id: uid(), circuit }, l)
        l.set(copy.id, copy)
        added.push(copy)
        seen.set(id, copy.id)
      } else seen.set(id, id)
      pending.delete(id)
    }
    if (pending.size === before) throw Error('cyclicModel')
  }
  const sheets = doc.sheets.map((s) => {
    const circuit = transform(s.circuit, s.name)
    return circuit === s.circuit ? s : { ...s, circuit }
  })
  return {
    doc: { ...doc, defs: [...doc.defs, ...added], sheets },
    changed,
    skipped,
    loss,
    created: added.length,
  }
}
