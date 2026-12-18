import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile } from '../src/core/packages'
import { simulate, type Bit } from '../src/simulation/digital'
import { decodeHex } from '../src/simulation/logic'
import { operatingPoint, acSweep } from '../src/simulation/frequency'
import { renderSound, soundRate } from '../src/simulation/audio'
import { solveNetwork } from '../src/simulation/analog'
import { electricalGraph } from '../src/simulation/netlist'
import { labSheet } from '../src/core/labs'
import { translate } from '../src/locales/catalog'
import { type Part } from '../src/core/model'
const demo = readFile(readFileSync('examples/Displays-and-Sound.ewb', 'utf8'))
if (demo.format !== 'ewb') throw Error('demo')
const [digit, speaker, buzzer, active] = demo.sheets
const l = new Map()
test('four simulated pins drive each hexadecimal digit, including X and Z', () => {
  const sets = [
    'abcdef',
    'bc',
    'abdeg',
    'abcdg',
    'bcfg',
    'acdfg',
    'acdefg',
    'abc',
    'abcdefg',
    'abcdfg',
    'abcefg',
    'cdefg',
    'adef',
    'bcdeg',
    'adefg',
    'aefg',
  ]
  const read = () => {
    const result = simulate(digit.circuit, l).result
    return decodeHex(Array.from({ length: 4 }, (_, i) => result.values.get('HEX1.D' + i) as Bit))
  }
  for (let n = 0; n < 16; n++) {
    for (let i = 0; i < 4; i++) digit.circuit.parts[i].level = ((n >> i) & 1) as 0 | 1
    const { mask, label } = read()
    assert.equal(label, n.toString(16).toUpperCase())
    assert.equal([...'abcdefg'].filter((_, i) => (mask >> i) & 1).join(''), sets[n])
  }
  digit.circuit.wires.pop()
  assert.deepEqual(read(), { mask: 0, label: 'Z' })
  assert.deepEqual(decodeHex(['X', '0', '1', 'Z']), { mask: 0, label: 'X' })
})
const toneFrequency = (data: Float32Array) => {
  const edges: number[] = []
  // Measure the steady portion, excluding the 12 ms start and stop ramps.
  for (let i = Math.ceil(soundRate * 0.013); i < data.length - soundRate * 0.013; i++)
    if (data[i - 1] < 0 && data[i] >= 0) edges.push(i - data[i] / (data[i] - data[i - 1]))
  return (soundRate * (edges.length - 1)) / (edges.at(-1)! - edges[0])
}
for (const [sheet, hz] of [
  [speaker, 440],
  [buzzer, 973],
  [active, 2200],
] as const) {
  test(
    'isolated ' + sheet.name + ' capture preserves phase rate, level bound and original state',
    () => {
      const network = electricalGraph(sheet.circuit, l)
      const state = solveNetwork(network, 0, 1e-12)
      const baseline = structuredClone(state)
      const clip = renderSound({ network, state, time: 0 }, 0.08)
      assert.deepEqual(state, baseline)
      assert.equal(clip.samples.length, soundRate * 0.08)
      assert.ok(clip.levels[0].active)
      assert.ok(clip.peak > 0 && clip.peak <= 0.12000001)
      assert.ok(clip.samples.every((v) => Number.isFinite(v) && Math.abs(v) < 0.120001))
      assert.ok(clip.samples[0] === 0 && clip.samples.at(-1) === 0)
      const measured = toneFrequency(clip.samples)
      console.log('Measured Hz', hz, measured)
      assert.ok(Math.abs(measured - hz) < 0.02)
      const off = structuredClone(network)
      off.parts[1].params!.muted = 1
      assert.ok(renderSound({ network: off, state, time: 0 }, 0.02).samples.every((v) => v === 0))
    },
  )
}
test('an active buzzer draws its DC load, requires threshold voltage and obeys polarity', () => {
  const c = structuredClone(active.circuit)
  for (const dc of [-5, 1, 5]) {
    c.parts[0].params = { dc }
    const { network, result: state } = operatingPoint(c, l)
    const r = state.readings.get('LS1')!
    assert.ok(Math.abs(r.i - dc / 250.01) < 1e-8)
    assert.ok(Math.abs(r.heat - r.i ** 2 * 250) < 1e-10)
    assert.equal(renderSound({ network, state, time: 0 }, 0.025).peak > 0, dc === 5)
  }
  c.parts[1].params = { series: 8, inductance: 0.001 }
  const { network, result: state } = operatingPoint(c, l)
  assert.equal(renderSound({ network, state, time: 0 }, 0.02).peak, 0)
  const high = structuredClone(speaker.circuit)
  high.parts[0].params!.freq = 22000
  assert.throws(() => renderSound({ network: electricalGraph(high, l), state, time: 0 }), /soundLimit/)
})
test('variable capacitance and inductance shift the response and preserve charge and flux when adjusted', () => {
  const c = labSheet('analog', translate(0)).circuit
  const target = c.parts[2]
  const gain = () => acSweep(operatingPoint(c, l), 'V1', 'V2.P', 'V2.N', 1000, 1100, 2)[0].gain
  target.type = 'varcap'
  const g = gain()
  target.params!.tuning = 20
  assert.ok(gain() > g)
  function change(p: Part, tag: string) {
    const network = electricalGraph(c, l)
    const state = solveNetwork(network, 0.0001, 0.0001)
    const before = state.memory.get(p.id + tag)!
    assert.ok(Math.abs(before) > 1e-12)
    p.params!.tuning = 80
    const after = solveNetwork(network, 0.0001 + 1e-14, 1e-14, state).memory.get(p.id + tag)!
    assert.ok(Math.abs(after / before - 1) < 1e-5)
  }
  change(target, '@charge')
  target.type = 'varind'
  target.params = { inductance: 0.1, series: 1 }
  const high = gain()
  target.params.tuning = 20
  assert.ok(gain() < high)
  change(target, '@flux')
})
