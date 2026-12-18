import assert from 'node:assert/strict'
import test from 'node:test'
import { library, part, sheet, wire } from '../src/core/model'
import { advance, prepare } from '../src/simulation/timeline'
import { analog } from '../src/simulation/analog'

const l = library([])
const make = (type: string, id: string, params?: Record<string, number>) => ({
  ...part(type, { x: 0, y: 0 }, id),
  id,
  params,
})
function fixture(capacity?: number, initial = 50, load = true, reverse = false) {
  const b = make('battery', 'B', {
    dc: 9,
    impedance: 1,
    ...(capacity === undefined ? {} : { batteryCapacity: capacity, batteryInitialCharge: initial }),
  })
  return {
    parts: [b, make('ground', 'G'), ...(load ? [make(
      reverse ? 'dcv' : 'resistor', 'R', reverse ? { dc: 10, impedance: 8 } : { resistance: 8 },
    )] : [])],
    wires: [
      wire({ id: 'B', pin: 'N' }, { id: 'G', pin: 'G' }),
      ...(load ? [
        wire({ id: 'B', pin: 'P' }, { id: 'R', pin: 'P' }),
        wire({ id: 'R', pin: 'N' }, { id: 'G', pin: 'G' }),
      ] : []),
    ],
  }
}
const schedule = (c: ReturnType<typeof fixture>) =>
  prepare({ ...sheet('Battery test', c), mode: 'analog', timestep: 3.6 }, l)
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, [actual, expected].join(' vs '))
test('battery charge tracks only accepted positive simulated time and stops sourcing after depletion', () => {
  const s = schedule(fixture(4))
  const b = (sample: ReturnType<typeof advance>) => sample.elec.readings.get('B')!
  const preflight = advance(s, -1)
  const idle = advance(s, 0, preflight)
  const first = advance(s, 1, idle)
  const repeat = advance(s, 1, first)
  const empty = advance(s, 2, repeat)
  const cut = advance(s, 3, empty)
  near(b(preflight).battery!.remaining, 2)
  near(b(idle).battery!.remaining, 2)
  near(b(first).battery!.remaining, 1)
  near(b(first).battery!.dischargeAmps, 1)
  near(b(repeat).battery!.remaining, 1)
  near(b(empty).battery!.remaining, 0)
  near(b(cut).v, 0)
  near(b(cut).i, 0)
  near(b(cut).battery!.dischargeAmps, 0)
  near(b(advance(s, 0)).battery!.remaining, 2)
})
test('legacy remains an unlimited DC source; idle, no load, and reverse current do not consume or add charge', () => {
  for (const capacity of [undefined, 0]) {
    const r = analog(fixture(capacity), l, 0, Infinity).readings.get('B')!
    near(r.v, 8)
    near(r.i, -1)
    assert.equal(r.battery, undefined)
  }
  for (const c of [fixture(4, 50, false), fixture(4, 50, true, true)]) {
    const s = schedule(c)
    const r = advance(s, 1, advance(s, 0)).elec.readings.get('B')!
    near(r.battery!.remaining, 2)
    near(r.battery!.dischargeAmps, 0)
  }
})
test('a depleted battery is not a short or a source, even when another supply drives its terminals', () => {
  const s = schedule(fixture(4, 0, true, true))
  const r = advance(s, 0).elec.readings.get('B')!
  near(r.v, 10)
  near(r.i, 0)
  near(r.battery!.remaining, 0)
})

test('negative DC batteries discharge according to source polarity', () => {
  const c = fixture(4)
  c.parts[0].params!.dc = -9
  const s = schedule(c)
  const b = advance(s, 1, advance(s, 0)).elec.readings.get('B')!
  near(b.v, -8)
  near(b.i, 1)
  near(b.battery!.dischargeAmps, 1)
  near(b.battery!.remaining, 1)
})