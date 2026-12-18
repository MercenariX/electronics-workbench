import { z } from 'zod'
import type { Port, Pin } from './model'
export const edges = ['leftEdge', 'rightEdge', 'topEdge', 'bottomEdge'] as const
const edge = z.enum(edges)
export type Edge = z.infer<typeof edge>
const percent = z.number().min(0).max(100)
const lane = z.strictObject({ edge, start: percent, end: percent })
export const symbolSchema = z.strictObject({
  artwork: z.strictObject({ w: z.number().int().min(1).max(512), h: z.number().int().min(1).max(512) }).optional(),
  width: z.number().min(100).max(4000),
  height: z.number().min(80).max(4000),
  expand: z.boolean(),
  pitch: z.number().min(16).max(80),
  showName: z.boolean(),
  labels: z.boolean(),
  imageWidth: percent.min(5),
  imageHeight: percent.min(5),
  aspect: z.boolean(),
  alignX: percent,
  alignY: percent,
  in: lane,
  out: lane,
  pins: z.record(z.string().regex(/^[A-Za-z0-9_-]{1,100}$/), z.strictObject({ edge, at: percent })),
})
export type SymbolSpec = z.infer<typeof symbolSchema>
export const defaultSymbol = (): SymbolSpec => ({
  width: 192,
  height: 120,
  expand: true,
  pitch: 30,
  showName: true,
  labels: true,
  imageWidth: 88,
  imageHeight: 90,
  aspect: true,
  alignX: 50,
  alignY: 50,
  in: { edge: 'leftEdge', start: 0, end: 100 },
  out: { edge: 'rightEdge', start: 0, end: 100 },
  pins: {},
})
export const vertical = (e: Edge) => e === 'leftEdge' || e === 'rightEdge'
export const opposite = (e: Edge): Edge =>
  e === 'leftEdge' ? 'rightEdge' : e === 'rightEdge' ? 'leftEdge' : e
const inset = 24

// The lane controls position only. Net identity and simulator input ordering
// always follow the stable port IDs, regardless of the drawn edge.
export const artworkLead = 18
export function symbolGeometry(spec: SymbolSpec, ports: Port[]) {
  if (spec.artwork) {
    const { w, h } = spec.artwork
    const portsByDirection = { in: ports.filter((p) => p.dir === 'in'), out: ports.filter((p) => p.dir === 'out') }
    const pins = ports.map((p) => {
      const group = portsByDirection[p.dir]
      const at = (100 * (group.indexOf(p) + 1)) / (group.length + 1)
      const edge: Edge = p.dir === 'in' ? 'rightEdge' : 'leftEdge'
      return { id: p.id, name: p.name, dir: p.dir, edge, at, x: (p.dir === 'in' ? 1 : -1) * (w / 2 + artworkLead), y: (at / 100 - 0.5) * h }
    })
    const has = (e: Edge) => pins.some((p) => p.edge === e)
    return { w: w + artworkLead * 2, h, box: { x: -w / 2, y: -h / 2, w, h }, pins, valid: true, has }
  }
  let w = spec.width,
    h = spec.height
  let valid = true
  const layouts = new Map<string, { edge: Edge; at: number }>()
  for (const dir of ['in', 'out'] as const) {
    const { edge, start, end } = spec[dir]
    const auto = ports.filter((p) => p.dir === dir)
    const span = (end - start) / 100
    if (span < 0.05) valid = false
    const length = ((auto.length - 1) * spec.pitch) / Math.max(span, 0.05) + inset * 2
    if (spec.expand && auto.length > 1) {
      if (vertical(edge)) h = Math.max(h, length)
      else w = Math.max(w, length)
    }
    auto.forEach((p, i) =>
      layouts.set(p.id, {
        edge,
        at: auto.length === 1 ? (start + end) / 2 : start + ((end - start) * i) / (auto.length - 1),
      }),
    )
  }
  if (Math.max(w, h) > 12000) valid = false
  w = Math.min(w, 12000)
  h = Math.min(h, 12000)
  const pins = ports.map((p) => {
    const side = Object.hasOwn(spec.pins, p.id) ? spec.pins[p.id] : layouts.get(p.id)!
    const { edge, at } = side
    const a = at / 100 - 0.5
    const pin: Pin = {
      id: p.id,
      name: p.name,
      dir: p.dir,
      x: vertical(edge) ? ((edge === 'leftEdge' ? -1 : 1) * w) / 2 : a * (w - 2 * inset),
      y: vertical(edge) ? a * (h - 2 * inset) : ((edge === 'topEdge' ? -1 : 1) * h) / 2,
    }
    return { ...pin, edge, at }
  })
  for (const e of edges) {
    const positions = pins
      .filter((p) => p.edge === e)
      .map((p) => (vertical(e) ? p.y : p.x))
      .sort((a, b) => a - b)
    if (positions.some((v, i) => i > 0 && v - positions[i - 1] < 13)) valid = false
  }
  const has = (e: Edge) => pins.some((p) => p.edge === e)
  const margin = (e: Edge) => (has(e) ? 18 : 0)
  const box = {
    x: -w / 2 + margin('leftEdge'),
    y: -h / 2 + margin('topEdge'),
    w: w - margin('leftEdge') - margin('rightEdge'),
    h: h - margin('topEdge') - margin('bottomEdge'),
  }
  return { w, h, box, pins, valid, has }
}
export function pinPlacement(x: number, y: number, w: number, h: number) {
  const choices: [Edge, number][] = [
    ['leftEdge', x + w / 2],
    ['rightEdge', w / 2 - x],
    ['topEdge', y + h / 2],
    ['bottomEdge', h / 2 - y],
  ]
  const edge = choices.sort((a, b) => a[1] - b[1])[0][0]
  const position = vertical(edge) ? y / (h - 2 * inset) : x / (w - 2 * inset)
  return { edge, at: Math.max(0, Math.min(100, Math.round((0.5 + position) * 1000) / 10)) }
}
export function cleanPins(spec: SymbolSpec, ports: Port[]) {
  const ids = new Set(ports.map((p) => p.id))
  return { ...spec, pins: Object.fromEntries(Object.entries(spec.pins).filter(([id]) => ids.has(id))) }
}
export function pngSize(src: string) {
  const data = atob(src.slice(22, 54))
  const value = (i: number) =>
    data.charCodeAt(i) * 2 ** 24 +
    data.charCodeAt(i + 1) * 65536 +
    data.charCodeAt(i + 2) * 256 +
    data.charCodeAt(i + 3)
  return { w: value(16), h: value(20) }
}
export const pngSchema = z
  .string()
  .max(1500000)
  .refine((src) => {
    if (
      !/^data:image\/png;base64,iVBORw0KGgoAAAANSUhEUg[A-Za-z0-9+/]+={0,2}$/.test(src) ||
      src.length % 4 !== 2
    )
      return false
    try {
      const { w, h } = pngSize(src)
      return w > 0 && h > 0 && w <= 512 && h <= 512
    } catch {
      return false
    }
  })
