import { type Circuit, type Part, type Lib } from '../core/model'
import {
  params,
  tuned,
  parasitics,
  sourceI,
  sourceV,
  ac,
  diodes,
  caps,
  coils,
  bipolar,
  fet,
  metering,
} from '../core/devices'
import { differentReferences, electricalGraph, type Network } from './netlist'
import { solenoid } from './solenoid'
import { wave } from './wave'
import { contactPoles, contactSwitches, throwClosed } from '../core/contactSwitch'
import { stampTimer555, timer555Pins } from './timer555'
export type Electrical = {
  v: number
  i: number
  p: number
  heat: number
  watts?: number
  ohms?: number
  over?: boolean
  angularSpeed?: number
  torque?: number
  backEmf?: number
  displacement?: number
  plungerSpeed?: number
  inductance?: number
  battery?: { capacity: number; remaining: number; dischargeAmps: number }
  force?: number
}
export type AnalogState = {
  memory: Map<string, number>
  nodes: Map<string, number>
  readings: Map<string, Electrical>
  flow: Map<string, number>
  pinCurrents?: Map<string, number>
  localVoltageReferences?: ReadonlyMap<string, string>
  undefinedVoltage?: ReadonlySet<string>
}
export function linear(A: number[][], b: number[]) {
  const n = b.length
  for (let k = 0; k < n; k++) {
    let best = k
    for (let j = k + 1; j < n; j++) if (Math.abs(A[j][k]) > Math.abs(A[best][k])) best = j
    if (Math.abs(A[best][k]) < 1e-16) throw Error('singular')
    ;[A[k], A[best]] = [A[best], A[k]]
    ;[b[k], b[best]] = [b[best], b[k]]
    for (let j = k + 1; j < n; j++) {
      const f = A[j][k] / A[k][k]
      if (!f) continue
      for (let i = k + 1; i < n; i++) A[j][i] -= f * A[k][i]
      b[j] -= f * b[k]
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    for (let i = k + 1; i < n; i++) b[k] -= A[k][i] * b[i]
    b[k] /= A[k][k]
    if (!Number.isFinite(b[k])) throw Error('singular')
  }
  return b
}
export function analog(c: Circuit, l: Lib, time: number, dt: number, prev?: AnalogState): AnalogState {
  return solveNetwork(electricalGraph(c, l), time, dt, prev)
}
export function solveNetwork(
  graph: Network,
  time: number,
  dt: number,
  prev?: AnalogState,
  capture?: (jacobian: number[][]) => void,
  chargeDt = 0,
): AnalogState {
  const { parts, currentPlan, index, n, boundaries } = graph
  const dc = dt === Infinity
  if (!(dt > 0)) throw Error('badRange')
  const meters = parts.filter((p) => p.type === 'ohmmeter')
  if (
    meters.length &&
    (meters.length > 1 ||
      parts.some(
        (p) =>
          ![
            'junction',
            'ground',
            'resistor',
            'rheostat',
            'ntc',
            'ldr',
            'pot',
            'switcher',
            ...contactSwitches,
            'button',
            'ohmmeter',
          ].includes(p.type),
      ))
  )
    throw Error('ohmError')
  const idx = (p: Part, pin: string) => index.get(p.id + '.' + pin) ?? -1
  const state = new Map<string, number>(),
    readings = new Map<string, Electrical>(),
    currents = new Map<string, number>()
  let x = Array(n).fill(0) as number[]
  for (const [k, i] of index) if (i >= 0) x[i] = prev?.nodes.get(k) ?? 0
  let converged = false
  for (let iteration = 0; iteration <= 64; iteration++) {
    const A = Array.from({ length: n }, () => Array(n).fill(0) as number[]),
      b = Array(n).fill(0) as number[]
    currents.clear()
    for (const p of parts) {
      const t = p.type,
        k = (a: string) => {
          const n = params(p, a)
          if (p.params?.junctionSlope && (a === 'threshold' || a === 'forward')) {
            const m = n + params(p, 'junctionSlope') * (params(p, 'temp') - 25)
            if (m <= 0 && t !== 'jfet') throw Error('badRange')
            return m
          }
          return n
        },
        v = (a: string) => x[idx(p, a)] ?? 0
      const diff = (a: string, h: string) => v(a) - v(h)
      // Positive branch current leaves a for h. Each controlled term stamps two KCL rows.
      function stamp(
        a: string,
        h: string,
        g: number,
        ic = 0,
        controls: [string, string, number][] = [],
      ) {
        const left = idx(p, a),
          right = idx(p, h)
        let amps = ic
        for (const [u, w, f] of [[a, h, g], ...controls] as [string, string, number][]) {
          amps += diff(u, w) * f
          const j = idx(p, u),
            z = idx(p, w)
          if (left >= 0) {
            if (j >= 0) A[left][j] += f
            if (z >= 0) A[left][z] -= f
          }
          if (right >= 0) {
            if (j >= 0) A[right][j] -= f
            if (z >= 0) A[right][z] += f
          }
        }
        if (left >= 0) b[left] -= ic
        if (right >= 0) b[right] += ic
        const L = p.id + '.' + a,
          R = p.id + '.' + h
        currents.set(L, (currents.get(L) ?? 0) + amps)
        currents.set(R, (currents.get(R) ?? 0) - amps)
        return amps
      }
      let V = graph.undefinedMeters.has(p.id) ? NaN : diff('P', 'N'),
        i = 0,
        power: number | undefined,
        heat: number | undefined,
        over = false,
        watts: number | undefined,
        mechanical: Partial<Electrical> | undefined,
        battery: Electrical['battery']
      const U = diff('CP', 'CN'),
        old = (s = '', init = 0) => prev?.memory.get(p.id + s) ?? init
      if (t === 'ground' || t === 'junction') continue
      if (t === 'input') {
        // The one-pin source has an implicit ground return, like a voltage rail.
        // Bound the ideal-source limit to keep nodal equations well conditioned.
        const r = Math.max(0.01, k('driverR'))
        V = v('Y')
        i = stamp('Y', 'N', 1 / r, -k(p.level ? 'vHigh' : 'vLow') / r)
        heat = i * i * r
      } else if (t === 'output') {
        V = v('A')
        heat = 0
      } else if (t === 'ohmmeter') {
        i = stamp('P', 'N', 0, -k('testCurrent'))
        heat = 0
      } else if (t === 'timer555') {
        const prior = (pin: string) => prev?.nodes.get(p.id + '.' + pin) ?? 0
        const model = stampTimer555(
          !!old('@timerLatch'),
          dc ? diff : (a, b) => prior(a) - prior(b),
          stamp,
        )
        state.set(p.id + '@timerLatch', Number(model.high))
        V = diff('OUT', 'GND')
        i = model.outputCurrent
        power = timer555Pins.reduce(
          (watts, pin) => watts + diff(pin, 'GND') * (currents.get(p.id + '.' + pin) ?? 0),
          0,
        )
      } else if (t === 'sampleHold') {
        V = diff('OUT', 'G')
        const g = 1 / k('impedance'),
          track = diff('CLK', 'G') >= k('threshold'),
          held = old('', k('initialV'))
        i = track ? stamp('OUT', 'G', g, 0, [['IN', 'G', -g]]) : stamp('OUT', 'G', g, -g * held)
        state.set(p.id, track ? diff('IN', 'G') : held)
        heat = (i * i) / g
      } else if (t === 'currentLimit') {
        const r = k('onR'),
          limit = k('setCurrent')
        i = V > limit * r ? stamp('P', 'N', 1e-10, limit) : stamp('P', 'N', 1 / r)
      } else if (t === 'scr' || t === 'triac') {
        const both = t === 'triac',
          gate = diff('G', 'N')
        const on =
          (both || V > 0) &&
          ((both ? Math.abs(gate) : gate) >= k('threshold') || old() * Math.sign(V) >= k('holdA'))
        i = stamp('P', 'N', on ? 1 / k('onR') : 1e-10)
        state.set(p.id, i)
      } else if (t === 'logicDrive') {
        const r = k('impedance')
        i = stamp('P', 'N', 1 / r, -k(p.level ? 'vHigh' : 'vLow') / r)
        heat = i * i * r
      } else if (t === 'logicSense') {
        heat = 0
      } else if (t === 'battery' && k('batteryCapacity') > 0) {
        const capacity = k('batteryCapacity')
        const openVoltage = k('dc')
        const charge = Math.min(
          capacity,
          old(':batteryRemaining', (capacity * k('batteryInitialCharge')) / 100),
        )
        // A depleted battery no longer sources current; a small leakage path
        // keeps otherwise isolated terminals numerically well conditioned.
        const r = charge > 0 ? k('impedance') : Math.max(1e12, k('impedance'))
        i = stamp('P', 'N', 1 / r, charge > 0 ? -openVoltage / r : 0)
        heat = i * i * r
        // Current entering P is positive. The model discharges only, and
        // derives each Newton estimate from the same last accepted state.
        const dischargeAmps = charge > 0 ? Math.max(0, -i * Math.sign(openVoltage)) : 0
        const left = charge - (dischargeAmps * chargeDt) / 3.6
        const remaining = left > 8 * Number.EPSILON * capacity ? left : 0
        state.set(p.id + ':batteryRemaining', remaining)
        battery = { capacity, remaining, dischargeAmps }
      } else if (sourceV.includes(t) || sourceI.includes(t)) {
        const y = ac.includes(t)
            ? dc
              ? k('offset') + (k('wave') === 6 ? k('amplitude') : 0)
              : wave(p, time)
            : k('dc'),
          r = k('impedance')
        i = stamp('P', 'N', 1 / r, sourceV.includes(t) ? -y / r : -y)
        heat = sourceV.includes(t) ? i * i * r : (V * V) / r
      } else if (t === 'pot') {
        const ratio = k('wiper') / 100,
          r = k('resistance')
        i = stamp('P', 'W', 1 / (r * ratio))
        const j = stamp('W', 'N', 1 / (r * (1 - ratio)))
        power = i * diff('P', 'W') + j * diff('W', 'N')
      } else if (['resistor', 'rheostat', 'ntc', 'ldr'].includes(t)) {
        let r = k('resistance')
        if (t === 'ntc') r *= Math.exp(k('beta') * (1 / (k('temp') + 273.15) - 1 / 298.15))
        if (t === 'resistor')
          r *= (1 + k('tempco') * 1e-6 * (k('temp') - 25)) * (1 + (k('tolerance') * k('corner')) / 1e4)
        if (t === 'ldr') r *= Math.pow(10 / k('lux'), k('gamma'))
        if (t === 'rheostat') r *= k('wiper') / 100
        if (!(r > 0 && Number.isFinite(r))) throw Error('badRange')
        i = stamp('P', 'N', 1 / r)
        over = t === 'resistor' && V * i > k('maxPower')
      } else if (caps.includes(t)) {
        const capacitance = tuned(p, 'capacitance') * (1 + k('tempco') * 1e-6 * (k('temp') - 25))
        if (!(capacitance > 0 && Number.isFinite(capacitance))) throw Error('badRange')
        const g = 1 / (k('esr') + dt / capacitance)
        // Charge is the conserved state when the temperature changes capacitance.
        const initial = old('@charge', capacitance * k('initialV')) / capacitance
        const j = stamp('P', 'N', g, -g * initial)
        i = j + stamp('P', 'N', 1 / k('leakage'))
        state.set(p.id, V - j * k('esr'))
        state.set(p.id + '@charge', capacitance * (V - j * k('esr')))
        heat = j * j * k('esr') + (V * V) / k('leakage')
        over = Math.abs(V) > k('rating') || (t === 'polar' && V < 0)
      } else if (t === 'buzzer' && k('activeBuzzer')) {
        i = stamp('P', 'N', 1 / k('activeR'))
      } else if (t === 'motor') {
        // Backward Euler, eliminating the rotor unknown from the winding
        // stamp: T = K*i, e = K*ω. The same SI constant conserves port power.
        const L = tuned(p, 'inductance'),
          J = k('rotorInertia') / dt,
          K = k('motorConstant'),
          drag = J + k('rotorDrag'),
          bias = J * old('@rotorSpeed') - k('loadTorque'),
          resistance = k('series') + L / dt + (K * K) / drag,
          history = old('@flux', L * old()) / dt - k('backEmf') - (K * bias) / drag
        i = stamp('P', 'N', 1 / resistance, history / resistance)
        const angularSpeed = (bias + K * i) / drag
        state.set(p.id, i)
        state.set(p.id + '@flux', i * L)
        state.set(p.id + '@rotorSpeed', angularSpeed)
        mechanical = { angularSpeed, torque: K * i, backEmf: k('backEmf') + K * angularSpeed }
        heat = i * i * k('series')
      } else if (t === 'solenoid') {
        const winding = solenoid(p, V, dt, old)
        i = stamp('P', 'N', winding.conductance, winding.i - winding.conductance * V)
        mechanical = winding.mechanical
        state.set(p.id, i)
        state.set(p.id + '@flux', winding.flux)
        state.set(p.id + '@stroke', mechanical.displacement!)
        state.set(p.id + '@plungerSpeed', mechanical.plungerSpeed!)
        heat = i * i * k('series')
      } else if (coils.includes(t)) {
        const L = tuned(p, 'inductance'),
          r = L / dt
        const prior = old('@flux', L * old())
        i = stamp('P', 'N', 1 / (r + k('series')), prior / dt / (r + k('series')))
        state.set(p.id + '@flux', i * L)
        state.set(p.id, i)
        heat = i * i * k('series')
      } else if (t === 'coupled' || t === 'transformer') {
        const a = k('inductance') / dt,
          d = k('secondary') / dt,
          m = k('coupling') * Math.sqrt(a * d),
          r = k('series')
        const det = (a + r) * (d + r) - m * m,
          u = a * old() + m * old('@secondary'),
          w = m * old() + d * old('@secondary')
        i = stamp('P', 'N', (d + r) / det, ((d + r) * u - m * w) / det, [['S', 'T', -m / det]])
        const j = stamp('S', 'T', (a + r) / det, ((a + r) * w - m * u) / det, [['P', 'N', -m / det]])
        state.set(p.id, i)
        state.set(p.id + '@secondary', j)
        power = V * i + diff('S', 'T') * j
        heat = (i * i + j * j) * r
      } else if (diodes.includes(t)) {
        const knee =
          V > k('forward') ? k('forward') : t === 'zener' && V < -k('breakdown') ? -k('breakdown') : null
        i = stamp('P', 'N', knee === null ? 1e-10 : 1 / k('onR'), -(knee ?? 0) / k('onR') - k('photo'))
      } else if (bipolar.includes(t)) {
        const sign = t === 'npn' ? 1 : -1,
          active = sign * diff('B', 'E') > k('forward')
        const ib = stamp(
          'B',
          'E',
          active ? 1 / k('onR') : 1e-10,
          active ? (-sign * k('forward')) / k('onR') : 0,
        )
        V = diff('C', 'E')
        if (active && sign * ib * k('gain') > (sign * V) / k('onR')) i = stamp('C', 'E', 1 / k('onR'))
        else
          i = stamp(
            'C',
            'E',
            1 / k('offR'),
            active ? (-sign * k('gain') * k('forward')) / k('onR') : 0,
            [['B', 'E', active ? k('gain') / k('onR') : 0]],
          )
        power = V * i + ib * diff('B', 'E')
      } else if (fet.includes(t)) {
        // Smooth threshold switch. Include the gate derivative in the Newton Jacobian.
        V = diff('D', 'S')
        const polarity = t === 'pmos' ? -1 : 1,
          gate = diff('G', 'S'),
          width = 0.025
        const u = 1 / (1 + Math.exp((k('threshold') - polarity * gate) / width)),
          span = 1 / k('onR') - 1 / k('offR')
        const gm = (V * polarity * u * (1 - u) * span) / width
        i = stamp('D', 'S', 1 / k('offR') + span * u, -gm * gate, [['G', 'S', gm]])
      } else if (contactSwitches.includes(t)) {
        power = 0
        const pos = k('switchPosition')
        for (const [pole, [common, ...throws]] of contactPoles(t).entries()) {
          if (!pole) V = diff(common, throws[throwClosed(t, pos, 0) ? 0 : 1])
          for (const [side, to] of throws.entries()) {
            const amps = stamp(common, to, 1 / k(throwClosed(t, pos, side) ? 'onR' : 'offR'))
            if (!pole) i += amps
            power += diff(common, to) * amps
          }
        }
      } else if (['switcher', 'button', 'relay', 'aswitch'].includes(t)) {
        const closed =
          t === 'relay'
            ? Math.abs(U) >= k('threshold')
            : t === 'aswitch'
              ? U >= k('threshold')
              : k('closed')
        i = stamp('P', 'N', closed ? 1 / k('onR') : 1e-10)
        if (t === 'relay') power = i * V + U * stamp('CP', 'CN', 1 / k('coilR'))
      } else if (t === 'regulator') {
        V = diff('OUT', 'G')
        const vin = diff('IN', 'G'),
          candidate = vin - k('dropout')
        const set = Math.max(0, Math.min(k('limit'), candidate))
        // A series pass device transports the actual load current from IN to OUT.
        // Output resistance is 100 mΩ. Reverse drive leaves only a leakage path.
        if (V > set + 1e-10 || candidate <= 0) {
          i = stamp('OUT', 'G', 1e-10)
          heat = power = V * i
        } else {
          i =
            candidate < k('limit')
              ? stamp('OUT', 'IN', 10, 10 * k('dropout'))
              : stamp('OUT', 'IN', 10, -10 * set, [['IN', 'G', 10]])
          heat = power = (V - vin) * i
        }
      } else if (t === 'vccs') {
        i = stamp('P', 'N', 0, 0, [['CP', 'CN', k('gain')]])
        heat = 0
      } else if (['opamp', 'vcvs', 'comparator'].includes(t)) {
        const limit = t === 'vcvs' ? Infinity : k('limit'),
          out = U * k('gain')
        if (Math.abs(out) > limit) i = stamp('P', 'N', 10, -10 * Math.sign(out) * limit)
        else i = stamp('P', 'N', 10, 0, [['CP', 'CN', -10 * k('gain')]])
        heat = 0
      } else if (t === 'ammeter' || t === 'wattmeter') {
        i = stamp('P', 'N', 1 / k('shunt'))
        if (t === 'wattmeter') watts = U * i
      } else if (!metering.includes(t)) throw Error('unsupported')
      if (!dc && (p.params?.ctrlCap || p.params?.reverseCap)) {
        // Separate displacement current from the dissipative channel/base losses.
        heat = Math.max(0, power ?? V * i)
        power = power ?? V * i
        for (const { a, b, cap } of parasitics(p)) {
          const token = '@' + a + b
          const charge = cap * diff(a, b)
          const displacement = stamp(a, b, cap / dt, -old(token) / dt)
          state.set(p.id + token, charge)
          power += displacement * diff(a, b)
          if (b === 'D' || b === 'C') i -= displacement
        }
      }
      readings.set(p.id, {
        v: V,
        i,
        p: power ?? V * i,
        heat: graph.undefinedMeters.has(p.id) ? 0 : Math.max(0, heat ?? power ?? V * i),
        over,
        watts,
        ohms: t === 'ohmmeter' ? V / k('testCurrent') : undefined,
        ...mechanical,
        ...(battery && { battery }),
      })
    }
    if (converged) {
      capture?.(A)
      break
    }
    const next = linear(A, b)
    if (iteration > 0 && parts.some((p) => fet.includes(p.type)))
      for (let j = 0; j < n; j++)
        if (Math.abs(next[j] - x[j]) > 0.22) next[j] = x[j] + 0.22 * Math.sign(next[j] - x[j])
    const delta = Math.max(0, ...next.map((v, i) => Math.abs(x[i] - v)))
    if (delta < 1e-8) converged = true
    x = next
  }
  if (!converged) throw Error('singular')
  const nodes = new Map<string, number>(),
    flow = new Map<string, number>(),
    // Positive values enter the modeled device. Capture device stamps before
    // the graph pass reuses `currents` as a subtree accumulator.
    pinCurrents = new Map(currents)
  for (const [id, i] of index) nodes.set(id, x[i] ?? 0)
  // Aggregate even an ambiguous subtree so the uniquely determined feed
  // and load currents on either side of a loop remain visible.
  for (const { child, parent, wire, sign } of currentPlan) {
    const amps = currents.get(child) ?? 0
    if (wire !== undefined) flow.set(wire, sign * amps)
    currents.set(parent, (currents.get(parent) ?? 0) + amps)
  }
  // Report voltage across P/N or the first two terminals, signed current entering
  // the first pin and total device power. Ambiguous loop currents stay unavailable.
  for (let i = boundaries.length - 1; i >= 0; i--) {
    const { id, pins, children } = boundaries[i]
    for (const pin of pins) {
      const amps = flow.get(pin.edge)
      if (amps != null) pinCurrents.set(pin.node, amps)
    }
    const P = pins.find((q) => q.name === 'P') ?? pins[0],
      N = pins.find((q) => q.name === 'N' && q !== P) ?? pins.find((q) => q !== P)
    const v = N && differentReferences(graph, P.node, N.node)
      ? NaN
      : nodes.get(P.node)! - (N ? nodes.get(N.node)! : 0)
    const leaves = children.flatMap((k) => readings.get(k) ?? [])
    readings.set(id, {
      v,
      i: flow.get(P.edge) ?? NaN,
      p: leaves.reduce((r, d) => r + d.p, 0),
      heat: leaves.reduce((r, d) => r + d.heat, 0),
      over: leaves.some((d) => d.over),
    })
  }
  return {
    memory: state, nodes, readings, flow, pinCurrents,
    localVoltageReferences: graph.references,
    undefinedVoltage: graph.undefinedMeters,
  }
}
