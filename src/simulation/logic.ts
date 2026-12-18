import type { Part } from '../core/model'
import { multi, params } from '../core/devices'
import type { Rules } from '../core/variants'
import type { Bit } from './digital'
export const invert = (v: Bit): Bit => (v === '0' ? '1' : v === '1' ? '0' : 'X')
export const vector = (n: number, width: number): Bit[] =>
  Array.from({ length: width }, (_, i) => ((n >> i) & 1 ? '1' : '0'))
export const numberOf = (a: Bit[]) =>
  a.some((b) => b !== '1' && b !== '0') ? NaN : a.reduce((sum, b, i) => sum + (+b << i), 0)
export function table(r: Rules, data: Bit[]): Bit[] {
  const hit = r.find((row) => [...row.when].every((b, i) => b === '-' || data[i] === b))
  return [...(hit?.then ?? 'X'.repeat(r[0].then.length))] as Bit[]
}
export function combinational(p: Part, a: Bit[], fallback: (t: string, d: Bit[]) => Bit[]): Bit[] {
  if (p.rules) return table(p.rules, a)
  const t = p.type,
    inv = params(p, 'inverted')
  const data = inv ? a.map((b, i) => ((inv >> i) & 1 ? invert(b) : b)) : a
  const [x, y] = data
  let result: Bit[]
  if (multi.includes(t)) {
    const unknown = data.some((v) => v === 'X' || v === 'Z')
    let v: Bit = t.includes('xor')
      ? unknown
        ? 'X'
        : data.filter((b) => b === '1').length % 2
          ? '1'
          : '0'
      : t.includes('and')
        ? data.includes('0')
          ? '0'
          : unknown
            ? 'X'
            : '1'
        : data.includes('1')
          ? '1'
          : unknown
            ? 'X'
            : '0'
    if (['nand', 'nor', 'xnor'].includes(t)) v = invert(v)
    result = [v]
  } else if (t === 'schmitt') result = [x === 'Z' ? 'X' : x]
  else if (t === 'demux') result = y === '0' ? [x, '0'] : y === '1' ? ['0', x] : ['X', 'X']
  else if (t === 'decode2')
    result = Number.isNaN(numberOf(data)) ? Array(4).fill('X') : vector(1 << numberOf(data), 4)
  else if (t === 'encode4')
    result = Number.isNaN(numberOf(data))
      ? ['X', 'X', 'X']
      : [...vector(Math.max(0, data.lastIndexOf('1')), 2), data.includes('1') ? '1' : '0']
  else if (t === 'compare')
    result = Number.isNaN(numberOf(data))
      ? ['X', 'X', 'X']
      : [x < y ? '1' : '0', x === y ? '1' : '0', x > y ? '1' : '0']
  else if (t === 'program16')
    result = Number.isNaN(numberOf(data))
      ? Array(8).fill('X')
      : vector(params(p, 'word' + numberOf(data)), 8)
  else if (t === 'hexDecoder')
    result = Number.isNaN(numberOf(data)) ? Array(7).fill('X') : vector(decodeHex(data).mask, 7)
  else if (t === 'split8') result = data.map((v) => (v === 'Z' ? 'X' : v))
  else if (t === 'transceiver4') {
    const dir = data[8],
      off = data[9]
    const side = (d: Bit, i: number): Bit[] =>
      off === '1' || (dir !== d && ['0', '1'].includes(dir))
        ? Array(4).fill('Z')
        : off === '0' && dir === d
          ? data.slice(i, i + 4).map((v) => (v === 'Z' ? 'X' : v))
          : Array(4).fill('X')
    result = [...side('0', 4), ...side('1', 0)]
  } else if (t === 'rom4')
    result = Number.isNaN(numberOf(data))
      ? Array(4).fill('X')
      : vector(params(p, 'word' + numberOf(data)), 4)
  else result = fallback(t, data)
  return params(p, 'flipOut') ? result.map(invert) : result
}

// Segment order a,b,c,d,e,f,g from LSB. Hex b and d are lower case.
const segments = [
  0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71,
]
export function decodeHex(bits: Bit[]) {
  const d = numberOf(bits)
  if (!Number.isInteger(d) || bits.length !== 4)
    return { mask: 0, label: bits.includes('X') ? 'X' : 'Z' }
  return { mask: segments[d], label: d.toString(16).toUpperCase() }
}
