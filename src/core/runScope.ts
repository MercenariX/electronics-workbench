import { rotate, sub } from './geometry'
import { connected } from './edit'
import { isNote, partDomain, type Circuit, type Lib, type Part, type Sheet } from './model'

export type RunTarget = {
  members?: Set<string>
  prompt?: 'chooseRunTarget' | 'wrongRunTarget'
  expanded?: boolean
  region?: string
  issue?: 'regionEmpty' | 'regionBoundary'
  switchTo?: 'analog' | 'digital'
}

// A region contains device centers, including those of nested instances.
// Never silently cut a live net at the edge or expand it onto another circuit.
function regionTarget(c: Circuit, l: Lib, mode: 'analog' | 'digital', region: Part): RunTarget {
  const inside = c.parts.filter((p) => {
    if (isNote(p)) return false
    const at = rotate(sub(p, region), -region.turn)
    return (
      Math.abs(at.x) <= (region.w * (region.graphic?.x ?? 1)) / 2 + 1e-8 &&
      Math.abs(at.y) <= (region.h * (region.graphic?.y ?? 1)) / 2 + 1e-8
    )
  })
  const devices = inside.filter((p) => !['junction', 'analogPort'].includes(p.type))
  const chosen = devices.some((p) => partDomain(p, l) === mode)
    ? mode
    : mode === 'analog'
      ? 'digital'
      : 'analog'
  const regionId = region.id
  if (!devices.some((p) => partDomain(p, l) === chosen))
    return { region: regionId, issue: 'regionEmpty' }
  const members = new Set(inside.filter((p) => partDomain(p, l) === chosen).map((p) => p.id))
  for (const w of c.wires) {
    const a = members.has(w.a.id),
      b = members.has(w.b.id)
    if (a !== b) return { region: regionId, issue: 'regionBoundary' }
    if (a) members.add(w.id)
  }
  return { region: regionId, members, switchTo: chosen === mode ? undefined : chosen }
}

// A selected seed includes its entire wired circuit. Wires and junctions count,
// proximity and shared annotation/group names do not. Keep subcircuits atomic.
export function runTarget(c: Circuit, l: Lib, mode: Sheet['mode'], ids: string[]): RunTarget {
  if (mode === 'thermal' || mode === 'integrity') return {}
  if (ids.length === 1) {
    const region = c.parts.find((p) => p.id === ids[0] && p.type === 'region')
    if (region) return regionTarget(c, l, mode ?? 'digital', region)
  }
  const eligible = new Set(
    c.parts.filter((p) => !isNote(p) && partDomain(p, l) === (mode ?? 'digital')).map((p) => p.id),
  )
  const active = new Set(
    c.parts
      .filter((p) => eligible.has(p.id) && p.type !== 'junction' && p.type !== 'analogPort')
      .map((p) => p.id),
  )
  if (!active.size) return { prompt: 'wrongRunTarget' }
  const selection = new Set(ids)
  const seeds = [...eligible].filter((id) => selection.has(id))
  for (const w of c.wires) if (selection.has(w.id) && eligible.has(w.a.id)) seeds.push(w.id)
  if (!seeds.length && ids.length) return { prompt: 'wrongRunTarget' }
  const members = new Set(connected(c, seeds.length ? seeds : [active.values().next().value!]))
  if (seeds.length && ![...active].some((id) => members.has(id))) return { prompt: 'wrongRunTarget' }
  let expanded = false
  let partial = false
  for (const p of c.parts) {
    if (isNote(p)) continue
    if (!members.has(p.id)) {
      if (!seeds.length && active.has(p.id)) return { prompt: 'chooseRunTarget' }
      partial = true
    } else if (seeds.length && !selection.has(p.id)) expanded = true
  }
  return partial ? { members, expanded } : {}
}

export function runCircuit(c: Circuit, target: RunTarget): Circuit {
  const ids = target.members
  if (!ids) return c
  return { parts: c.parts.filter((p) => ids.has(p.id)), wires: c.wires.filter((w) => ids.has(w.id)) }
}

// Allow layout, appearance and live value edits. Rewiring or swapping a model
// must stop the run before the new topology can advance under the old scope.
export function sameTopology(a: Circuit, b: Circuit) {
  if (a === b) return true
  return (
    a.parts.length === b.parts.length &&
    a.wires.length === b.wires.length &&
    a.parts.every((p, i) => {
      const q = b.parts[i]
      return (
        p === q ||
        (p.id === q.id &&
          p.type === q.type &&
          p.impl === q.impl &&
          p.count === q.count &&
          p.domain === q.domain &&
          p.params?.inputs === q.params?.inputs &&
          p.params?.bits === q.params?.bits)
      )
    }) &&
    a.wires.every((w, i) => {
      const v = b.wires[i]
      return (
        w === v ||
        (w.id === v.id &&
          w.a.id === v.a.id &&
          w.a.pin === v.a.pin &&
          w.b.id === v.b.id &&
          w.b.pin === v.b.pin)
      )
    })
  )
}
