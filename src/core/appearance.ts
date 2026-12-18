import { gates, caps } from './devices'
import { type Part, type Project, type Circuit, type Lib } from './model'
export type Standard = NonNullable<Project['symbols']>
export const applies = (p: Part) =>
  [...gates, 'resistor', 'rheostat', 'ntc', 'ldr', 'pot', 'ground', ...caps].includes(p.type)
export const styleOf = (p: Part, project: Standard = 'classic'): Standard =>
  p.appearance && p.appearance !== 'plain' ? p.appearance : project
export function importStyles(c: Circuit, from: Standard = 'classic', to: Standard = 'classic'): Circuit {
  if (from === to) return c
  return {
    ...c,
    parts: c.parts.map((p) => (applies(p) && !p.appearance ? { ...p, appearance: from } : p)),
  }
}
// The renderer can change shape without changing any electrical or physical input.
// Ignore visual-only keys by exclusion so future solver parameters invalidate the cache.
const visual = new Set([
  'ref',
  'color',
  'appearance',
  'graphic',
  'label',
  'group',
  'turn',
  'flip',
  'w',
  'h',
  'x',
  'y',
])
function samePart(a: Part, b: Part) {
  if (a === b) return true
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (!visual.has(k) && a[k as keyof Part] !== b[k as keyof Part]) return false
  return true
}
export function sameCircuit(c: Circuit, d: Circuit) {
  if (c === d) return true
  return (
    c.parts.length === d.parts.length &&
    c.wires.length === d.wires.length &&
    c.parts.every((p, i) => samePart(p, d.parts[i])) &&
    c.wires.every((w, i) => {
      const b = d.wires[i]
      return w === b || (b.id === w.id && w.a === b.a && w.b === b.b && w.trace === b.trace)
    })
  )
}
export function sameActiveLibrary(c: Circuit, a: Lib, b: Lib) {
  if (a === b) return true
  const pending = new Set<string>()
  function scan(c: Circuit) {
    for (const p of c.parts) {
      pending.add(p.type)
      if (p.impl) pending.add(p.impl)
    }
  }
  scan(c)
  for (const id of pending) {
    const d = a.get(id)
    if (d !== b.get(id)) return false
    if (d) scan(d.circuit)
  }
  return true
}
