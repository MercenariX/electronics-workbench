import { isLogicChip } from './logicChips'
import { familyView, fitsFamily } from './families'
import { ruleError } from './truth'
import {
  type Definition,
  type Part,
  type Circuit,
  type Lib,
  pinsFor,
  isCustom,
  part,
  partDomain,
} from './model'
import { multi, gates, params, specs, validParams } from './devices'
export type Rules = NonNullable<Part['rules']>
export type Bindings = NonNullable<Definition['bindings']>
export const refs = (c: Circuit) =>
  c.parts.flatMap((p) => [...(isCustom(p.type) ? [p.type] : []), ...(p.impl ? [p.impl] : [])])
export function dependencies(d: Definition) {
  const base = d.association?.base
  return base && isCustom(base) ? [base, ...refs(d.circuit)] : refs(d.circuit)
}
export const modified = (p: Part) => !!(p.impl || p.rules)
export const sameSeries = (a: Definition, b: Definition) =>
  a.series || b.series ? (a.series ?? a.id) === (b.series ?? b.id) : a.name === b.name
export function supportsModels(p: Part, l: Lib) {
  if (isCustom(p.type)) return l.has(p.type)
  if (isLogicChip(p.type)) return !['segLED', 'digit10', 'instruction', 'ledArray'].includes(p.type)
  return partDomain(p, l) === 'analog'
    ? !['analogPort', 'ground', 'junction', 'logicDrive', 'logicSense', 'input', 'output'].includes(
        p.type,
      )
    : [
        ...gates,
        'mux',
        'adder',
        'demux',
        'decode2',
        'compare',
        'encode4',
        'dff',
        'latch',
        'tff',
        'count4',
        'reg4',
      ].includes(p.type)
}
// Preserve the broader pin compatibility contract for previously saved models.
// The editor offers new implementations only on functional blocks.
export function offersModels(p: Part, l: Lib) {
  if (!supportsModels(p, l)) return false
  return (
    isCustom(p.type) ||
    partDomain(p, l) === 'digital' ||
    ['opamp', 'comparator', 'regulator', 'relay', 'aswitch', 'currentLimit'].includes(p.type)
  )
}
// Map implementation port IDs to external pin IDs. Old native gate packages used
// order within each direction, and analog packages used terminal names.
export function pinMap(p: Part, d: Definition, l: Lib, explicit?: Record<string, string>) {
  if (p.type === d.id || !supportsModels(p, l) || (d.kind ?? 'digital') !== partDomain(p, l)) return
  const base = l.get(p.type)
  if (d.family) {
    // A generated revision is interchangeable only within the same family.
    if (!base?.family || d.family.kind !== base.family.kind || !sameSeries(base, d) || d.association)
      return
    if (p.count != null && !fitsFamily(d, p.count)) return
    d = familyView(d, p)!
  }
  if (d.association?.count != null && (p.count ?? base?.family?.size) !== d.association.count) return
  if (d.association && d.association.base !== p.type && !explicit) return
  const pins = pinsFor(p, l)
  if (!pins.length || pins.length !== d.ports.length) return
  const ids = explicit ?? d.association?.pins
  if (ids && Object.keys(ids).length !== pins.length) return
  const assigned = new Set<string>()
  const result: Record<string, string> = {}
  for (const port of d.ports) {
    const options = pins.filter(
      (q) => !assigned.has(q.id) && (d.kind === 'analog' || q.dir === port.dir),
    )
    const pin = ids
      ? options.find((q) => q.id === ids[port.id])
      : isCustom(p.type)
        ? (options.find((q) => q.id === port.id) ?? options.find((q) => q.name === port.name))
        : d.kind === 'analog'
          ? options.find((q) => q.id === port.name)
          : options[0]
    if (!pin) return
    assigned.add(pin.id)
    result[port.id] = pin.id
  }
  return result
}
export function matches(p: Part, d: Definition, l: Lib) {
  return !!pinMap(p, d, l)
}
export function shape(base: string, inputs?: number, count?: number) {
  const p = part(base, { x: 0, y: 0 }, '')
  if (count != null) p.count = count
  if (inputs !== undefined && multi.includes(base)) p.params = { inputs }
  return p
}
export function association(p: Part, d: Definition, l: Lib, explicit?: Record<string, string>) {
  const pins = pinMap(p, d, l, explicit)
  if (!pins) throw Error('incompatiblePins')
  const family = l.get(p.type)?.family
  return {
    base: p.type,
    pins,
    inputs: multi.includes(p.type) ? params(p, 'inputs') : undefined,
    count: family ? (p.count ?? family.size) : undefined,
  }
}
// Use the map for structural models, truth tables and static DC bridges alike.
export function externalPins(p: Part, d: Definition, l: Lib) {
  if (!p.impl) return d.ports
  const map = pinMap(p, d, l)
  if (!map) throw Error('incompatiblePins')
  return d.ports.map((q) => ({ ...q, id: map[q.id] }))
}
export function complete(r: Rules, n: number, m: number) {
  return !ruleError(r, n, m)
}
export function mapped(d: Definition, p: Part): Circuit {
  if (!d.bindings?.length) return d.circuit
  const parts = d.circuit.parts.map((o) => {
    const fields = d.bindings!.filter((b) => b.target === o.id)
    if (!fields.length) return o
    const settings = { ...o.params }
    for (const b of fields) settings[b.field] = p.overrides?.[b.target + '_' + b.field] ?? b.value
    return { ...o, params: settings }
  })
  return { ...d.circuit, parts }
}
export function bindable(p: Part) {
  return Object.keys(specs(p.type)).filter(
    (k) =>
      ![
        'ctrlCap',
        'reverseCap',
        'bits',
        'inputs',
        'wave',
        'value',
        'initialValue',
        'vHigh',
        'vLow',
        'vil',
        'vih',
        'rise',
        'fall',
        'freq',
        'duty',
      ].includes(k) && Number.isFinite(params(p, k)),
  )
}
export function validBindings(d: Definition, p?: Part) {
  const seen = new Set<string>()
  for (const [index, b] of (d.bindings ?? []).entries()) {
    const o = d.circuit.parts.find((o) => o.id === b.target)
    if (!o || !bindable(o).includes(b.field)) return false
    const s = specs(o.type)[b.field],
      key = b.target + '_' + b.field
    if (seen.has(key) || b.min < s.min || b.max > s.max || !b.name.trim()) return false
    if (b.visible) {
      const controller = d.bindings?.[b.visible.index]
      if (
        !controller ||
        b.visible.index >= index ||
        b.visible.equals < controller.min ||
        b.visible.equals > controller.max ||
        (controller.allowed && !controller.allowed.includes(b.visible.equals))
      )
        return false
    }
    if (
      b.allowed &&
      (!b.allowed.length ||
        new Set(b.allowed).size !== b.allowed.length ||
        b.allowed.some(
          (v) => v < b.min || v > b.max || (s.integer && !Number.isInteger(v)) || !Number.isFinite(v),
        ))
    )
      return false
    seen.add(key)
    for (const v of [b.value, p?.overrides?.[key] ?? b.value])
      if (
        v < b.min ||
        v > b.max ||
        (b.allowed && !b.allowed.includes(v)) ||
        !Number.isFinite(v) ||
        (s.integer && !Number.isInteger(v))
      )
        return false
  }
  if (d.bindings?.length && !mapped(d, p ?? ({} as Part)).parts.every(validParams)) return false
  return Object.keys(p?.overrides ?? {}).every((k) => seen.has(k))
}
