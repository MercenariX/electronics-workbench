import test from 'node:test'
import assert from 'node:assert/strict'
import { part, wire, project, sheet, type Circuit } from '../src/core/model'
import { chipPins, type LogicChip } from '../src/core/logicChips'
import { readFile, serialize } from '../src/core/packages'
import { simulate, type Memory } from '../src/simulation/digital'
import { vector, numberOf } from '../src/simulation/logic'

function device(type: LogicChip, params?: Record<string, number>) {
  const chip = { ...part(type, { x: 0, y: 0 }, 'U'), id: 'U', params }
  const c: Circuit = { parts: [chip], wires: [] }
  const [ins, outs] = chipPins[type]
  ins.forEach((pin, i) => {
    const id = 'in' + pin
    c.parts.push({ ...part('input', { x: -200, y: i * 90 }, id), id })
    c.wires.push(wire({ id, pin: 'Y' }, { id: 'U', pin }))
  })
  const doc = readFile(serialize(project('Chip', sheet(type, c))))
  if (doc.format !== 'ewb') throw Error('project file expected')
  const run = doc.sheets[0].circuit
  let time = 0,
    prev: Memory | undefined
  const sample = (v: Record<string, number> = {}) => {
    for (const [id, val] of Object.entries(v)) {
      const input = run.parts.find((p) => p.id === 'in' + id)
      if (!input) throw Error('missing input ' + id)
      input.level = val ? 1 : 0
    }
    const { state, result } = simulate(run, new Map(), time++, prev)
    assert.deepEqual(result.issues, [])
    prev = state
    const bits = outs.map((pin) => result.values.get('U.' + pin)!)
    return { n: numberOf(bits.slice(0, 4)), bits }
  }
  const edge = (v: Record<string, number> = {}) => {
    sample({ ...v, CLK: 0 })
    return sample({ CLK: 1 })
  }
  return { edge, sample }
}
function pins(n: number, stem = 'D', length = 4) {
  return Object.fromEntries(vector(n, length).map((b, i) => [stem + i, Number(b)]))
}
test('9316 parallel load, enable, terminal count, wrap and asynchronous clear', () => {
  const { edge, sample } = device('count9316')
  assert.equal(edge({ ...pins(14), CLRn: 1, LDn: 0 }).n, 14)
  assert.equal(edge({ LDn: 1, ENP: 1 }).n, 14)
  const full = edge({ ENT: 1 })
  assert.equal(full.n, 15)
  assert.equal(full.bits[4], '1')
  assert.equal(edge().n, 0)
  assert.equal(edge().n, 1)
  assert.equal(sample({ CLRn: 0 }).n, 0)
})
test('74177 has independent falling-edge A and B sections and parallel preset', () => {
  const { sample } = device('count74177')
  assert.equal(sample({ ...pins(6), CLRn: 1, LDn: 0 }).n, 6)
  assert.equal(sample({ LDn: 1, CKA: 1, CKB: 1 }).n, 6)
  assert.equal(sample({ CKA: 0 }).n, 7)
  assert.equal(sample({ CKB: 0 }).n, 9)
  assert.equal(sample({ CLRn: 0 }).n, 0)
})
for (const [type, top] of [
  ['count74192', 9],
  ['count74193', 15],
] as const)
  test(type + ' up and down clocks, carry, borrow, wrap and direction', () => {
    const { sample } = device(type)
    assert.equal(sample({ ...pins(top), LDn: 0, UP: 1, DN: 1 }).n, top)
    assert.equal(sample({ LDn: 1, UP: 0 }).bits[4], '0')
    assert.equal(sample({ UP: 1 }).n, 0)
    assert.equal(sample({ DN: 0 }).bits[5], '0')
    assert.equal(sample({ DN: 1 }).n, top)
    assert.equal(sample({ CLR: 1 }).n, 0)
  })
test('universal shift register loads, holds, shifts both ways and clears independently', () => {
  const a = device('shift4'),
    b = device('shift4', { initialValue: 6 })
  assert.equal(a.edge({ ...pins(9), S0: 1, S1: 1 }).n, 9)
  assert.equal(a.edge({ S0: 0, S1: 0 }).n, 9)
  assert.equal(a.edge({ S0: 1, SI0: 1 }).n, 3)
  assert.equal(a.edge({ S0: 0, S1: 1, SI3: 1 }).n, 9)
  assert.equal(a.sample({ RST: 1 }).n, 0)
  assert.equal(b.edge().n, 6)
})
test('all 16 RAM addresses keep distinct words, read asynchronously and release outputs', () => {
  const a = device('sram16'),
    b = device('sram16')
  for (let i = 0; i < 16; i++) a.edge({ ...pins(i, 'A'), ...pins(i ^ 7), WE: 1, OE: 1 })
  for (let i = 0; i < 16; i++) assert.equal(a.sample({ ...pins(i, 'A'), WE: 0 }).n, i ^ 7)
  assert.equal(b.sample({ OE: 1 }).n, 0)
  assert.equal(a.sample({ OE: 0 }).bits.join(''), 'ZZZZ')
})
test('program ROM and TD4 execute add, output, JNC taken and skipped and external input', () => {
  const code = [0x7f, 0x51, 0xe7, 0x52, 0x90, 0xe7, 0xb4, 0x62, 0x90, 0xf0]
  const { edge } = device('td4')
  const rom = device('program16', Object.fromEntries(code.map((v, i) => ['word' + i, v])))
  let pc = 0
  const observed = []
  for (let cycle = 0; cycle < 9; cycle++) {
    const opcode = numberOf(rom.sample(pins(pc, 'A')).bits)
    const { bits, n } = edge({ ...pins(opcode, 'D', 8), ...pins(7, 'IN') })
    observed.push([pc, numberOf(bits.slice(4, 8))])
    pc = n
  }
  assert.deepEqual(observed, [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 2],
    [5, 2],
    [7, 2],
    [8, 9],
    [9, 9],
  ])
  assert.equal(pc, 0)
})
test('sequence playback, segment decoding, splitter and direction-controlled tri-state buses', () => {
  const s = device('sequence16', { bitPattern: 5, sequenceLength: 3 })
  assert.deepEqual(
    [s.sample({ EN: 1 }), s.edge(), s.edge(), s.edge()].map((x) => x.bits.join('')),
    ['10', '00', '11', '10'],
  )
  const display = device('hexDecoder')
  assert.equal(numberOf(display.sample(pins(0)).bits), 0x3f)
  assert.equal(numberOf(display.sample(pins(10)).bits), 0x77)
  const split = device('split8')
  for (let n = 0; n < 256; n++) assert.equal(numberOf(split.sample(pins(n, 'D', 8)).bits), n)
  const bus = device('transceiver4')
  assert.equal(bus.sample({ ...pins(10, 'A'), ...pins(7, 'B'), DIR: 1 }).bits.join(''), 'ZZZZ0101')
  assert.equal(bus.sample({ DIR: 0 }).bits.join(''), '1110ZZZZ')
  assert.equal(bus.sample({ OEn: 1 }).bits.join(''), 'ZZZZZZZZ')
})
