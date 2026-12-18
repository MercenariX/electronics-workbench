import { rotate, type Point } from './geometry'
import type { Part, Pin } from './model'

export const maximumPinLead = 100000
export const canExtendPins = (p: Part) => p.type !== 'junction'

export function localLeadAxis(q: Pin): Point {
  switch (q.edge) {
    case 'leftEdge':
      return { x: -1, y: 0 }
    case 'rightEdge':
      return { x: 1, y: 0 }
    case 'topEdge':
      return { x: 0, y: -1 }
    case 'bottomEdge':
      return { x: 0, y: 1 }
    default:
      return { x: q.x < 0 || (q.x === 0 && q.dir === 'in') ? -1 : 1, y: 0 }
  }
}

export function leadEnd(p: Part, q: Pin): Point {
  const length = canExtendPins(p) && p.pinLeads?.[q.id]
  if (!length) return q
  const a = localLeadAxis(q)
  return { x: q.x + a.x * length, y: q.y + a.y * length }
}

export function worldLeadDirection(p: Part, q: Pin): Point {
  const a = localLeadAxis(q)
  return rotate({ x: p.flip ? -a.x : a.x, y: a.y }, p.turn)
}

export function changePinLead(p: Part, q: Pin, displacement: Point, step: number): Part {
  if (!canExtendPins(p)) return p
  const a = worldLeadDirection(p, q)
  const scale = localLeadAxis(q).x ? (p.graphic?.x ?? 1) : (p.graphic?.y ?? 1)
  const projected = displacement.x * a.x + displacement.y * a.y
  const delta = (step ? Math.round(projected / step) * step : projected) / scale
  const length = p.pinLeads?.[q.id] ?? 0
  const next = Math.max(0, Math.min(maximumPinLead, length + delta))
  if (next === length) return p
  const pinLeads = { ...p.pinLeads }
  if (next) pinLeads[q.id] = next
  else delete pinLeads[q.id]
  return { ...p, pinLeads: Object.keys(pinLeads).length ? pinLeads : undefined }
}
