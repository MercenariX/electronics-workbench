import {
  part,
  wire,
  sheet,
  pinsFor,
  transform,
  type Circuit,
  type End,
  type Part,
  type Sheet,
} from '../model'
import type { Point } from '../geometry'
import type { Key, Translate } from '../../locales/catalog'

type Bend = [number, number]
type Settings = Record<string, number>
const lib = new Map()
// All examples are ordinary editable circuits. Resolve named pins during
// construction so typos cannot silently become detached wires.
export class Diagram {
  readonly c: Circuit = { parts: [], wires: [] }
  readonly parts = new Map<string, Part>()
  readonly pins = new Map<string, Point>()
  constructor(
    readonly title: Key,
    readonly t: Translate,
  ) {}
  place(type: string, id: string, x: number, y: number, props: Partial<Part> = {}) {
    const p = { ...part(type, { x, y }, id), id, ...props }
    if (this.parts.has(id)) throw Error('Duplicate component ' + id)
    this.c.parts.push(p)
    this.parts.set(id, p)
    for (const pin of pinsFor(p, lib)) this.pins.set(id + '.' + pin.id, transform(p, pin))
    return p
  }
  device(type: string, id: string, x: number, y: number, params: Settings = {}, turn = 0, flip = false) {
    return this.place(type, id, x, y, { params, turn, flip })
  }
  point(addr: string) {
    const p = this.pins.get(addr)
    if (!p) throw Error(this.title + ' missing pin ' + addr)
    return p
  }
  connect(a: string, b: string, ...bends: Bend[]) {
    const target = (addr: string): End => {
      this.point(addr)
      const [id, pin] = addr.split('.')
      return { id, pin }
    }
    const w = wire(
      target(a),
      target(b),
      bends.map(([x, y]) => ({ x, y })),
    )
    this.c.wires.push(w)
    return w
  }
  // Use separate elbow columns where a bank of terminals fans out.
  viaX(a: string, b: string, x: number) {
    const u = this.point(a),
      v = this.point(b)
    return u.y === v.y ? this.connect(a, b) : this.connect(a, b, [x, u.y], [x, v.y])
  }
  viaY(a: string, b: string, y: number) {
    const u = this.point(a),
      v = this.point(b)
    return u.x === v.x ? this.connect(a, b) : this.connect(a, b, [u.x, y], [v.x, y])
  }
  bus(a: string, b: string, width = 4, offsetA = 0, offsetB = 0) {
    for (let i = 0; i < width; i++) {
      const first = a + (i + offsetA),
        last = b + (i + offsetB)
      const u = this.point(first),
        v = this.point(last)
      this.viaX(first, last, (u.x + v.x) / 2 + (i - (width - 1) / 2) * 12 * Math.sign(u.y - v.y))
    }
  }
  input(id: string, x: number, y: number, level: 0 | 1 = 0) {
    this.place('input', id, x, y, { level })
    return id + '.Y'
  }
  clock(id: string, x: number, y: number, period = 2) {
    this.place('clock', id, x, y, { period })
    return id + '.Y'
  }
  output(id: string, x: number, y: number, source: string) {
    this.place('output', id, x, y)
    this.connect(source, id + '.A')
  }
  digital(): Sheet {
    return { ...sheet(this.t(this.title), this.c), mode: 'digital' }
  }
  analog(timestep = 1e-5): Sheet {
    return { ...sheet(this.t(this.title), this.c), mode: 'analog', timestep }
  }
}
