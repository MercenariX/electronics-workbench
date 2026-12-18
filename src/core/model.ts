import { viewportIndex } from './viewport'
import { maximumLeadSpan, usesExactLeadSpan } from './leadPlacement'
import { chipTypes } from './logicChips'
import { leadEnd, maximumPinLead, worldLeadDirection } from './pinLeads'
import { experimentsSchema } from './experimentSchema'
import { familySchema, familyView } from './families'
import { symbolSchema, symbolGeometry, pngSchema } from './symbol'
import {
  extra,
  domain,
  logicPins,
  analogPins,
  multi,
  params,
  widthOf,
  categories,
  groupOf,
} from './devices'
import { z } from 'zod'
import { heatSchema, linkSchema, heatOptionsSchema } from './legacyFields'
import {
  add,
  rotate,
  home,
  type Point,
  type View,
  bounds,
  corners,
  segmentIntersects,
  type Box,
} from './geometry'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,100}$/)
  .refine((v) => !Object.hasOwn(Object.prototype, v))
const coord = z.number().min(-1e12).max(1e12)
const pos = { x: coord, y: coord }
const color = z
  .string()
  .regex(/^#[\da-f]{6}$/i)
  .optional()
const text = z.string().max(128)
export const basic = [
  'and',
  'or',
  'not',
  'nand',
  'nor',
  'xor',
  'xnor',
  'buf',
  'tri',
  'input',
  'output',
  'clock',
  'high',
  'low',
  'junction',
  'dff',
  'tff',
  'latch',
  'mux',
  'adder',
  'text',
  'region',
  ...extra,
] as const
export type Kind = (typeof basic)[number]
// Engineering palette order is independent of solver dispatch and stored type IDs.
export const groups = {
  endpoints: [
    'ground',
    'dcv',
    'voltageRail',
    'acRail',
    'squareRail',
    'acv',
    'dci',
    'aci',
    'battery',
    'pulse',
    'functionGen',
    'amSource',
    'fmSource',
    'noiseSource',
    'clock',
    'input',
    'output',
    'sevenSegment',
    'high',
    'low',
    'analogPort',
    'logicDrive',
    'logicSense',
    'junction',
  ],
  passive: categories.passive,
  semiconductor: categories.semiconductor,
  analogParts: categories.analogParts,
  gates: [...basic.slice(0, 9), 'schmitt'] as Kind[],
  blocks: ['mux', 'demux', 'decode2', 'encode4', 'compare', 'adder'],
  sequential: ['dff', 'tff', 'latch', 'reg4', 'count4'],
  memoryParts: ['rom4', ...chipTypes],
  mechanical: categories.mechanical,
  meters: [...categories.meters, 'analyzer'],
} satisfies Record<string, readonly Kind[]>
export const mergedTypes: Record<string, string> = {
  coupled: 'transformer',
  probe: 'voltmeter',
  dci: 'dcv',
}
export const paletteType = (k: string) => (Object.hasOwn(mergedTypes, k) ? mergedTypes[k] : k)
const metrics = z.strictObject({
  estimated: z.boolean().optional(),
  pads: z.record(id, z.strictObject(pos)).optional(),
  ...pos,
  width: z.number().positive().max(1000),
  height: z.number().positive().max(1000),
  depth: z.number().positive().max(1000),
})
const bodySize = z.number().min(1e-9).max(1000)
const thermalParameter = z.number().min(1e-15).max(1e12)
const housing = z
  .strictObject({
    width: bodySize,
    height: bodySize,
    depth: bodySize,
    conductivity: thermalParameter,
    thermalMass: thermalParameter,
    resAmbient: thermalParameter,
    power: z.number().min(0).max(1e12),
  })
  .optional()
const rules = z
  .array(
    z.strictObject({
      when: z.string().regex(/^[01XZ-]{0,32}$/),
      then: z.string().regex(/^[01XZ]{1,32}$/),
    }),
  )
  .max(1024)
const binding = z.strictObject({
  allowed: z.array(z.number()).min(1).max(128).optional(),
  visible: z.strictObject({ index: z.int().min(0).max(31), equals: z.number() }).optional(),
  name: text.min(1),
  description: text,
  target: id,
  field: id,
  min: z.number(),
  max: z.number(),
  value: z.number(),
})
export const standardSchema = z.enum(['classic', 'iec', 'ansi'])
const element = { id, group: id.optional(), color, label: text }
export const partSchema = z.strictObject({
  appearance: z.enum(['classic', 'iec', 'ansi', 'plain']).optional(),
  ...element,
  ...pos,
  type: id,
  params: z.record(id, z.number()).optional(),
  samples: z.array(z.number().min(-1).max(1)).min(2).max(2048).optional(),
  graphic: z
    .strictObject({ x: z.number().min(0.3).max(8), y: z.number().min(0.3).max(8), locked: z.boolean() })
    .optional(),
  leadSpan: z.number().min(1).max(maximumLeadSpan).optional(),
  pinLeads: z.record(id, z.number().min(0).max(maximumPinLead)).optional(),
  heat: heatSchema.optional(),
  links: z.array(linkSchema).max(512).optional(),
  physical: metrics.optional(),
  housing,
  count: z.int().min(1).max(32).optional(),
  impl: id.optional(),
  rules: rules.optional(),
  overrides: z.record(id, z.number()).optional(),
  automatic: z.boolean().optional(),
  looseEnd: z.literal(true).optional(),
  domain: z.enum(['digital', 'analog']).optional(),
  ref: text,
  turn: z.number().min(0).lt(4),
  flip: z.boolean(),
  level: z.union([z.literal(0), z.literal(1)]),
  period: z.int().min(1).max(100000),
  w: z.number().min(10).max(100000),
  h: z.number().min(10).max(100000),
})
const endSchema = z.strictObject({ id, pin: id })
const wireSchema = z.strictObject({
  trace: z
    .strictObject({
      estimated: z.boolean().optional(),
      width: z.number().min(1e-12).max(1000),
      thickness: z.number().min(1e-12).max(1000),
      resistivity: z.number().min(1e-15).max(1e12),
      height: z.number().min(1e-9).max(1000).optional(),
      via: z.array(z.strictObject(pos)).max(1024),
    })
    .optional(),
  ...element,
  a: endSchema,
  b: endSchema,
  drawn: z.literal(true).optional(),
  readouts: z
    .record(
      z
        .string()
        .max(130)
        .regex(/^-?[\d.e+\-]+,-?[\d.e+\-]+>-?[\d.e+\-]+,-?[\d.e+\-]+$/),
      z.strictObject({ voltage: z.boolean().optional(), current: z.boolean().optional() }),
    )
    .refine((r) => Object.keys(r).length <= 1025)
    .optional(),
  via: z.array(z.strictObject(pos)).max(1024),
})
export const circuitSchema = z.strictObject({
  parts: z.array(partSchema).max(50000),
  wires: z.array(wireSchema).max(100000),
})
const portSchema = z.strictObject({ id, name: text, target: endSchema, dir: z.enum(['in', 'out']) })
export const defSchema = z.strictObject({
  experiments: experimentsSchema.optional(),
  // A version has its own ID. A series groups revisions without referring to an absent ancestor.
  series: id.optional(),
  imported: z.strictObject({ id, name: text, series: id.optional() }).optional(),
  association: z
    .strictObject({
      base: id,
      pins: z.record(id, id),
      inputs: z.int().min(2).max(8).optional(),
      count: z.int().min(1).max(32).optional(),
    })
    .optional(),
  family: familySchema.optional(),
  kind: z.literal('analog').optional(),
  housing,
  tableOnly: z.boolean().optional(),
  rules: rules.optional(),
  useTable: z.boolean().optional(),
  bindings: z.array(binding).max(32).optional(),
  id,
  name: text.min(1),
  version: z.int().positive(),
  description: z.string().max(1000),
  image: pngSchema.optional(),
  symbol: symbolSchema.optional(),
  ports: z.array(portSchema).max(128),
  circuit: circuitSchema,
  color,
})
export const sheetSchema = z.strictObject({
  experiments: experimentsSchema.optional(),
  // A board region is an electrically separate sheet with a placement on a host.
  placement: z.strictObject({ parent: id, ...pos }).optional(),
  dielectric: id.optional(),
  returnPlane: id.optional(),
  metricGrid: z.number().min(1e-8).max(1).optional(),
  si: z
    .partialRecord(
      z.enum(['freq', 'amplitude', 'sourceZ', 'loadZ', 'epsilon', 'plane', 'rise', 'fall']),
      z.number().min(1e-15).max(1e12),
    )
    .refine((s) => (s.epsilon ?? 1) >= 1)
    .optional(),
  mode: z.enum(['digital', 'analog', 'thermal', 'integrity']).optional(),
  calibration: z.number().min(1e-8).max(1).optional(),
  analogInterval: z.number().min(1e-15).max(100).optional(),
  heatInterval: z.number().min(1e-15).max(100).optional(),
  layoutView: z.strictObject({ ...pos, z: z.number().min(0.001).max(1e12) }).optional(),
  layoutOpen: z.boolean().optional(),
  heatOptions: heatOptionsSchema.optional(),
  thermalStep: z.number().min(1e-15).max(100).optional(),
  timestep: z.number().min(1e-15).max(100).optional(),
  ambient: z.number().min(-273.15).max(1000).optional(),
  id,
  name: text.min(1),
  view: z.strictObject({ ...pos, z: z.number().min(0.025).max(10) }),
  circuit: circuitSchema,
  source: id.optional(),
  generatedSize: z.int().min(1).max(32).optional(),
})
export const defaultsSchema = z.array(z.strictObject({ base: id, implementation: id })).max(2048)
export const snapshotSchema = z.strictObject({
  symbols: standardSchema.optional(),
  defaults: defaultsSchema.optional(),
  format: z.literal('ewb'),
  version: z.literal(1),
  name: text.min(1),
  sheets: z.array(sheetSchema).min(1).max(512),
  active: id,
  defs: z.array(defSchema).max(2048),
  speed: z.number().min(0.1).max(50),
})
export const checkpointSchema = z.strictObject({
  id,
  name: text.min(1),
  created: z.int().nonnegative().max(8640000000000000),
  state: snapshotSchema,
})
export const projectSchema = snapshotSchema.extend({
  checkpoints: z.array(checkpointSchema).max(24).optional(),
})
export type Snapshot = z.infer<typeof snapshotSchema>
export type Checkpoint = z.infer<typeof checkpointSchema>
export type Project = z.infer<typeof projectSchema>
export type Sheet = z.infer<typeof sheetSchema>
export type Part = z.infer<typeof partSchema>
export type Wire = z.infer<typeof wireSchema>
export type End = z.infer<typeof endSchema>
export type Definition = z.infer<typeof defSchema>
export type Port = Definition['ports'][number]
export type Circuit = z.infer<typeof circuitSchema>
export type Lib = Map<string, Definition>

// A packed project can reuse the same verified circuit or block many times.
// Each trusted set lives only for one synchronous read. Ordinary JSON values
// can never opt out of schema validation by supplying a property or ID.
export function packedProjectSchema(verified: WeakSet<Circuit>) {
  const circuit = z.union([z.custom<Circuit>((o) => verified.has(o as Circuit)), circuitSchema])
  const state = snapshotSchema.extend({
    sheets: z.array(sheetSchema.extend({ circuit })).min(1).max(512),
    defs: z.array(defSchema.extend({ circuit })).max(2048),
  })
  return state.extend({ checkpoints: z.array(checkpointSchema.extend({ state })).max(24).optional() })
}
export type Pin = Point & { domain?: string; edge?: import('./symbol').Edge; exit?: Point } & Pick<
    Port,
    'dir' | 'id' | 'name'
  >
export const uid = () => 'id' + crypto.randomUUID().replaceAll('-', '')
export const library = (defs: Definition[]): Lib => new Map(defs.map((d) => [d.id, d]))
export const isTerminal = (type: string) => type === 'input' || type === 'output'
export const partDomain = (p: Part, l: Lib) =>
  p.type === 'junction' || isTerminal(p.type)
    ? (p.domain ?? 'digital')
    : (l.get(p.type)?.kind ?? domain(p.type))
export const empty = (): Circuit => ({ parts: [], wires: [] })
export const sheet = (name: string, circuit = empty(), view: View = home): Sheet => ({
  id: uid(),
  name,
  circuit,
  view,
})
export const project = (name: string, s: Sheet): Project => ({
  name,
  format: 'ewb',
  version: 1,
  active: s.id,
  sheets: [s],
  defs: [],
  speed: 1,
})
export const key = (e: End) => e.id + '.' + e.pin
export const ends = (w: Wire) => [w.a, w.b]
export const isGate = (p: Part) => groups.gates.includes(p.type as Kind)
export const isNote = (p: Part) => p.type === 'text' || p.type === 'region'
export const isSource = (p: Part) => ['input', 'clock', 'high', 'low'].includes(p.type)
export const getGroup = (type: string) =>
  Object.keys(groups).find((k) =>
    (groups[k as keyof typeof groups] as readonly string[]).includes(type),
  ) as keyof typeof groups | undefined
export const isCustom = (type: string) => !basic.includes(type as Kind)
export function reference(c: Circuit, type: string) {
  const prefix =
    (
      {
        analogPort: 'J',
        resistor: 'R',
        rheostat: 'R',
        ntc: 'R',
        ldr: 'R',
        pot: 'RV',
        capacitor: 'C',
        polar: 'C',
        varcap: 'C',
        inductor: 'L',
        varind: 'L',
        led: 'LED',
        diode: 'D',
        zener: 'D',
        npn: 'Q',
        pnp: 'Q',
        nmos: 'Q',
        pmos: 'Q',
        acv: 'V',
        dcv: 'V',
        voltageRail: 'V',
        acRail: 'V',
        squareRail: 'V',
        dci: 'I',
        aci: 'I',
        ground: 'GND',
        battery: 'BT',
        switcher: 'S',
        spdt: 'S',
        dpdt: 'S',
        mbb: 'S',
        crossSwitch: 'S',
        button: 'S',
        relay: 'K',
        sink: 'HS',
        input: 'IN',
        output: 'OUT',
        clock: 'CLK',
        text: 'T',
        junction: 'J',
        region: 'R',
      } as Record<string, string>
    )[type] || 'U'
  const refs = new Set(c.parts.map((p) => p.ref))
  let i = 1
  while (refs.has(prefix + i)) i++
  return prefix + i
}
export function part(type: string, at: Point, ref: string, label = '', color?: string): Part {
  return {
    id: uid(),
    type,
    x: at.x,
    y: at.y,
    ref,
    label,
    turn: 0,
    flip: false,
    level: 0,
    period: 2,
    w: 300,
    h: 180,
    color,
  }
}
export function wire(a: End, b: End, via: Point[] = []): Wire {
  return { id: uid(), a, b, label: '', via }
}
export const pinsFor = (p: Part, lib: Lib): Pin[] => {
  const type = p.type,
    def = familyView(lib.get(type), p)
  if (isNote(p)) return []
  const pin = (id: string, x: number, y: number, dir: 'in' | 'out', name = id) => ({
    id,
    x,
    y,
    dir,
    name,
  })
  if (type === 'junction') return [{ ...pin('J', 0, 0, 'in'), domain: p.domain }]
  if ((type === 'input' || type === 'output') && widthOf(p) > 1) {
    const input = type === 'input'
    return Array.from({ length: widthOf(p) }, (_, i) =>
      pin(
        (input ? 'Y' : 'A') + (i || ''),
        input ? 60 : -60,
        (i - (widthOf(p) - 1) / 2) * 24,
        input ? 'out' : 'in',
        String(i),
      ),
    )
  }
  if (p.domain === 'analog' && isTerminal(type)) {
    const q = type === 'input' ? pin('Y', 50, 0, 'out') : pin('A', -50, 0, 'in')
    return [{ ...q, domain: 'analog' }]
  }
  if (isSource(p)) return [pin('Y', 50, 0, 'out')]
  if (type === 'output') return [pin('A', -50, 0, 'in')]
  const kind = domain(type)
  if (kind === 'thermal') return []
  let list = kind === 'analog' ? analogPins(type) : logicPins[type]
  if (multi.includes(type) && params(p, 'inputs') > 2)
    list = [Array.from({ length: params(p, 'inputs') }, (_, i) => String.fromCharCode(65 + i)), ['Y']]
  if (list && !def) {
    const [ins, outs] = list
    const halfSpan = p.leadSpan != null && usesExactLeadSpan(type) ? p.leadSpan / 2 : 60
    return [
      ...ins.map((k, i) => pin(k, -halfSpan, 30 * (i - (ins.length - 1) / 2), 'in')),
      ...outs.map((k, i) => pin(k, halfSpan, 30 * (i - (outs.length - 1) / 2), 'out')),
    ].map((q) => ({
      ...q,
      domain: kind,
      ...(type === 'ground' && p.leadSpan != null ? { edge: 'leftEdge' as const } : {}),
    }))
  }
  const inputs = (
    {
      not: ['A'],
      buf: ['A'],
      dff: ['D', 'CLK'],
      tff: ['T', 'CLK'],
      latch: ['D', 'EN'],
      mux: ['A', 'B', 'S'],
      tri: ['A', 'EN'],
      adder: ['A', 'B', 'Cin'],
    } as Record<string, string[]>
  )[type] || ['A', 'B']
  const outputs = type === 'adder' ? ['S', 'C'] : ['dff', 'tff', 'latch'].includes(type) ? ['Q'] : ['Y']
  if (def?.symbol)
    return symbolGeometry(def.symbol, def.ports).pins.map((q) => ({
      ...q,
      domain: def.kind ?? 'digital',
    }))
  const result: Pin[] = []
  for (const dir of ['in', 'out'] as const) {
    const list = def
      ? def.ports.filter((o) => o.dir === dir)
      : (dir === 'in' ? inputs : outputs).map((id) => ({ id, name: id }))
    const space = def ? 30 : list.length > 2 ? 30 : 60
    list.forEach(({ id, name }, i) =>
      result.push(
        pin(
          id,
          (dir === 'in' ? -1 : 1) * (def ? 90 : 60),
          space * (i - (list.length - 1) / 2),
          dir,
          name,
        ),
      ),
    )
  }
  return def?.kind === 'analog' ? result.map((q) => ({ ...q, domain: 'analog' })) : result
}
// A library can change when a definition is edited, so keep the template cache
// local to each validation, layout or compilation. Callers treat templates as read-only.
export const pinShape = (p: Part) =>
  p.type +
  '|' +
  (p.count ?? '') +
  '|' +
  (p.params?.inputs ?? '') +
  '|' +
  (p.params?.bits ?? '') +
  '|' +
  (p.domain ?? '') +
  '|' +
  (p.leadSpan ?? '')
export function pinTemplates(l: Lib) {
  const cache = new Map<string, Pin[]>()
  return (p: Part) => {
    const shape = pinShape(p)
    let pins = cache.get(shape)
    if (!pins) {
      pins = pinsFor(p, l)
      cache.set(shape, pins)
    }
    return pins
  }
}
export const transform = (p: Part, v: Point) =>
  add(
    p,
    rotate({ x: (p.flip ? -v.x : v.x) * (p.graphic?.x ?? 1), y: v.y * (p.graphic?.y ?? 1) }, p.turn),
  )
export function partSize(p: Part, lib: Lib, shape?: Pin[]) {
  const def = familyView(lib.get(p.type), p)
  if (def?.symbol) {
    const { w, h } = symbolGeometry(def.symbol, def.ports)
    return { w, h }
  }
  if (def)
    return {
      w: 180,
      h: Math.max(
        100,
        ...['in', 'out'].map((dir) => def.ports.filter((o) => o.dir === dir).length * 30 + 36),
      ),
    }
  if (isNote(p))
    return p.type === 'text' ? { w: Math.max(80, p.label.length * 10), h: 32 } : { w: p.w, h: p.h }
  if (p.type === 'junction') return { w: 12, h: 12 }
  if (p.leadSpan != null && usesExactLeadSpan(p.type))
    return { w: p.leadSpan + (p.type === 'ground' ? 32 : 0), h: 88 }
  if (groupOf(p.type) || widthOf(p) > 1 || params(p, 'inputs') > 2)
    return { w: 120, h: Math.max(88, ...(shape ?? pinsFor(p, lib)).map((q) => 2 * Math.abs(q.y) + 46)) }
  if (isSource(p) || p.type === 'output') return { w: 100, h: 48 }
  return { w: 120, h: 88 }
}
export const partBox = (p: Part, l: Lib, shape?: Pin[]): Box => {
  const { w, h } = partSize(p, l, shape)
  const points = [transform(p, { x: -w / 2, y: -h / 2 }), transform(p, { x: w / 2, y: h / 2 })]
  if (!Number.isInteger(p.turn))
    points.push(transform(p, { x: w / 2, y: -h / 2 }), transform(p, { x: -w / 2, y: h / 2 }))
  if (p.pinLeads)
    for (const pin of shape ?? pinsFor(p, l)) {
      if (p.pinLeads[pin.id]) points.push(transform(p, leadEnd(p, pin)))
    }
  return bounds(points)
}
// Anchor to the actual oriented segment, not an array index that might later
// refer to a different conductor segment after routing edits.
export const wireSegmentKey = (a: Point, b: Point) => a.x + ',' + a.y + '>' + b.x + ',' + b.y
export function wireReadoutSegments(w: Wire, path: Point[]) {
  if (!w.readouts) return []
  return path.slice(1).flatMap((b, i) => {
    const a = path[i]
    const segment = wireSegmentKey(a, b)
    const flags = (a.x !== b.x || a.y !== b.y) && w.readouts?.[segment]
    return flags && (flags.voltage || flags.current) ? [{ a, b, segment, flags }] : []
  })
}
export function moveWireReadouts(w: Wire, move: (p: Point) => Point): Wire['readouts'] {
  if (!w.readouts) return undefined
  return Object.fromEntries(
    Object.entries(w.readouts).flatMap(([k, flags]) => {
      const [x, y, bx, by] = k.split(/[,>]/).map(Number)
      if (![x, y, bx, by].every(Number.isFinite)) return []
      return [[wireSegmentKey(move({ x, y }), move({ x: bx, y: by })), flags]]
    }),
  )
}
export function geometry(c: Circuit, l: Lib) {
  const pins = new Map<string, Pin>(),
    boxes = new Map<string, Box>(),
    routes = new Map<string, Point[]>()
  const layout = pinTemplates(l)
  for (const p of c.parts) {
    const shape = layout(p)
    boxes.set(p.id, partBox(p, l, shape))
    for (const pin of shape) {
      const q = { ...pin, ...transform(p, leadEnd(p, pin)) }
      if (pin.edge || p.pinLeads?.[pin.id]) q.exit = worldLeadDirection(p, pin)
      pins.set(p.id + '.' + pin.id, q)
    }
  }
  for (const w of c.wires) {
    const a = pins.get(key(w.a))!,
      b = pins.get(key(w.b))!
    if (!a || !b) continue
    const line = w.drawn ? [a, ...w.via, b] : route(a, b, w.via)
    routes.set(w.id, line)
    boxes.set(w.id, bounds(line))
  }
  return new Geometry(pins, boxes, routes, layout, viewportIndex(c, boxes))
}
// Index data is local to one computed layout. Keep caches private so the public
// geometry consists only of the pins, boxes and routed coordinates.
export class Geometry {
  #layout: ReturnType<typeof pinTemplates>
  #visible: ReturnType<typeof viewportIndex>
  constructor(
    readonly pins: Map<string, Pin>,
    readonly boxes: Map<string, Box>,
    readonly routes: Map<string, Point[]>,
    layout: ReturnType<typeof pinTemplates>,
    visible: ReturnType<typeof viewportIndex>,
  ) {
    this.#layout = layout
    this.#visible = visible
  }
  layout(p: Part) {
    return this.#layout(p)
  }
  visible(box: Box) {
    return this.#visible(box)
  }
}
export function route(a: Point & { exit?: Point }, b: Point & { exit?: Point }, via: Point[]): Point[] {
  if (via.length) return [a, ...via, b]
  if (Math.hypot(a.x-b.x,a.y-b.y)<1e-7) return [a,b]
  if (a.exit || b.exit) {
    const lead = (p: Point & { exit?: Point }) =>
      p.exit ? { x: p.x + 14 * p.exit.x, y: p.y + 14 * p.exit.y } : { x: p.x, y: p.y }
    const left = lead(a),
      right = lead(b)
    const v = a.exit?.y || b.exit?.y
    const mid = (left.y + right.y) / 2
    const path =
      v && left.x !== right.x && left.y !== right.y
        ? [left, { x: left.x, y: mid }, { x: right.x, y: mid }, right]
        : route(left, right, [])
    return [...(a.exit ? [a] : []), ...path, ...(b.exit ? [b] : [])]
  }
  if (a.x === b.x || a.y === b.y) return [a, b]
  const x = (a.x + b.x) / 2
  return [a, { x, y: a.y }, { x, y: b.y }, b]
}
export function area(g: Geometry, box: Box) {
  const { parts, wires } = g.visible(box)
  const ids = parts.map((p) => p.id)
  for (const w of wires) {
    const points = g.routes.get(w.id)
    if (points?.some((p, i) => i && segmentIntersects(p, points[i - 1], box))) ids.push(w.id)
  }
  return ids
}
export const extent = (g: Geometry, ids?: string[]) =>
  bounds(
    (ids ? ids.map((id) => g.boxes.get(id)!).filter(Boolean) : [...g.boxes.values()]).flatMap(corners),
  )
