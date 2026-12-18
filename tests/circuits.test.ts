import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildExample, circuitGroups, type ExampleId } from '../src/core/circuits'
import { translate } from '../src/locales/catalog'
import { geometry, project } from '../src/core/model'
import { serialize, readFile } from '../src/core/packages'
import { simulate, type Memory } from '../src/simulation/digital'
import { prepare, advance, type Sample } from '../src/simulation/timeline'
import { operatingPoint, frequencyPoint } from '../src/simulation/frequency'
import { runCircuit, runTarget } from '../src/core/runScope'
const lib = new Map()
function load(id: ExampleId) {
  const s = buildExample(id, translate(0))
  const d = readFile(serialize(project('Test', s)))
  assert.ok(d.format === 'ewb')
  return d.sheets[0]
}
for (const id of Object.values(circuitGroups).flat()) {
  test('library example ' + id + ' opens as one wired circuit with orthogonal routes', () => {
    const s = load(id),
      c = s.circuit,
      g = geometry(c, lib)
    assert.ok(!runTarget(c, lib, s.mode, []).prompt)
    assert.equal(g.routes.size, c.wires.length)
    for (const path of g.routes.values())
      for (let j = 1; j < path.length; j++)
        assert.ok(path[j].x === path[j - 1].x || path[j].y === path[j - 1].y)
    for (let lang = 0; lang < 4; lang++) assert.ok(buildExample(id, translate(lang)).name.length)
  })
}
function runner(id: ExampleId) {
  const c = load(id).circuit
  let memory: Memory | undefined
  return (tick: number, input: Record<string, 0 | 1> = {}) => {
    for (const p of c.parts) if (input[p.id] != null) p.level = input[p.id]
    const next = simulate(c, lib, tick, memory)
    memory = next.state
    assert.deepEqual(next.result.issues, [])
    return ['Q.A', 'Qbar.A'].map((pin) => next.result.values.get(pin)).join('')
  }
}
test('asynchronous active-low SR, active-high gated SR, hold and forbidden inputs', () => {
  const sr = runner('srExample')
  assert.equal(sr(0), '01')
  assert.equal(sr(1, { S: 0 }), '10')
  assert.equal(sr(2, { S: 1 }), '10')
  assert.equal(sr(3, { R: 0 }), '01')
  assert.equal(sr(4, { S: 0 }), '11')
  assert.equal(sr(5, { R: 1 }), '10')
  const gated = runner('clockedSrExample')
  assert.equal(gated(0, { S: 1 }), '01')
  assert.equal(gated(2), '10')
  assert.equal(gated(3, { S: 0 }), '10')
  assert.equal(gated(4, { R: 1 }), '10')
  assert.equal(gated(6), '01')
  assert.equal(gated(7, { S: 1 }), '11')
})
test('D samples on rising edge, master-slave transfers on falling edge', () => {
  const d = runner('dExample'),
    ms = runner('masterExample')
  assert.equal(d(0), '0')
  assert.equal(ms(0), '0')
  assert.equal(d(2), '1')
  assert.equal(ms(2), '0')
  assert.equal(d(4, { D: 0 }), '1')
  assert.equal(ms(4, { D: 0 }), '1')
  assert.equal(d(6), '0')
  assert.equal(ms(6), '1')
  assert.equal(ms(8), '0')
})
test('JK holds, sets, resets, toggles once per falling edge', () => {
  const jk = runner('jkExample')
  assert.equal(jk(0), '0')
  let i = 0,
    v = '0'
  for (const [J, K, next] of [
    [1, 0, '1'],
    [0, 0, '1'],
    [0, 1, '0'],
    [1, 1, '1'],
    [1, 1, '0'],
  ] as const) {
    assert.equal(jk((i += 2), { J, K }), v)
    assert.equal(jk((i += 2)), next)
    v = next
  }
})
test('frequency dividers hold their ratios over 24 input cycles', () => {
  for (const [id, n] of [
    ['divTwo', 2],
    ['divThree', 3],
  ] as const) {
    const get = runner(id)
    let last = '0',
      rises = 0
    for (let i = 0; i < 96; i++) {
      const value = get(i)
      if (value === '1' && last === '0') rises++
      last = value
    }
    assert.equal(rises, 24 / n)
  }
})
test('divider in a sheet with an unrelated circuit, and RC cutoff', () => {
  const s = load('dividerExample')
  const other = load('divTwo')
  const all = {
    parts: [...s.circuit.parts, ...other.circuit.parts],
    wires: [...s.circuit.wires, ...other.circuit.wires],
  }
  const c = runCircuit(all, runTarget(all, lib, 'analog', ['R2']))
  assert.equal(c.parts.length, 4)
  assert.ok(Math.abs(operatingPoint(c, lib).result.readings.get('R2')!.v - 2.5) < 0.0001)
  const bias = operatingPoint(load('rcExample').circuit, lib)
  const point = frequencyPoint(bias, 'V1', 'C1.P', 'C1.N', 1 / (2 * Math.PI * 1e-4))
  assert.ok(Math.abs(point.gain - Math.SQRT1_2) < 0.0001)
  assert.ok(Math.abs(point.phase + 45) < 0.01)
  const high = operatingPoint(load('rcHighPass').circuit, lib)
  const atCutoff = frequencyPoint(high, 'V1', 'R1.P', 'R1.N', 1 / (2 * Math.PI * 1e-4))
  assert.ok(Math.abs(atCutoff.gain - Math.SQRT1_2) < 0.0001)
  assert.ok(Math.abs(atCutoff.phase - 45) < 0.01)
  assert.ok(frequencyPoint(high, 'V1', 'R1.P', 'R1.N', 10).gain < 0.01)
  assert.ok(frequencyPoint(high, 'V1', 'R1.P', 'R1.N', 100000).gain > 0.99)
})
test('LED and transistor switches respond in two cycles at opposite gate polarities', () => {
  for (const id of ['ledExample', 'mosSwitch', 'nmos', 'pmos'] as const) {
    const s = load(id),
      schedule = prepare(s, lib)
    let last: Sample | undefined
    for (let i = 0; i < 64; i++) {
      last = advance(schedule, i, last)
      if (i % 16 !== 5) continue
      const lamp = id === 'ledExample' || id === 'mosSwitch'
      const current = Math.abs(last.elec!.readings.get(lamp ? 'D1' : 'Q1')!.i)
      const on = i % 32 < 16 !== (id === 'pmos')
      if (on) assert.ok(current > (lamp ? 0.008 : 0.004) && current < 0.01)
      else assert.ok(current < 1e-6)
    }
  }
})

