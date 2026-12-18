import {
  type Definition,
  type Circuit,
  type Lib,
  type End,
  type Part,
  part,
  partSize,
  pinsFor,
  transform,
  uid,
  wire,
  library,
  empty,
} from './model'
import type { Point } from './geometry'
import { type Bundle, portList, serialize } from './packages'
import { validParams } from './devices'

export class SpiceError extends Error {
  constructor(
    readonly line: number,
    readonly reason: 'spiceSyntax' | 'spiceRange' | 'spiceDevice' | 'spiceLink' | 'complex',
  ) {
    super(reason)
  }
}
type Card = { line: number; ref: string; nodes: string[]; value: string }
type Subckt = { name: string; line: number; pins: string[]; cards: Card[] }
const upper = (s: string) => s.toUpperCase()
const valid = (s: string) => /^[a-z0-9_][a-z0-9_.+-]{0,31}$/i.test(s)
const scale: Record<string, number> = {
  T: 1e12,
  G: 1e9,
  MEG: 1e6,
  K: 1e3,
  M: 1e-3,
  U: 1e-6,
  N: 1e-9,
  P: 1e-12,
  F: 1e-15,
}
export function spiceNumber(token: string, line = 1) {
  const match = /^([+]?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?)(MEG|[TGKMUNPF])?$/i.exec(token)
  if (!match) throw new SpiceError(line, 'spiceRange')
  const v = Number(match[1]) * (match[2] ? scale[upper(match[2])] : 1)
  if (!Number.isFinite(v) || v <= 0) throw new SpiceError(line, 'spiceRange')
  return v
}
// Accept data only. All tokens must be consumed and every reference resolved locally.
function parse(text: string) {
  if (text.length > 256000) throw new SpiceError(1, 'complex')
  const blocks = new Map<string, Subckt>()
  let block: Subckt | undefined,
    ended = false,
    total = 0
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const s = raw.split(/[;$]/, 1)[0].trim(),
      line = i + 1
    if (!s || s.startsWith('*')) continue
    const [ref, ...args] = s.split(/\s+/),
      cmd = upper(ref),
      kind = cmd[0]
    if (ended) throw new SpiceError(line, 'spiceSyntax')
    if (cmd === '.SUBCKT') {
      const [name, ...pins] = args
      if (
        block ||
        !name ||
        !pins.length ||
        !args.every(valid) ||
        pins.includes('0') ||
        new Set(pins.map(upper)).size !== pins.length ||
        blocks.has(upper(name))
      )
        throw new SpiceError(line, 'spiceSyntax')
      if (pins.length > 16 || blocks.size >= 64) throw new SpiceError(line, 'complex')
      block = { line, name, pins, cards: [] }
      blocks.set(upper(name), block)
    } else if (cmd === '.ENDS') {
      if (
        !block ||
        !block.cards.length ||
        args.length > 1 ||
        (args.length && upper(args[0]) !== upper(block.name))
      )
        throw new SpiceError(line, 'spiceSyntax')
      block = undefined
    } else if (cmd === '.END' && !args.length && !block) ended = true
    else {
      if (!['R', 'L', 'C', 'X'].includes(kind)) throw new SpiceError(line, 'spiceDevice')
      if (!block || !valid(ref) || block.cards.some((c) => upper(c.ref) === cmd))
        throw new SpiceError(line, 'spiceSyntax')
      const value = args.pop()
      if (
        !value ||
        !args.every(valid) ||
        (kind === 'X' ? !args.length || args.length > 16 || !valid(value) : args.length !== 2)
      )
        throw new SpiceError(line, 'spiceSyntax')
      if (++total > 512 || block.cards.length >= 128) throw new SpiceError(line, 'complex')
      block.cards.push({ line, ref, nodes: args.map(upper), value })
    }
  }
  if (block || !blocks.size) throw new SpiceError(block?.line ?? 1, 'spiceSyntax')
  return blocks
}
function passive(card: Card, y: number) {
  const { line, ref, value } = card,
    n = spiceNumber(value, line),
    k = upper(ref[0])
  const p = part(k === 'R' ? 'resistor' : k === 'L' ? 'inductor' : 'capacitor', { x: 0, y }, ref)
  p.params =
    k === 'R'
      ? { resistance: n }
      : k === 'L'
        ? { inductance: n, series: 0.00001 }
        : { capacitance: n, esr: 0, leakage: 1e12 }
  if (!validParams(p)) throw new SpiceError(line, 'spiceRange')
  return p
}
type Tap = { end: End; at: Point; via: Point[] }
function build(block: Subckt, known: Map<string, Definition>): Definition {
  const l: Lib = library([...known.values()]),
    c: Circuit = empty()
  const nodes = new Map<string, Tap[]>(),
    external = block.pins.map(upper)
  for (const name of external) nodes.set(name, [])
  for (const card of block.cards)
    for (const name of card.nodes) if (!nodes.has(name)) nodes.set(name, [])
  const rails = new Map<string, number>()
  for (const [i, node] of [...nodes.keys()].entries()) {
    const left = i < external.length ? i < Math.ceil(external.length / 2) : i % 2 === 0
    rails.set(node, (left ? -1 : 1) * (260 + 30 * i))
  }
  function tap(p: Part, pin: string, name: string, via: Point[] = []) {
    const q = pinsFor(p, l).find((k) => k.id === pin)!
    nodes.get(name)!.push({ end: { id: p.id, pin }, at: transform(p, q), via })
  }
  for (const [i, name] of external.entries()) {
    const rail = rails.get(name)!,
      p = part('analogPort', { x: rail, y: i * 80 }, 'J' + (i + 1), block.pins[i])
    p.flip = rail < 0
    p.x += rail < 0 ? -120 : 120
    c.parts.push(p)
    tap(p, 'J', name)
  }
  const ports = portList(c)
  let y = external.length * 80 + 70
  if (nodes.has('0')) {
    const x = rails.get('0')!,
      p = part('ground', { x: x + (x < 0 ? -120 : 120), y }, 'GND')
    p.flip = x < 0
    c.parts.push(p)
    tap(p, 'G', '0')
    y += 110
  }
  for (const card of block.cards) {
    const { line, nodes: net, ref, value } = card,
      isX = upper(ref[0]) === 'X'
    const sub = isX ? known.get(upper(value)) : undefined
    if (isX && (!sub || sub.ports.length !== net.length)) throw new SpiceError(line, 'spiceLink')
    const p = sub ? part(sub.id, { x: 0, y }, ref) : passive(card, y)
    const pins = pinsFor(p, l),
      half = partSize(p, l).h / 2
    p.y += half + 15
    c.parts.push(p)
    pins.forEach((q, i) => {
      const pos = transform(p, q),
        via: Point[] = []
      // Route around the device when the rail lies on its opposite side.
      if (pos.x * rails.get(net[i])! < 0) {
        const x = pos.x + Math.sign(pos.x) * (15 + i * 6)
        via.push({ x, y: pos.y }, { x, y: p.y + half + 28 + i * 14 })
      }
      tap(p, q.id, net[i], via)
    })
    y = p.y + half + 65 + 14 * pins.length
  }
  let joints = 0
  for (const [name, taps] of nodes) {
    if (taps.length < 2)
      throw new SpiceError(
        block.cards.find((k) => k.nodes.includes(name))?.line ?? block.line,
        'spiceLink',
      )
    const x = rails.get(name)!,
      height = (a: Tap) => (a.via.at(-1) ?? a.at).y
    taps.sort((a, b) => height(a) - height(b))
    let from: End = taps[0].end,
      via = [...taps[0].via, { x, y: height(taps[0]) }]
    for (const tap of taps.slice(1, -1)) {
      const j = part('junction', { x, y: height(tap) }, 'JX' + ++joints)
      j.domain = 'analog'
      j.automatic = true
      c.parts.push(j)
      const to = { id: j.id, pin: 'J' }
      c.wires.push(wire(from, to, via), wire(tap.end, to, tap.via))
      from = to
      via = []
    }
    const last = taps.at(-1)!
    c.wires.push(wire(from, last.end, [...via, { x, y: height(last) }, ...last.via.slice().reverse()]))
  }
  return {
    id: uid(),
    kind: 'analog',
    name: block.name,
    description: '.SUBCKT ' + block.name + ' ' + block.pins.join(' '),
    version: 1,
    ports,
    circuit: c,
  }
}
export function importSpice(text: string): Bundle {
  const blocks = parse(text),
    known = new Map<string, Definition>()
  function visit(name: string, seen: Set<string>, line: number) {
    if (known.has(name)) return
    const b = blocks.get(name)
    if (!b || seen.has(name)) throw new SpiceError(line, 'spiceLink')
    seen.add(name)
    for (const card of b.cards) if (upper(card.ref[0]) === 'X') visit(upper(card.value), seen, card.line)
    known.set(name, build(b, known))
    seen.delete(name)
  }
  for (const [name, b] of blocks) visit(name, new Set(), b.line)
  const pkg: Bundle = { format: 'ewbs', version: 1, defs: [...known.values()], circuit: empty() }
  serialize(pkg)
  return pkg
}
