import { params, tuned } from '../core/devices'
import type { Part } from '../core/model'

// A linear magnetic circuit with a moving core. Coenergy = L(x) i²/2,
// so F = K i² requires dL/dx = 2K. The same K acts on the winding and
// the spring-return plunger. All saved parameters retain their SI units.
export function solenoid(
  part: Part,
  voltage: number,
  dt: number,
  previous: (suffix?: string, initial?: number) => number,
) {
  const R = params(part, 'series')
  const L0 = tuned(part, 'inductance')
  const K = params(part, 'forceConstant')
  const spring = params(part, 'plungerSpring')
  const travel = params(part, 'plungerTravel')
  const dc = dt === Infinity
  const x0 = previous('@stroke')
  const v0 = previous('@plungerSpeed')
  const clamp = (x: number) => Math.min(travel, Math.max(0, x))

  // Eliminate velocity from the backward Euler mechanical equations:
  // x = clamp(x_free + a i²). At DC only spring and force remain.
  const mass = params(part, 'plungerMass')
  const drag = params(part, 'plungerDamping')
  const d = dc ? 1 : mass + drag * dt + spring * dt ** 2
  const free = dc ? 0 : ((mass + drag * dt) * x0 + mass * dt * v0) / d
  const a = dc ? K / spring : (dt ** 2 * K) / d
  let i = voltage / R
  let conductance = 1 / R
  if (!dc) {
    const oldFlux = previous('@flux', (L0 + 2 * K * x0) * previous())
    const target = oldFlux + dt * voltage
    const base = R * dt + L0
    // (R dt + L(x)) i = previous flux + dt V. The left side is odd,
    // continuous and strictly increasing. At either stop it is linear.
    const magnitude = Math.abs(target)
    let lower = magnitude / (base + 2 * K * travel)
    let upper = magnitude / base
    let current = upper
    if (free + a * lower ** 2 >= travel) current = lower
    else if (a > 0 && free + a * upper ** 2 > 0) {
      // The remaining interval is a smooth monotone cubic. The tangent
      // is also the differential winding admittance for the circuit solver.
      lower = Math.max(lower, Math.sqrt(Math.max(0, -free / a)))
      upper = Math.min(upper, Math.sqrt((travel - free) / a))
      current = upper
      for (let iteration = 0; iteration < 96; iteration++) {
        const extra = 2 * K * a * current ** 2
        const factor = base + 2 * K * (free + a * current ** 2)
        const residual = current * factor - magnitude
        if (Math.abs(residual) <= 1e-13 * magnitude) break
        if (residual > 0) upper = current
        else lower = current
        const next = current - residual / (factor + 2 * extra)
        if (next === current) break
        current = next > lower && next < upper ? next : (lower + upper) / 2
      }
    }
    i = Math.sign(target) * current
    const x = clamp(free + a * i ** 2)
    const feedback = x > 0 && x < travel ? 4 * K * a * i ** 2 : 0
    conductance = dt / (base + 2 * K * x + feedback)
  }
  const displacement = clamp(free + a * i ** 2)
  const inductance = L0 + 2 * K * displacement
  const atStop = displacement === 0 || displacement === travel
  const plungerSpeed = dc || atStop ? 0 : (displacement - x0) / dt
  return {
    i,
    conductance,
    flux: inductance * i,
    mechanical: {
      force: K * i ** 2,
      displacement,
      plungerSpeed,
      inductance,
      backEmf: 2 * K * i * plungerSpeed,
    },
  }
}

// Small-signal winding admittance around the DC operating point. The
// factored form avoids division by zero at a lossless mechanical resonance.
export function solenoidAdmittance(
  p: Part,
  omega: number,
  current: number,
  position: number,
): [number, number] {
  const K = params(p, 'forceConstant')
  const R = params(p, 'series')
  const XL = omega * (tuned(p, 'inductance') + 2 * K * position)
  if (!K || !current || position <= 0 || position >= params(p, 'plungerTravel')) {
    const den = R ** 2 + XL ** 2
    return [R / den, -XL / den]
  }
  // Y = (k - mω² + jωb) / ((R + jωL)(k - mω² + jωb) + jω(2Ki)²)
  const real = params(p, 'plungerSpring') - params(p, 'plungerMass') * omega ** 2
  const imag = params(p, 'plungerDamping') * omega
  const dr = R * real - XL * imag
  const di = R * imag + XL * real + omega * (2 * K * current) ** 2
  const den = dr ** 2 + di ** 2
  return [(real * dr + imag * di) / den, (imag * dr - real * di) / den]
}
