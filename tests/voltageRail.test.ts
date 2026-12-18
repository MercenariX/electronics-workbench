import assert from 'node:assert/strict'
import { test } from 'node:test'
import { empty, part, pinsFor, project, sheet, wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { analog } from '../src/simulation/analog'
import { frequencyPoint, operatingPoint } from '../src/simulation/frequency'

const lib = new Map()
function fixture() {
  const rail = part('voltageRail', { x: 0, y: 0 }, 'V1')
  rail.params = { dc: -5, impedance: 10 }
  const r = part('resistor', { x: 200, y: 0 }, 'R1')
  r.params = { resistance: 1000 }
  const gnd = part('ground', { x: 400, y: 0 }, 'GND')
  const c = empty()
  c.parts.push(rail, r, gnd)
  c.wires.push(wire({ id: rail.id, pin: 'P' }, { id: r.id, pin: 'P' }))
  c.wires.push(wire({ id: r.id, pin: 'N' }, { id: gnd.id, pin: 'G' }))
  return { c, rail, r, gnd }
}

test('native rail has one wireable terminal; signed loaded DC and project round-trip are preserved', () => {
  const { c, rail, r } = fixture()
  assert.deepEqual(
    pinsFor(rail, lib).map((p) => p.id),
    ['P'],
  )
  assert.deepEqual(
    pinsFor(part('dcv', { x: 0, y: 0 }, 'V2'), lib).map((p) => p.id),
    ['P', 'N'],
  )
  const saved = readFile(serialize(project('Rail', sheet('DC', c))))
  assert.equal(saved.format, 'ewb')
  if (saved.format !== 'ewb') return
  const s = analog(saved.sheets[0].circuit, lib, 0, Infinity)
  assert.ok(Math.abs(s.readings.get(r.id)!.v - (-5 * 1000) / 1010) < 1e-8)
  assert.ok(Math.abs(s.readings.get(r.id)!.i - -5 / 1010) < 1e-8)
  assert.ok(Math.abs(s.readings.get(rail.id)!.i - 5 / 1010) < 1e-8)
  assert.equal(s.flow.size, 2)
})

test('native rail requires an explicit circuit reference and supports the small-signal solver', () => {
  const { c, rail, r, gnd } = fixture()
  const spectrum = frequencyPoint(operatingPoint(c, lib), rail.id, r.id + '.P', gnd.id + '.G', 1000)
  assert.ok(Math.abs(spectrum.gain - 1000 / 1010) < 1e-8)
  c.parts.pop()
  c.wires.pop()
  assert.throws(() => analog(c, lib, 0, Infinity), /groundNeeded/)
})

for (const [type, samples] of [
  [
    'acRail',
    [
      [0, 0],
      [0.00025, 4],
      [0.00075, -4],
    ],
  ],
  [
    'squareRail',
    [
      [0.00005, 4],
      [0.0003, -4],
      [0.0007, -4],
    ],
  ],
] as const) {
  test(
    type + ' is a native single-terminal source with signed transient readings and saved settings',
    () => {
      const { c, rail, r } = fixture()
      rail.type = type
      rail.params = {
        amplitude: 4,
        freq: 1000,
        impedance: 10,
        ...(type === 'squareRail' ? { duty: 25 } : {}),
      }
      assert.deepEqual(
        pinsFor(rail, lib).map((p) => p.id),
        ['P'],
      )
      assert.deepEqual(
        pinsFor(part('acv', { x: 0, y: 0 }, 'V2'), lib).map((p) => p.id),
        ['P', 'N'],
      )
      const saved = readFile(serialize(project('Rail', sheet(type, c))))
      assert.equal(saved.format, 'ewb')
      if (saved.format !== 'ewb') return
      assert.equal(saved.sheets[0].circuit.parts[0].type, type)
      for (const [time, volts] of samples) {
        const step = analog(saved.sheets[0].circuit, lib, time, 1e-5)
        assert.ok(Math.abs(step.readings.get(r.id)!.v - (volts * 1000) / 1010) < 1e-8)
        assert.ok(Math.abs(step.readings.get(r.id)!.i - volts / 1010) < 1e-8)
        assert.ok(Math.abs(step.readings.get(rail.id)!.i + volts / 1010) < 1e-8)
      }
    },
  )
}

test('isolated drafted wire islands do not add phantom voltage or poison DC/AC', () => {
  const { c, rail, r, gnd } = fixture()
  const baseline = operatingPoint(c, lib)
  const a = { ...part('junction', { x: 0, y: 100 }, 'J1'), domain: 'analog' as const }
  const b = { ...part('junction', { x: 50, y: 100 }, 'J2'), domain: 'analog' as const }
  const floating = { ...wire({ id: a.id, pin: 'J' }, { id: b.id, pin: 'J' }), drawn: true as const }
  c.parts.push(a, b)
  c.wires.push(floating)
  const solved = analog(c, lib, 0, Infinity)
  assert.deepEqual(solved.readings.get(r.id), baseline.result.readings.get(r.id))
  assert.equal(solved.nodes.has(a.id + '.J'), false)
  assert.equal(solved.flow.has(floating.id), false)
  const bias = operatingPoint(c, lib)
  assert.equal(bias.network.n, baseline.network.n)
  assert.ok(
    Math.abs(frequencyPoint(bias, rail.id, r.id + '.P', gnd.id + '.G', 1000).gain - 1000 / 1010) < 1e-8,
  )
  c.wires.push(wire({ id: r.id, pin: 'P' }, { id: a.id, pin: 'J' }))
  const connected = analog(c, lib, 0, Infinity)
  assert.equal(connected.nodes.get(a.id + '.J'), connected.nodes.get(r.id + '.P'))
  assert.equal(Math.abs(connected.flow.get(floating.id)!), 0)
})