// Run the actual editable sheet after a save/reopen. The named pins are sampled
// once per clock cycle, after the ripple stages have settled.
function words(id: ExampleId, pins: string[], count: number, change: Record<string, 0 | 1> = {}) {
  const c = load(id).circuit
  const period = c.parts.find((p) => p.type === 'clock')!.period!
  let memory: Memory | undefined
  const values: number[] = []
  for (let tick = 0; tick <= count * period * 2; tick++) {
    if (tick === 2 * period + 1) for (const p of c.parts) if (p.id in change) p.level = change[p.id]
    const next = simulate(c, lib, tick, memory)
    memory = next.state
    assert.deepEqual(next.result.issues, [], id + ' at ' + tick)
    if (tick % (2 * period) !== 0) continue
    const bits = pins.map((pin) => next.result.values.get(pin))
    for (const bit of bits) assert.ok(bit === '0' || bit === '1', id + ' at ' + tick + ': ' + bits)
    values.push(parseInt(bits.reverse().join(''), 2))
  }
  return values
}
const q = ['Q0.A', 'Q1.A', 'Q2.A', 'Q3.A']
test('gallery counters settle, carry, wrap and obey the direction switch', () => {
  const n = Array.from({ length: 18 }, (_, i) => i)
  for (const id of ['syncEx', 'ripple4Ex'] as const)
    assert.deepEqual(
      words(id, q, 17),
      n.map((i) => i % 16),
    )
  assert.deepEqual(words('ripple8Ex', [...q, 'Q4.A', 'Q5.A', 'Q6.A', 'Q7.A'], 17), n)
  assert.deepEqual(
    words(
      'grayEx',
      q.map((pin) => pin.replace('Q', 'G')),
      17,
    ),
    n.map((i) => (i % 16) ^ ((i % 16) >> 1)),
  )
  assert.deepEqual(
    words('decadeEx', q, 17),
    n.map((i) => i % 10),
  )
  assert.deepEqual(words('johnsonEx', q, 8), [0, 1, 3, 7, 15, 14, 12, 8, 0])
  const buses = ['Q0', 'Q1'].flatMap((id) => ['.A', '.A1', '.A2', '.A3'].map((pin) => id + pin))
  assert.deepEqual(
    words('ringEx', buses, 17),
    n.map((i) => (1 << (i % 4)) + (16 << ((i >> 2) % 4))),
  )
  assert.deepEqual(words('upDownEx', q, 4, { DOWN: 1 }), [0, 1, 0, 15, 14])
})
test('gallery clocked RAM, serial and parallel shifts, and traffic light states', () => {
  assert.deepEqual(words('sramEx', q, 3, { WE: 0, D0: 0, D3: 0 }), [0, 9, 9, 9])
  assert.deepEqual(words('sipoEx', q, 5), [0, 1, 3, 6, 13, 10])
  assert.deepEqual(words('pisoEx', ['Q3.A'], 5, { LOAD: 0 }), [0, 1, 1, 0, 1, 0])
  assert.deepEqual(words('universalEx', q, 4, { S0: 0 }), [0, 13, 6, 3, 1])
  assert.deepEqual(words('trafficEx', ['RED.A', 'AMBER.A', 'GREEN.A'], 8), [1, 1, 1, 1, 4, 4, 4, 2, 1])
})
test('all five TD4 gallery programs fetch from the wired ROM and drive OUT', () => {
  const out = ['CPU.O0', 'CPU.O1', 'CPU.O2', 'CPU.O3']
  assert.deepEqual(words('strobeEx', out, 5), [0, 15, 0, 0, 15, 0])
  assert.deepEqual(words('tdCountEx', out, 7), [0, 0, 0, 0, 1, 1, 1, 2])
  assert.deepEqual(words('tdDownEx', out, 8), [0, 0, 15, 15, 15, 14, 14, 14, 13])
  assert.deepEqual(words('tdUpDownEx', out, 17), [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1, 0])
  assert.deepEqual(words('tdAddEx', out, 7), [0, 0, 0, 0, 2, 2, 2, 4])
})
test('DRAM cell charges, leaks through 330 kΩ and refreshes on the next word line pulse', () => {
  const s = load('dramEx'),
    schedule = prepare(s, lib)
  let last: Sample | undefined
  for (let i = 0; i <= 65; i++) {
    last = advance(schedule, i, last)
    const v = last.elec!.readings.get('C')!.v
    if (i === 15 || i === 65) assert.ok(Math.abs(v - 5) < 0.001)
    if (i >= 16 && i < 64) assert.ok(Math.abs(v - 5 * (1 + 1 / 128 / 0.33) ** (15 - i)) < 0.002)
  }
})
