import test from 'node:test'
import assert from 'node:assert/strict'
import { part, wire, type Part } from '../src/core/model'
import { analog, type AnalogState } from '../src/simulation/analog'
import { frequencyPoint, operatingPoint } from '../src/simulation/frequency'

const lib = new Map()
const dev = (type: string, id: string, params?: Part['params']) => ({
  ...part(type, { x: 0, y: 0 }, id),
  id,
  params,
})
const join = (a: string, ap: string, b: string, bp: string) =>
  wire({ id: a, pin: ap }, { id: b, pin: bp })
function fixture(d: Part, volts = 5, impedance = 0.01) {
  const source = dev('dcv', 'V', { dc: volts, impedance })
  const c = {
    parts: [source, d, dev('ground', 'G')],
    wires: [join('V', 'P', 'D', 'P'), join('D', 'N', 'G', 'G'), join('V', 'N', 'G', 'G')],
  }
  return { c, source }
}
const near = (a: number, n: number, tol = 1e-8) => assert.ok(Math.abs(a - n) <= tol, a + ' vs ' + n)

test('motor DC operating point, signed load, polarity, reciprocal EMF and power', () => {
  const d = dev('motor', 'D', { motorConstant: 0.1, rotorDrag: 0.002, series: 2 })
  const { c, source } = fixture(d)
  const noLoad = analog(c, lib, 0, Infinity).readings.get('D')!
  near(noLoad.i, 5 / 7.01)
  near(noLoad.angularSpeed!, 50 * noLoad.i)
  near(noLoad.backEmf!, 0.1 * noLoad.angularSpeed!)
  near(noLoad.torque!, 0.1 * noLoad.i)
  near(noLoad.p, noLoad.heat + noLoad.torque! * noLoad.angularSpeed!)
  d.params!.loadTorque = 0.05
  const loaded = analog(c, lib, 0, Infinity).readings.get('D')!
  assert.ok(loaded.i > noLoad.i && loaded.angularSpeed! < noLoad.angularSpeed!)
  near(loaded.angularSpeed!, (0.1 * loaded.i - 0.05) / 0.002)
  d.params!.loadTorque = 0
  source.params!.dc = -5
  const reverse = analog(c, lib, 0, Infinity).readings.get('D')!
  near(reverse.i, -noLoad.i)
  near(reverse.angularSpeed!, -noLoad.angularSpeed!)
})

test('motor inertia and electrical inductance produce monotonic startup and regeneration', () => {
  const d = dev('motor', 'D', {
    motorConstant: 0.1,
    rotorDrag: 0.002,
    rotorInertia: 0.002,
    series: 2,
    inductance: 0.01,
  })
  const { c, source } = fixture(d)
  const first = analog(c, lib, 0.001, 0.001)
  near(first.readings.get('D')!.i, 5 / (2.01 + 10 + 0.01 / (2 + 0.002)))
  assert.ok(first.readings.get('D')!.angularSpeed! < 1)
  let history: AnalogState = first
  let previous = first.readings.get('D')!.angularSpeed!
  for (let i = 1; i < 1100; i++) {
    history = analog(c, lib, (i + 1) * 0.001, 0.001, history)
    const speed = history.readings.get('D')!.angularSpeed!
    assert.ok(speed >= previous - 1e-9)
    previous = speed
  }
  near(previous, analog(c, lib, 0, Infinity).readings.get('D')!.angularSpeed!, 0.9)
  source.params!.dc = 0
  for (let i = 1; i <= 30; i++) history = analog(c, lib, 1.1 + i * 0.001, 0.001, history)
  assert.ok(history.readings.get('D')!.i < 0)
  assert.ok(history.readings.get('D')!.angularSpeed! > 0)
})

test('motor small-signal electrical response includes the mechanical branch', () => {
  const d = dev('motor', 'D', {
    series: 2,
    motorConstant: 0.1,
    rotorDrag: 0.002,
    rotorInertia: 0.002,
    inductance: 0.01,
  })
  const { c } = fixture(d, 5, 1)
  const b = operatingPoint(c, lib)
  const hz = 5
  const w = 2 * Math.PI * hz
  const result = frequencyPoint(b, 'V', 'D.P', 'D.N', hz)
  const den = 0.002 ** 2 + (w * 0.002) ** 2
  const zr = 2 + (0.01 * 0.002) / den,
    zi = w * 0.01 - (0.01 * w * 0.002) / den
  near(result.real, (zr * (1 + zr) + zi ** 2) / ((1 + zr) ** 2 + zi ** 2))
  near(result.imag, zi / ((1 + zr) ** 2 + zi ** 2))
})

