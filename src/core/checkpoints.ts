import { type Checkpoint, type Project, type Snapshot, type Circuit, uid } from './model'
import { activeModel } from './revisions'

export function capture(doc: Project, name: string): Checkpoint {
  if (!name.trim() || name.trim().length > 128) throw Error('invalid')
  const { checkpoints: _, ...state } = doc
  return { id: uid(), name: name.trim(), created: Date.now(), state }
}
export function mark(doc: Project, name: string): Project {
  if ((doc.checkpoints?.length ?? 0) >= 24) throw Error('checkpointLimit')
  return { ...doc, checkpoints: [...(doc.checkpoints ?? []), capture(doc, name)] }
}
export function recover(doc: Project, id: string, safetyName: string): Project {
  const saved = doc.checkpoints?.find((o) => o.id === id)
  if (!saved) throw Error('invalid')
  const { checkpoints } = mark(doc, safetyName)
  return { ...saved.state, checkpoints }
}
export function forget(doc: Project, id: string) {
  return { ...doc, checkpoints: doc.checkpoints?.filter((o) => o.id !== id) }
}
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
export function compare(from: Snapshot, to: Snapshot) {
  let added = 0,
    removed = 0,
    moved = 0,
    parameters = 0,
    models = 0,
    wires = 0,
    definitions = 0,
    properties = 0
  const details: string[] = []
  function diff(a: Circuit, b: Circuit, name: string) {
    if (a === b) return
    const parts = new Map(a.parts.map((q) => [q.id, q])),
      lines = new Map(a.wires.map((q) => [q.id, q]))
    for (const p of b.parts) {
      const q = parts.get(p.id)
      if (!q) {
        added++
        continue
      }
      parts.delete(p.id)
      if (p === q) continue
      if (
        p.x !== q.x ||
        p.y !== q.y ||
        p.turn !== q.turn ||
        p.flip !== q.flip ||
        !equal(p.graphic, q.graphic) ||
        p.leadSpan !== q.leadSpan ||
        !equal(p.pinLeads, q.pinLeads)
      )
        moved++
      if (p.type !== q.type || p.impl !== q.impl || !equal(p.rules, q.rules) || p.count !== q.count) {
        models++
        if (details.length < 20)
          details.push(name + ' / ' + p.ref + ' · ' + activeModel(q) + ' → ' + activeModel(p))
      }
      if (
        !equal(p.params, q.params) ||
        !equal(p.overrides, q.overrides) ||
        p.level !== q.level ||
        p.period !== q.period ||
        !equal(p.housing, q.housing) ||
        !equal(p.heat, q.heat) ||
        !equal(p.physical, q.physical) ||
        !equal(p.links, q.links)
      ) {
        parameters++
        const before = { ...q.params, ...q.overrides, level: q.level, period: q.period } as Record<
          string,
          number
        >
        const after = { ...p.params, ...p.overrides, level: p.level, period: p.period } as Record<
          string,
          number
        >
        for (const k of new Set([...Object.keys(before), ...Object.keys(after)]))
          if (before[k] !== after[k] && details.length < 20)
            details.push(
              name + ' / ' + p.ref + ' · ' + k + ' ' + (before[k] ?? '—') + ' → ' + (after[k] ?? '—'),
            )
      }
      if (!equal(p, q)) properties++
    }
    removed += parts.size
    for (const w of b.wires) {
      if (!equal(lines.get(w.id), w)) wires++
      lines.delete(w.id)
    }
    wires += lines.size
  }
  const sheets = new Map(from.sheets.map((s) => [s.id, s]))
  const empty = { parts: [], wires: [] }
  let boards = 0
  for (const { circuit, view: _, layoutView: __, ...s } of to.sheets) {
    const prior = sheets.get(s.id)
    if (!prior) boards++
    else {
      const { circuit: _, view: __, layoutView: ___, ...metadata } = prior
      if (!equal(metadata, s)) boards++
    }
    diff(prior?.circuit ?? empty, circuit, s.name)
    sheets.delete(s.id)
  }
  for (const s of sheets.values()) {
    diff(s.circuit, empty, s.name)
    boards++
  }
  const defs = new Map(from.defs.map((d) => [d.id, d]))
  for (const d of to.defs) {
    if (!equal(defs.get(d.id), d)) definitions++
    defs.delete(d.id)
  }
  definitions += defs.size
  return { added, removed, moved, properties, parameters, models, wires, definitions, boards, details }
}
