import {
  type Circuit,
  type Sheet,
  type Part,
  type Lib,
  type Project,
  getGroup,
  pinsFor,
  key,
  isCustom,
  isNote,
} from './model'
import { type Result } from '../simulation/digital'
import type { Sample } from '../simulation/timeline'
import { activeModel, planChange, type Target } from './revisions'
import { parameters, assignParameter, type Parameter } from './parameters'
import { host } from './spatial'
export const comparisons = ['=', '≠', '>', '≥', '<', '≤'] as const
export type Condition = (typeof comparisons)[number]
export type ResultKind = 'logic' | 'voltage' | 'current' | 'power'
export type Filters = {
  scope: 'active' | 'workspace' | 'project' | 'selection'
  query?: string
  type?: string
  category?: string
  model?: string
  version?: number
  group?: string
  net?: string
  parameter?: string
  sample?: ResultKind
  op?: Condition
  value?: number
  state?: string
}
export type Reading = { logic: Result; sample?: Sample; root?: (id: string) => string }
export type Hit = { sheet: Sheet; parts: Part[] }
export const category = (p: Part) => (isCustom(p.type) ? 'custom' : (getGroup(p.type) ?? 'objects'))
export function testValue(actual: number | undefined, op: Condition = '=', target?: number) {
  if (actual == null || !Number.isFinite(actual)) return false
  if (target == null) return true
  if (!Number.isFinite(target)) return false
  const close = Math.abs(actual - target) <= Math.max(1e-24, Math.abs(target) * 1e-10)
  switch (op) {
    case '=':
      return close
    case '≠':
      return !close
    case '>':
      return actual > target && !close
    case '<':
      return actual < target && !close
    case '≥':
      return close || actual > target
    case '≤':
      return close || actual < target
  }
}
// Follow terminal equality and explicit wires only. A component body is not a net edge.
export function netMembers(c: Circuit, l: Lib, from: string, root?: (id: string) => string) {
  const edges = new Map<string, string[]>()
  const connect = (a: string, b: string) => {
    if (!edges.has(a)) edges.set(a, [])
    if (!edges.has(b)) edges.set(b, [])
    edges.get(a)!.push(b)
    edges.get(b)!.push(a)
  }
  for (const w of c.wires) connect(key(w.a), key(w.b))
  for (const p of c.parts) {
    if (p.type === 'ground') connect(p.id + '.G', '@ground')
    if (root)
      for (const q of pinsFor(p, l)) {
        const pin = p.id + '.' + q.id,
          n = root(pin)
        if (n !== pin) connect(pin, n)
      }
  }
  const reached = new Set([from])
  for (const n of reached) for (const k of edges.get(n) ?? []) reached.add(k)
  return new Set([...reached].filter((k) => k.includes('.')).map((k) => k.split('.')[0]))
}
export function filterParts(
  doc: Project,
  l: Lib,
  ids: string[],
  f: Filters,
  reading?: Reading,
  display?: (p: Part) => string,
): Hit[] {
  const active = doc.sheets.find((s) => s.id === doc.active)!
  const term = f.query?.trim().toLowerCase(),
    group = f.group?.trim().toLowerCase()
  const selected = new Set(ids)
  const network = f.net ? netMembers(active.circuit, l, f.net, reading?.root) : undefined
  return doc.sheets.flatMap((s) => {
    if (
      s !== active &&
      (network ||
        f.sample ||
        f.scope === 'active' ||
        f.scope === 'selection' ||
        (f.scope === 'workspace' && host(s) !== host(active)))
    )
      return []
    const parts = s.circuit.parts.filter((p) => {
      if (isNote(p) || p.type === 'junction') return false
      if (f.scope === 'selection' && !selected.has(p.id)) return false
      if (network && !network.has(p.id)) return false
      if ((f.type && p.type !== f.type) || (f.category && category(p) !== f.category)) return false
      const model = activeModel(p),
        d = l.get(model)
      if (f.model === '@' ? d || p.rules : f.model === '#' ? !p.rules : f.model && model !== f.model)
        return false
      if (f.version != null && d?.version !== f.version) return false
      if (group && (group === '*' ? !p.group : !p.group?.toLowerCase().includes(group))) return false
      if (
        term &&
        ![p.ref, p.label, p.type, p.id, p.group, model, d?.name, l.get(p.type)?.name, display?.(p)].some(
          (x) => x?.toLowerCase().includes(term),
        )
      )
        return false
      if (f.parameter) {
        const param = parameters(p, l).find((q) => q.key === f.parameter)
        if (!param || !testValue(param.value, f.op, f.value)) return false
      }
      if (f.sample) {
        if (!reading) return false
        const { logic, sample } = reading
        const r = sample?.elec?.readings.get(p.id)
        if (f.sample === 'current') return testValue(r?.i, f.op, f.value)
        if (f.sample === 'power') return testValue(r?.watts ?? r?.p, f.op, f.value)
        if (f.sample === 'voltage' && r) return testValue(r.v, f.op, f.value)
        const pins = pinsFor(p, l)
        return pins.some((q) => {
          if (q.dir !== 'out' && !['output', 'analyzer', 'sevenSegment'].includes(p.type)) return false
          const addr = p.id + '.' + q.id
          return f.sample === 'logic'
            ? logic.values.get(addr) === f.state
            : testValue(logic.volts?.get(addr), f.op, f.value)
        })
      }
      return true
    })
    return parts.length ? [{ sheet: s, parts }] : []
  })
}
export const targets = (hits: Hit[]): Target[] =>
  hits.map((h) => ({ sheet: h.sheet.id, ids: h.parts.map((p) => p.id) }))
export function commonFields(parts: Part[], l: Lib) {
  const fields = new Map<string, Parameter>()
  const seen = new Set<string>()
  for (const p of parts) {
    const k = JSON.stringify([
      p.type,
      p.impl,
      p.rules != null,
      p.params,
      p.overrides,
    ])
    if (seen.has(k)) continue
    seen.add(k)
    for (const o of parameters(p, l)) if (!fields.has(o.key)) fields.set(o.key, o)
  }
  return [...fields.values()]
}
export function bulkParameter(doc: Project, targets: Target[], field: Parameter, value: number) {
  return planChange(doc, targets, (p, l) => {
    try {
      const here = parameters(p, l).find(
        (q) => q.key === field.key && q.unit === field.unit && q.name === field.name,
      )
      if (!here) return { loss: [], problem: 'badRange' }
      return { next: assignParameter(p, l, here.key, value), loss: [] }
    } catch {
      return { loss: [], problem: 'badRange' }
    }
  })
}
