import test from 'node:test'
import assert from 'node:assert/strict'
import { operatingPoint, acSweep } from '../src/simulation/frequency'
import { labSheet } from '../src/core/labs'
import { translate } from '../src/locales/catalog'
const l = new Map()
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const fixture = () => labSheet('analog', translate(0)).circuit
test('operating point honors source offset, leakage and the open capacitor branch', () => {
  const c = fixture()
  c.parts[0].params = { offset: 3, amplitude: 20, phase: 45 }
  c.parts[2].params = { leakage: 2000, initialV: 8 }
  const { result } = operatingPoint(c, l)
  near(result.readings.get('V2')!.v, (3 * 2000) / 3000.01)
  near(result.readings.get('R1')!.i, 3 / 3000.01)
})
test('transfer magnitude and phase match a one-pole RC filter at and around its corner', () => {
  const c = fixture(),
    bias = operatingPoint(c, l),
    fc = 1 / (2 * Math.PI * 1000 * 1e-7)
  const res = acSweep(bias, 'V1', 'V2.P', 'V2.N', fc / 10, fc * 10, 3)
  near(res[1].hz, fc)
  near(res[1].gain, Math.SQRT1_2, 2e-5)
  near(res[1].phase, -45, 0.001)
  near(res[2].gain, 1 / Math.sqrt(101), 2e-5)
  near(res[0].phase, (-Math.atan(0.1) * 180) / Math.PI, 0.001)
  assert.throws(() => acSweep(bias, 'V1', 'V2.P', 'C1.P', 1, 100), /sameNode/)
  assert.throws(() => acSweep(bias, 'R1', 'V2.P', 'V2.N', 1, 100), /needSweep/)
  assert.throws(() => acSweep(bias, 'V1', 'V2.P', 'V2.N', 100, 1), /badRange/)
})
test('an inductive shunt is high-pass with positive phase and DC winding loss', () => {
  const c = fixture()
  c.parts[2].type = 'inductor'
  c.parts[2].params = { inductance: 0.01, series: 1 }
  c.parts[0].params = { offset: 3 }
  const f = 1000 / (2 * Math.PI * 0.01),
    bias = operatingPoint(c, l)
  near(bias.result.readings.get('V2')!.v, 3 / 1001.01)
  const mid = acSweep(bias, 'V1', 'V2.P', 'V2.N', f, f * 10)[0]
  near(mid.gain, Math.sqrt(1 + 1000 ** 2) / Math.sqrt(1001.01 ** 2 + 1000 ** 2))
  near(mid.phase, ((Math.atan(1000) - Math.atan(1000 / 1001.01)) * 180) / Math.PI)
})
