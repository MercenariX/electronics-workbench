// Read and preserve associations from older v1 files. There is no active editor for them.
import { z } from 'zod'
import type { Circuit, Part, Lib } from './model'
import { domain } from './devices'
const positive = z.number().min(1e-12).max(1e12)
const length = z.number().min(1e-9).max(1000)
const material = z.strictObject({
  name: z.string().trim().min(1).max(64),
  k: positive,
  density: positive,
  cp: positive,
  epsilon: z.number().min(0).max(1),
  sigma: z.number().min(0).max(1e12),
  slope: z.number().min(-0.05).max(0.05),
})
export const finsSchema = z.strictObject({
  count: z.int().min(0).max(500),
  height: length,
  thickness: length,
  gap: z.number().min(0).max(1000),
})
export const fanSchema = z.strictObject({
  rpm: z.number().min(0).max(100000),
  ratedRpm: z.number().min(1).max(100000),
  flow: positive,
  angle: z.number().min(-360).max(360),
  pressure: positive,
  load: z.number().min(0).max(1e8),
  ratedPower: z.number().min(0).max(1e6),
  voltage: positive,
  auto: z.boolean(),
})
export const heatSchema = z.strictObject({
  material: material.optional(),
  // Power is specified dissipation in addition to losses from the electrical model.
  watts: z.number().min(0).max(1e10).optional(),
  boundary: z.enum(['rated', 'exposed', 'isolated']).optional(),
  orientation: z.enum(['verticalFace', 'faceUp', 'faceDown']).optional(),
  radiation: z.boolean().optional(),
  fins: finsSchema.optional(),
  fan: fanSchema.optional(),
  initial: z.number().min(-273.14).max(10000).optional(),
  divisions: z.int().min(1).max(24).optional(),
  resistance: positive.optional(),
  capacity: positive.optional(),
})
export const kinds = ['contact', 'resistive', 'airJet', 'mount', 'control', 'separate'] as const
export const linkSchema = z.strictObject({
  target: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  kind: z.enum(kinds),
  area: z.number().min(1e-18).max(1e6).optional(),
  resistance: z.number().min(0).max(1e12).optional(),
  layerK: positive.optional(),
  thickness: length.optional(),
})
export const heatOptionsSchema = z.strictObject({
  resolution: z.int().min(1).max(24).optional(),
  tolerance: z.number().min(1e-10).max(1e-3).optional(),
  maxIterations: z.int().min(2).max(200).optional(),
  automatic: z.boolean().optional(),
  steady: z.boolean().optional(),
})
type Association = z.infer<typeof linkSchema>
export const acceptsHeat = (p: Part) => !['junction', 'analogPort', 'text', 'region'].includes(p.type)
export const thermalKind = (k: Association['kind']) => ['contact', 'resistive', 'separate'].includes(k)
export function linkKey(from: string, link: Association) {
  const symmetric = thermalKind(link.kind) || link.kind === 'mount'
  return (
    (thermalKind(link.kind) ? 'thermal' : link.kind) +
    ':' +
    (symmetric ? [from, link.target].sort() : [from, link.target]).join('/')
  )
}
export function validLinks(c: Circuit, l: Lib) {
  const all = new Map(c.parts.map((p) => [p.id, p])),
    seen = new Set<string>()
  for (const p of c.parts) {
    if (
      (p.heat?.fins && p.type !== 'sink') ||
      (p.heat?.fan && p.type !== 'fan') ||
      (p.heat && !acceptsHeat(p))
    )
      return false
    let controls = 0
    for (const a of p.links ?? []) {
      const q = all.get(a.target),
        key = linkKey(p.id, a)
      if (!q || q === p || !acceptsHeat(q) || !acceptsHeat(p) || seen.has(key)) return false
      seen.add(key)
      if (
        a.kind === 'control' &&
        (p.type !== 'fan' ||
          (l.get(q.type)?.kind ?? domain(q.type)) !== 'analog' ||
          q.type === 'ground' ||
          ++controls > 1)
      )
        return false
      if (a.kind === 'airJet' && (p.type !== 'fan' || q.type === 'fan')) return false
      if (a.kind === 'resistive' && !(a.resistance! > 0)) return false
      if (a.kind === 'contact' && !!a.thickness !== !!a.layerK) return false
    }
  }
  return true
}
export function filterLinks(parts: Part[]) {
  const valid = new Set(parts.map((p) => p.id))
  return parts.map((p) => (p.links ? { ...p, links: p.links.filter((a) => valid.has(a.target)) } : p))
}
