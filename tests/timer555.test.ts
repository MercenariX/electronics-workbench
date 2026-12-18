import test from 'node:test'
import assert from 'node:assert/strict'
import { empty, library, part, pinsFor, project, sheet, wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { solveNetwork, type AnalogState } from '../src/simulation/analog'
import { electricalGraph } from '../src/simulation/netlist'
import {
  nextTimer555State,
  stampTimer555,
  timer555Defaults,
  timer555Pins,
  type Timer555Pin,
} from '../src/simulation/timer555'

test('bipolar 555 pins, set/hold/reset priority, undervoltage and control override', () => {
  assert.deepEqual(timer555Pins, ['GND', 'TRIG', 'OUT', 'RESET', 'CONT', 'THRES', 'DISCH', 'VCC'])
  assert.equal(nextTimer555State(false, 9, 9, 6, 2.9, 8), true, 'trigger wins over threshold')
  assert.equal(nextTimer555State(true, 9, 9, 6, 4, 5), true)
  assert.equal(nextTimer555State(false, 9, 9, 6, 4, 5), false)
  assert.equal(nextTimer555State(true, 9, 9, 6, 4, 6.1), false)
  assert.equal(nextTimer555State(true, 9, 0, 6, 0, 0), false, 'reset wins over trigger')
  assert.equal(nextTimer555State(true, 4.4, 4.4, 3, 0, 0), false)
  assert.equal(nextTimer555State(false, 9, 9, 4, 2.2, 3), false)
  assert.equal(nextTimer555State(false, 9, 9, 4, 1.9, 3), true)
  assert.equal(nextTimer555State(true, 9, 9, 4, 3, 4.2), false)
})

test('electrical stamps load supply and control, source/sink OUT and pull DISCH low separately', () => {
  const nodes = { GND: 2, VCC: 11, TRIG: 3, OUT: 7, RESET: 11, CONT: 8, THRES: 3, DISCH: 6 }
  const check = (priorHigh: boolean) => {
    const g = new Map<string, number>()
    const p = stampTimer555(
      priorHigh,
      (a, b) => nodes[a] - nodes[b],
      (a, b, x) => {
        g.set(a + '-' + b, x)
        return x * (nodes[a] - nodes[b])
      },
    )
    return { p, g }
  }
  const high = check(false)
  assert.equal(high.p.high, true)
  assert.equal(high.g.get('DISCH-GND'), 1 / timer555Defaults.offResistance)
  assert.equal(high.g.get('VCC-CONT'), 1 / 5000)
  assert.equal(high.g.get('CONT-GND'), 1 / 10000)
  assert.ok(high.p.outputCurrent > 0.1)
  assert.ok(high.p.supplyCurrent > high.p.outputCurrent)
  nodes.RESET = nodes.GND
  const low = check(true)
  assert.equal(low.p.high, false)
  assert.equal(low.g.get('DISCH-GND'), 1 / timer555Defaults.dischargeResistance)
  assert.ok(low.p.outputCurrent < -0.3)
  assert.ok(low.p.dischargeCurrent > 0.15)
  nodes.VCC = nodes.GND
  const off = check(true)
  assert.equal(off.p.powered, false)
  assert.equal(off.g.get('OUT-GND'), 1 / timer555Defaults.offResistance)
  assert.equal(off.g.get('DISCH-GND'), 1 / timer555Defaults.offResistance)
})

// Analytically integrate the externally connected RC network between
// sampled comparator decisions. The discharge branch comes from the actual
// macro stamp; this intentionally does not stand in for MNA integration.
function circuit(ra: number, rb: number, capacitance: number) {
  const nodes: Record<Timer555Pin, number> = {
    GND: 0, VCC: 9, TRIG: 9, THRES: 0, RESET: 9, CONT: 6, DISCH: 0, OUT: 0,
  }
  let high = false
  return (dt: number, trigger: (capVoltage: number) => number) => {
    nodes.TRIG = trigger(nodes.THRES)
    let dischargeG = 0
    high = stampTimer555(
      high,
      (a, b) => nodes[a] - nodes[b],
      (a, b, g) => {
        if (a === 'DISCH' && b === 'GND') dischargeG = g
        return g * (nodes[a] - nodes[b])
      },
    ).high
    const dischargeTheveninR = 1 / (1 / ra + dischargeG)
    const finalV = (nodes.VCC * dischargeTheveninR) / ra
    const tau = capacitance * (rb + dischargeTheveninR)
    nodes.THRES = finalV + (nodes.THRES - finalV) * Math.exp(-dt / tau)
    nodes.DISCH = rb === 0
      ? nodes.THRES
      : (nodes.VCC / ra + nodes.THRES / rb) / (1 / ra + 1 / rb + dischargeG)
    return high
  }
}

test('555 monostable high time follows the independently derived ln(3)·RC law', () => {
  const step = circuit(10000, 0, 1e-6)
  const dt = 1e-5
  assert.equal(step(dt, () => 0), true)
  let elapsed = dt
  while (elapsed < 0.02 && step(dt, () => 9)) elapsed += dt
  assert.ok(Math.abs(elapsed - Math.log(3) * 0.01) < 3 * dt)
})

test('555 astable repeats and its period follows external charge/discharge path values', () => {
  const ra = 1000, rb = 10000, c = 1e-6, dt = 1e-5
  const step = circuit(ra, rb, c)
  const rising: number[] = []
  let previous = false
  for (let i = 0; i < 8000; i++) {
    const high = step(dt, (v) => v)
    if (high && !previous) rising.push(i * dt)
    previous = high
  }
  assert.ok(rising.length >= 4)
  const rd = timer555Defaults.dischargeResistance
  const lowR = 1 / (1 / ra + 1 / rd)
  const lowerLimit = (9 * lowR) / ra
  const expected = c * ((ra + rb) * Math.log(2) + (rb + lowR) * Math.log((6 - lowerLimit) / (3 - lowerLimit)))
  for (let i = 2; i < rising.length; i++)
    assert.ok(Math.abs(rising[i] - rising[i - 1] - expected) < 5 * dt)
})

test('native astable survives project round-trip and oscillates through a load in the MNA solver', () => {
  const c = empty(), lib = library([])
  const add = (type: string, id: string, params?: Record<string, number>) => {
    const p = { ...part(type, { x: 0, y: 0 }, id), id, params }
    c.parts.push(p)
    return p
  }
  const join = (id: string, pin: string, to: string, term: string) =>
    c.wires.push(wire({ id, pin }, { id: to, pin: term }))
  const timer = add('timer555', 'IC')
  assert.deepEqual(new Set(pinsFor(timer, lib).map((p) => p.id)), new Set(timer555Pins))
  add('ground', 'G')
  add('voltageRail', 'V', { dc: 9, impedance: 0.01 })
  add('resistor', 'RA', { resistance: 1000 })
  add('resistor', 'RB', { resistance: 10000 })
  add('resistor', 'RL', { resistance: 1000 })
  add('capacitor', 'C', { capacitance: 1e-6, esr: 1e-3 })
  join('V', 'P', 'IC', 'VCC')
  join('IC', 'VCC', 'IC', 'RESET')
  join('IC', 'GND', 'G', 'G')
  join('IC', 'VCC', 'RA', 'P')
  join('RA', 'N', 'IC', 'DISCH')
  join('IC', 'DISCH', 'RB', 'P')
  join('RB', 'N', 'IC', 'TRIG')
  join('IC', 'TRIG', 'IC', 'THRES')
  join('IC', 'THRES', 'C', 'P')
  join('C', 'N', 'G', 'G')
  join('IC', 'OUT', 'RL', 'P')
  join('RL', 'N', 'G', 'G')
  const roundtrip = readFile(serialize(project('Native 555', sheet('Astable', c))))
  if (roundtrip.format !== 'ewb') throw Error('expected project')
  const graph = electricalGraph(roundtrip.sheets[0].circuit, lib)
  let previous: AnalogState | undefined, high = false
  const rising: number[] = [], highBoundaries: number[] = [], lowBoundaries: number[] = []
  const dt = 2e-5
  for (let j = 0; j < 4100; j++) {
    const t = dt * j
    previous = solveNetwork(graph, t, dt, previous)
    const load = previous.readings.get('RL')!, nextHigh = load.v > 4
    if (nextHigh && !high) {
      rising.push(t)
      lowBoundaries.push(previous.nodes.get('IC.TRIG')!)
      assert.ok(Math.abs(load.v - (9 * 1000) / 1030) < 0.002)
    } else if (!nextHigh && high) {
      highBoundaries.push(previous.nodes.get('IC.THRES')!)
      assert.ok(Math.abs(load.v) < 1e-6)
    }
    assert.ok(Number.isFinite(previous.readings.get('IC')!.p))
    high = nextHigh
  }
  assert.ok(rising.length > 4)
  const lowR = 1 / (1 / 1000 + 1 / timer555Defaults.dischargeResistance)
  const lowerLimit = (9 * lowR) / 1000
  const expected = 1e-6 * (11000 * Math.log(2) + (10000 + lowR) * Math.log((6 - lowerLimit) / (3 - lowerLimit)))
  for (let j = 2; j < rising.length; j++)
    assert.ok(Math.abs(rising[j] - rising[j - 1] - expected) < 7 * dt)
  for (const v of lowBoundaries.slice(1)) assert.ok(Math.abs(v - 3) < 0.04)
  for (const v of highBoundaries) assert.ok(Math.abs(v - 6) < 0.04)
})
