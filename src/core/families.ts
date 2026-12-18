import { z } from 'zod'
import type { Definition, Circuit, End, Port, Part } from './model'
import { symbolGeometry } from './symbol'
export const familyKinds = [
  'nandFamily',
  'muxFamily',
  'addFamily',
  'registerFamily',
  'busFamily',
  'decoderFamily',
] as const
export type FamilyKind = (typeof familyKinds)[number]
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
export const familySizes: Record<FamilyKind, number[]> = {
  nandFamily: range(8).slice(1),
  muxFamily: [2, 4, 8, 16, 32],
  addFamily: range(16),
  registerFamily: range(32),
  busFamily: range(32),
  decoderFamily: range(5),
}
export const familySchema = z
  .strictObject({ kind: z.enum(familyKinds), size: z.int() })
  .refine((f) => familySizes[f.kind].includes(f.size))
export type Family = z.infer<typeof familySchema>
type Representation = { circuit: Circuit; ports: Port[] }
// A finite set of declarative templates is safe to regenerate from files.
// No supplied scripts are executed. Stable names are also the public IDs.
const cache = new Map<string, Representation>()
export function generateFamily(kind: FamilyKind, n: number): Representation {
  if (!familySizes[kind]?.includes(n)) throw Error('badRange')
  const token = kind + '/' + n
  const existing = cache.get(token)
  if (existing) return existing
  const c: Circuit = { parts: [], wires: [] }
  const ins: Port[] = [],
    outs: Port[] = []
  function node(type: string, id: string, x: number, y: number, params?: Part['params']) {
    c.parts.push({
      type,
      id,
      x,
      y,
      label: '',
      ref: id,
      turn: 0,
      flip: false,
      level: 0,
      period: 2,
      w: 300,
      h: 180,
      ...(params ? { params } : {}),
    })
    return (pin: string): End => ({ id, pin })
  }
  function join(a: End, b: End, x?: number) {
    const find = (id: string) => c.parts.find((p) => p.id === id)!
    const via =
      x == null
        ? []
        : [
            { x, y: find(a.id).y },
            { x, y: find(b.id).y },
          ]
    c.wires.push({ id: 'w' + c.wires.length, a, b, label: '', via })
  }
  function input(name: string, x: number, y: number) {
    const target = node('input', name, x, y)('Y')
    ins.push({ id: name, name, dir: 'in', target })
    return target
  }
  function output(name: string, x: number, y: number, signal: End) {
    const target = node('output', name, x, y)('A')
    outs.push({ id: name, name, dir: 'out', target })
    join(signal, target)
  }
  const center = (i: number, count = n) => i - (count - 1) / 2
  if (kind === 'nandFamily') {
    const gate = node('nand', 'NAND', 0, 0, { inputs: n })
    for (let i = 0; i < n; i++)
      join(input('D' + i, -220, center(i) * 90), gate(String.fromCharCode(65 + i)))
    output('Y', 220, 0, gate('Y'))
  } else if (kind === 'muxFamily') {
    let signals = Array.from({ length: n }, (_, i) => input('D' + i, -260, center(i) * 110))
    let stage = 0
    while (signals.length > 1) {
      const x = stage * 260
      const selector = input('S' + stage, x, (-n / 2 - 1) * 110)
      const next: End[] = []
      for (let i = 0; i < signals.length; i += 2) {
        const y = center(i + 0.5, signals.length) * 110 * 2 ** stage
        const mux = node('mux', 'M' + stage + '_' + i / 2, x, y)
        join(signals[i], mux('A'))
        join(signals[i + 1], mux('B'))
        join(selector, mux('S'), x - 91)
        next.push(mux('Y'))
      }
      signals = next
      stage++
    }
    output('Y', stage * 260, 0, signals[0])
  } else if (kind === 'addFamily') {
    let carry = input('Cin', -285, center(0) * 240 - 157)
    for (let i = 0; i < n; i++) {
      const y = center(i) * 240,
        fa = node('adder', 'FA' + i, 0, y)
      join(input('A' + i, -285, y - 65), fa('A'))
      join(input('B' + i, -285, y + 33), fa('B'))
      join(carry, fa('Cin'), -100)
      output('S' + i, 250, y - 30, fa('S'))
      carry = fa('C')
    }
    output('Cout', 250, center(n - 1) * 240 + 80, carry)
  } else if (kind === 'decoderFamily') {
    const count = 2 ** n
    const signals = Array.from({ length: n }, (_, i) => {
      const y = center(i) * 150
      const high = input('A' + i, -470, y),
        inv = node('not', 'INV' + i, -265, y)
      join(high, inv('A'))
      return [inv('Y'), high]
    })
    for (let i = 0; i < count; i++) {
      const y = center(i, count) * Math.max(135, n * 30 + 90)
      let signal = signals[0][i & 1]
      if (n > 1) {
        const gate = node('and', 'AND' + i, 60, y, { inputs: n })
        for (let j = 0; j < n; j++)
          join(
            signals[j][(i >> j) & 1],
            gate(String.fromCharCode(65 + j)),
            -170 + 24 * j + 10 * ((i >> j) & 1),
          )
        signal = gate('Y')
      }
      output('Y' + i, 300, y, signal)
    }
  } else {
    const clk = kind === 'registerFamily' ? input('CLK', -265, center(0) * 135 - 115) : undefined
    for (let i = 0; i < n; i++) {
      const y = center(i) * 135
      const bit = node(clk ? 'dff' : 'buf', 'BIT' + i, 0, y)
      join(input('D' + i, -265, y), bit(clk ? 'D' : 'A'))
      if (clk) join(clk, bit('CLK'), -103)
      output('Q' + i, 234, y, bit(clk ? 'Q' : 'Y'))
    }
  }
  const result = { circuit: c, ports: [...ins, ...outs] }
  cache.set(token, result)
  return result
}
const resolved = new WeakMap<Definition, Map<number, Definition>>()
export function familyView(d: Definition | undefined, p: Pick<Part, 'count'>): Definition | undefined {
  if (!d?.family || p.count == null || p.count === d.family.size) return d
  const n = p.count
  const saved = resolved.get(d) ?? new Map<number, Definition>()
  const cached = saved.get(n)
  if (cached) return cached
  const result = { ...d, ...generateFamily(d.family.kind, n), family: { kind: d.family.kind, size: n } }
  saved.set(n, result)
  resolved.set(d, saved)
  return result
}
export function fitsFamily(d: Definition, n: number) {
  if (!d.family || !familySizes[d.family.kind].includes(n)) return false
  return !d.symbol || symbolGeometry(d.symbol, generateFamily(d.family.kind, n).ports).valid
}
// Reject a template whose serialized default no longer represents its declared function.
export function validFamily(d: Definition) {
  if (!d.family) return true
  if (d.kind || d.useTable || d.tableOnly || d.rules || d.bindings?.length) return false
  const { circuit, ports } = generateFamily(d.family.kind, d.family.size)
  const equal = (a: unknown, b: unknown): boolean => {
    if (a === b) return true
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
    const x = a as Record<string, unknown>,
      y = b as Record<string, unknown>
    const keys = new Set([...Object.keys(x), ...Object.keys(y)])
    return [...keys].every((k) => equal(x[k], y[k]))
  }
  return equal(ports, d.ports) && equal(circuit, d.circuit)
}
