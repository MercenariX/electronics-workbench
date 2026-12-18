import { type Circuit, type Lib, type Part } from '../core/model'
import { params, tuned, parasitics, caps, coils, sourceI, sourceV } from '../core/devices'
import { solenoidAdmittance } from './solenoid'
import { linear, solveNetwork } from './analog'
import { differentReferences, electricalGraph, type Network } from './netlist'

export function operatingPoint(c: Circuit, l: Lib) {
  const network = electricalGraph(c, l)
  if (network.parts.some((p) => ['sampleHold', 'scr', 'triac'].includes(p.type))) throw Error('noBias')
  let jacobian: number[][] = []
  const result = solveNetwork(network, 0, Infinity, undefined, (m) => {
    jacobian = m
  })
  return { network, result, jacobian }
}
export type Bias = ReturnType<typeof operatingPoint>
export type SpectrumPoint = { hz: number; gain: number; phase: number; real: number; imag: number }
type Pair = [number, number]
const reciprocal = ([a, b]: Pair): Pair => [a / (a * a + b * b), -b / (a * a + b * b)]
const multiply = ([a, b]: Pair, [c, d]: Pair): Pair => [a * c - b * d, b * c + a * d]
const terminal = (g: Network, p: Part, k: string) => g.index.get(p.id + '.' + k) ?? -1
// Start with the converged DC Jacobian and replace only the reactive branches.
// The 2×2 real block representation of a+jb is [[a,-b],[b,a]].
function phasor(bias: Bias, source: Part, output: Pair, hz: number): SpectrumPoint {
  const { network: g, jacobian } = bias,
    { n } = g
  const A = Array.from({ length: 2 * n }, (_, i) =>
    Array.from({ length: 2 * n }, (_, j) => (i < n === j < n ? jacobian[i % n][j % n] : 0)),
  )
  const b = Array(2 * n).fill(0) as number[]
  const omega = 2 * Math.PI * hz
  function stamp(a: Pair, c: Pair, [re, im]: Pair) {
    for (const [i, si] of a.entries())
      for (const [j, sj] of c.entries()) {
        if (si < 0 || sj < 0) continue
        const sign = i === j ? 1 : -1
        A[si][sj] += sign * re
        A[si + n][sj + n] += sign * re
        A[si][sj + n] -= sign * im
        A[si + n][sj] += sign * im
      }
  }
  for (const p of g.parts) {
    const pair = (a = 'P', b = 'N'): Pair => [terminal(g, p, a), terminal(g, p, b)]
    const k = (s: string) => params(p, s),
      main = pair()
    if (p === source) {
      const drive = sourceI.includes(p.type) ? 1 : 1 / k('impedance')
      if (main[0] >= 0) b[main[0]] += drive
      if (main[1] >= 0) b[main[1]] -= drive
    }
    if (p.params?.ctrlCap || p.params?.reverseCap)
      for (const { a, b, cap } of parasitics(p)) {
        const axis = pair(a, b)
        stamp(axis, axis, [0, omega * cap])
      }
    if (caps.includes(p.type)) {
      const cap = tuned(p, 'capacitance') * (1 + k('tempco') * 1e-6 * (k('temp') - 25))
      stamp(main, main, reciprocal([k('esr'), -1 / (omega * cap)]))
    } else if (p.type === 'motor') {
      const r = k('series'),
        drag = k('rotorDrag'),
        K2 = k('motorConstant') ** 2,
        [mr, mi] = reciprocal([drag, omega * k('rotorInertia')]),
        y = reciprocal([r + K2 * mr, omega * tuned(p, 'inductance') + K2 * mi])
      stamp(main, main, [y[0] - 1 / (r + K2 / drag), y[1]])
    } else if (p.type === 'solenoid') {
      const dc = bias.result.readings.get(p.id)!
      const [yr, yi] = solenoidAdmittance(p, omega, dc.i, dc.displacement!)
      stamp(main, main, [yr - 1 / k('series'), yi])
    } else if (coils.includes(p.type) && !k('activeBuzzer')) {
      const r = k('series'),
        y = reciprocal([r, omega * tuned(p, 'inductance')])
      stamp(main, main, [y[0] - 1 / r, y[1]])
    } else if (['transformer', 'coupled'].includes(p.type)) {
      const r = k('series'),
        a = omega * k('inductance'),
        d = omega * k('secondary'),
        m = k('coupling') * Math.sqrt(a * d)
      const inv = reciprocal([r * r - a * d + m * m, r * (a + d)]),
        other = pair('S', 'T')
      const primary = multiply([r, d], inv),
        secondary = multiply([r, a], inv),
        cross = multiply([0, -m], inv)
      stamp(main, main, [primary[0] - 1 / r, primary[1]])
      stamp(other, other, [secondary[0] - 1 / r, secondary[1]])
      stamp(main, other, cross)
      stamp(other, main, cross)
    }
  }
  const solved = linear(A, b)
  const v = (i: number, offset = 0) => (i < 0 ? 0 : solved[i + offset])
  const real = v(output[0]) - v(output[1]),
    imag = v(output[0], n) - v(output[1], n)
  return {
    hz,
    gain: Math.hypot(real, imag),
    phase: (Math.atan2(imag, real) * 180) / Math.PI,
    real,
    imag,
  }
}
export function frequencyPoint(
  bias: Bias,
  drive: string,
  positive: string,
  negative: string,
  hz: number,
) {
  const g = bias.network
  if (g.n > 64) throw Error('complex')
  if (!Number.isFinite(hz) || hz < 1e-6 || hz > 1e12) throw Error('badRange')
  const source = g.parts.find((p) => p.id === drive && sourceV.includes(p.type))
  const a = g.index.get(positive),
    b = g.index.get(negative)
  if (!source || a == null || b == null) throw Error('needSweep')
  if (differentReferences(g, positive, negative)) throw Error('differentReference')
  if (a === b) throw Error('sameNode')
  return phasor(bias, source, [a, b], hz)
}
export function acSweep(
  bias: Bias,
  drive: string,
  positive: string,
  negative: string,
  lo: number,
  hi: number,
  count = 121,
) {
  const g = bias.network
  if (g.n > 64 || count > 481) throw Error('complex')
  if (
    !Number.isInteger(count) ||
    count < 2 ||
    lo < 1e-6 ||
    hi > 1e12 ||
    lo >= hi ||
    !Number.isFinite(lo + hi)
  )
    throw Error('badRange')
  const source = g.parts.find((p) => p.id === drive && [...sourceI, ...sourceV].includes(p.type))
  const a = g.index.get(positive),
    b = g.index.get(negative)
  if (!source || a == null || b == null) throw Error('needSweep')
  if (differentReferences(g, positive, negative)) throw Error('differentReference')
  if (a === b) throw Error('sameNode')
  return Array.from({ length: count }, (_, i) =>
    phasor(bias, source, [a, b], lo * (hi / lo) ** (i / (count - 1))),
  )
}