test('solenoid RL delay, polarity-independent force, hard stops and spring return', () => {
  const d = dev('solenoid', 'D', {
    series: 10,
    inductance: 0.1,
    forceConstant: 2,
    plungerSpring: 20,
    plungerTravel: 0.01,
  })
  const { c, source } = fixture(d)
  const first = analog(c, lib, 0.001, 0.001)
  const initial = first.readings.get('D')!
  // The first discrete step includes the change in flux from plunger travel.
  near(initial.displacement!, (2 * initial.i ** 2) / (10000 + 500 + 20), 1e-13)
  near(initial.i, 5 / (110.01 + 4000 * initial.displacement!), 1e-12)
  assert.ok(initial.i < 5 / 110.01)
  assert.ok(first.readings.get('D')!.displacement! < 0.001)
  const dc = analog(c, lib, 0, Infinity).readings.get('D')!
  near(dc.force!, 2 * dc.i ** 2)
  near(dc.displacement!, 0.01)
  near(dc.plungerSpeed!, 0)
  source.params!.dc = -5
  const reverse = analog(c, lib, 0, Infinity).readings.get('D')!
  assert.equal(reverse.force, dc.force)
  source.params!.dc = 0
  let state: AnalogState = analog(c, lib, 0.001, 0.001, first)
  source.params!.dc = 5
  for (let i = 1; i <= 300; i++) state = analog(c, lib, 0.001 * i, 0.001, state)
  near(state.readings.get('D')!.displacement!, 0.01)
  source.params!.dc = 0
  for (let i = 301; i <= 650; i++) state = analog(c, lib, 0.001 * i, 0.001, state)
  near(state.readings.get('D')!.displacement!, 0, 0.0001)
})

test('changing inductance obeys Faraday and KCL for both drive polarities and spring return', () => {
  const d = dev('solenoid', 'D', {
    series: 4,
    inductance: 0.01,
    forceConstant: 0.6,
    plungerMass: 0.014,
    plungerDamping: 1,
    plungerSpring: 100,
    plungerTravel: 0.03,
  })
  const { c, source } = fixture(d, 4, 0.5)
  let state: AnalogState | undefined
  const dt = 0.0005
  let lastFlux = 0,
    lastX = 0,
    lastU = 0,
    rise = false,
    fall = false,
    induced = false
  for (let step = 1; step <= 600; step++) {
    const voltage = step < 85 ? 4 : step < 120 ? -4 : step < 320 ? 0 : step < 420 ? -5 : 0
    source.params!.dc = voltage
    state = analog(c, lib, step * dt, dt, state)
    const m = state.readings.get('D')!
    const x = m.displacement!,
      u = m.plungerSpeed!,
      flux = m.i * (0.01 + 1.2 * x)
    near(m.v + 0.5 * m.i, voltage)
    near(m.v, 4 * m.i + (flux - lastFlux) / dt, 1e-9)
    near(m.heat, 4 * m.i * m.i)
    near(m.backEmf!, 1.2 * m.i * u)
    near(m.inductance!, 0.01 + 1.2 * x)
    near(state.flow.get(c.wires[0].id)!, m.i)
    near(m.force!, 0.6 * m.i * m.i)
    if (x > 0 && x < 0.03) {
      near(u, (x - lastX) / dt)
      near((0.014 * (u - lastU)) / dt + u + 100 * x, m.force!, 1e-9)
    } else near(u, 0)
    rise ||= u > 1e-3
    fall ||= u < -1e-3
    induced ||= Math.abs(m.backEmf!) > 0.005
    lastX = x
    lastU = u
    lastFlux = flux
  }
  assert.ok(rise && fall && induced)
})
test('zero magnetic coupling reduces to an RL load and a retracted plunger', () => {
  const { c } = fixture(dev('solenoid', 'D', { series: 10, inductance: 0.1, forceConstant: 0 }))
  const m = analog(c, lib, 0.001, 0.001).readings.get('D')!
  near(m.i, 5 / 110.01, 1e-12)
  near(m.displacement!, 0)
  near(m.inductance!, 0.1)
  near(m.force!, 0)
})
test('AC response includes motional impedance at bias, locks at the stop, and stays finite at resonance', () => {
  const d = dev('solenoid', 'D', {
    series: 10,
    inductance: 0.01,
    forceConstant: 2,
    plungerMass: 0.01,
    plungerSpring: 100,
    plungerDamping: 0.15,
    plungerTravel: 0.01,
  })
  const { c, source } = fixture(d, 5.5, 1)
  const bias = operatingPoint(c, lib)
  const i = 0.5,
    x = (2 * i * i) / 100,
    L = 0.01 + 4 * x
  near(bias.result.readings.get('D')!.displacement!, x)
  for (const hz of [1, 100 / (2 * Math.PI), 1000]) {
    const w = 2 * Math.PI * hz,
      damp = w * 0.15,
      react = 100 - 0.01 * w * w,
      f = (w * (4 * i) ** 2) / (react ** 2 + damp ** 2)
    const zr = 10 + f * damp,
      zi = w * L + f * react,
      den = (1 + zr) ** 2 + zi ** 2
    const result = frequencyPoint(bias, 'V', 'D.P', 'D.N', hz)
    near(result.real, (zr * (1 + zr) + zi ** 2) / den)
    near(result.imag, zi / den)
  }
  d.params!.plungerDamping = 0
  const resonant = frequencyPoint(operatingPoint(c, lib), 'V', 'D.P', 'D.N', 100 / (2 * Math.PI))
  near(resonant.real, 1)
  near(resonant.imag, 0)
  source.params!.dc = 11
  const locked = frequencyPoint(operatingPoint(c, lib), 'V', 'D.P', 'D.N', 100 / (2 * Math.PI))
  near(locked.real, (110 + 25) / (121 + 25))
  near(locked.imag, 5 / (121 + 25))
})
