import { buildExample } from './circuits'
import { part, wire, type Definition, type End, type Port } from './model'
import type { Translate } from '../locales/catalog'

export const drawBlocks = [
  'draw-sr',
  'draw-gated-sr',
  'draw-master',
  'draw-jk',
  'draw-half-adder',
  'draw-sipo4',
  'draw-piso4',
  'draw-load-count4',
  'draw-74157',
  'draw-74158',
] as const
export type DrawBlock = (typeof drawBlocks)[number]
export const isDrawBlock = (type: string): type is DrawBlock => drawBlocks.some((id) => id === type)

export function drawDefinition(type: DrawBlock, t: Translate): Definition {
  if (type === 'draw-sr' || type === 'draw-gated-sr' || type === 'draw-master') {
    const example =
      type === 'draw-sr' ? 'srExample' : type === 'draw-master' ? 'masterExample' : 'clockedSrExample'
    const { circuit } = buildExample(example, t)
    const ports: Port[] = []
    for (const dir of ['in', 'out'] as const) {
      for (const p of circuit.parts) {
        if (p.type === 'clock') p.type = 'input'
        if (p.type !== (dir === 'in' ? 'input' : 'output')) continue
        const name = type === 'draw-sr' && dir === 'in' ? p.id + 'n' : p.id
        ports.push({ id: name, name, dir, target: { id: p.id, pin: dir === 'in' ? 'Y' : 'A' } })
      }
    }
    return { id: type, name: t(type), version: 1, description: '', circuit, ports }
  }
  const circuit: Definition['circuit'] = { parts: [], wires: [] }
  const ports: Port[] = []
  const node = (type: string, ref: string, x: number, y: number) => {
    const p = part(type, { x, y }, ref)
    circuit.parts.push(p)
    return (pin: string): End => ({ id: p.id, pin })
  }
  const join = (a: End, b: End, via?: { x: number; y: number }[]) => {
    circuit.wires.push(wire(a, b, via))
  }
  const input = (name: string, x: number, y: number) => {
    const target = node('input', name, x, y)('Y')
    ports.push({ id: name, name, dir: 'in', target })
    return target
  }
  const output = (name: string, x: number, y: number, signal: End) => {
    const target = node('output', name, x, y)('A')
    ports.push({ id: name, name, dir: 'out', target })
    join(signal, target)
  }
  if (type === 'draw-jk') {
    const j = input('J', -450, -155)
    const k = input('K', -450, -20)
    const clk = input('CLK', -450, 150)
    const invK = node('not', 'U1', -235, -20)
    const select = node('mux', 'U2', 0, -35)
    const invClk = node('not', 'U3', 0, 150)
    const latch = node('dff', 'U4', 220, 0)
    const invQ = node('not', 'U5', 430, 100)
    join(j, select('A'), [
      { x: -120, y: -155 },
      { x: -120, y: -65 },
    ])
    join(k, invK('A'))
    join(invK('Y'), select('B'))
    join(clk, invClk('A'))
    join(select('Y'), latch('D'))
    join(invClk('Y'), latch('CLK'), [
      { x: 115, y: 150 },
      { x: 115, y: 15 },
    ])
    join(latch('Q'), select('S'), [
      { x: 330, y: 0 },
      { x: 330, y: 65 },
      { x: -115, y: 65 },
      { x: -115, y: -5 },
    ])
    join(latch('Q'), invQ('A'), [
      { x: 335, y: 0 },
      { x: 335, y: 100 },
    ])
    output('Q', 630, 0, latch('Q'))
    output('Qbar', 630, 100, invQ('Y'))
  } else if (type === 'draw-74157' || type === 'draw-74158') {
    const select = input('SEL', -570, -125)
    const disabled = input('Gbar', -570, -30)
    const enabled = node('not', 'U1', -300, -70)
    join(disabled, enabled('A'))
    for (let i = 0; i < 4; i++) {
      const y = 120 + 200 * i
      const a = input('A' + i, -570, y)
      const b = input('B' + i, -570, y + 85)
      const mux = node('mux', 'M' + i, -150, y)
      const clamp = node('and', 'G' + i, 80, y)
      join(a, mux('A'))
      join(b, mux('B'))
      join(select, mux('S'))
      join(mux('Y'), clamp('A'))
      join(enabled('Y'), clamp('B'))
      let result = clamp('Y')
      if (type === 'draw-74158') {
        const inv = node('not', 'I' + i, 260, y)
        join(result, inv('A'))
        result = inv('Y')
      }
      output('Y' + i, 470, y, result)
    }
  } else if (type === 'draw-sipo4' || type === 'draw-piso4' || type === 'draw-load-count4') {
    const counter = type === 'draw-load-count4'
    const parallel = type === 'draw-piso4'
    const clk = input('CLK', -700, -290)
    const load = counter || parallel ? input('LOAD', -700, -195) : undefined
    const enable = counter ? input('EN', -700, -100) : undefined
    const serial = counter ? undefined : input('SIN', -700, -100)
    const stages = Array.from({ length: 4 }, (_, i) => node('dff', 'FF' + i, 320, i * 180))
    let carry = enable
    for (let i = 0; i < 4; i++) {
      const y = i * 180
      const stage = stages[i]
      const q = stage('Q')
      let next: End
      if (counter) {
        const toggle = node('xor', 'X' + i, -140, y)
        join(q, toggle('A'))
        join(carry!, toggle('B'))
        if (i < 3) {
          const gate = node('and', 'G' + i, -375, y + 65)
          join(q, gate('A'))
          join(carry!, gate('B'))
          carry = gate('Y')
        }
        next = toggle('Y')
      } else {
        next = i === 0 ? serial! : stages[i - 1]('Q')
      }
      if (load) {
        const d = input('D' + i, -700, y)
        const mux = node('mux', 'M' + i, 70, y)
        join(next, mux('A'))
        join(d, mux('B'))
        join(load, mux('S'))
        next = mux('Y')
      }
      join(next, stage('D'))
      join(clk, stage('CLK'))
      if (!parallel) output('Q' + i, 570, y, q)
    }
    if (parallel) output('SOUT', 570, 540, stages[3]('Q'))
  } else {
    const a = input('A', -300, -110)
    const b = input('B', -300, 110)
    const sum = node('xor', 'U1', 0, -110)
    const carry = node('and', 'U2', 0, 110)
    join(a, sum('A'))
    join(b, sum('B'))
    join(a, carry('A'))
    join(b, carry('B'))
    output('S', 250, -110, sum('Y'))
    output('C', 250, 110, carry('Y'))
  }
  return { id: type, version: 1, name: t(type), description: '', circuit, ports }
}
