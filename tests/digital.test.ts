import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/core/example'
import { part, wire } from '../src/core/model'
import { simulate, evaluate } from '../src/simulation/digital'
const l = new Map()
test('full adder has the correct sum and carry in all eight cases', () => {
  for (let n = 0; n < 8; n++) {
    const c = example().sheets[0].circuit
    let total = 0
    for (let i = 0; i < 3; i++) {
      c.parts[i].level = (n >> i) & 1 ? 1 : 0
      total += c.parts[i].level
    }
    const { values, issues } = simulate(c, l).result
    assert.deepEqual(issues, [])
    assert.equal(+values.get('Sum.A')!, total % 2)
    assert.equal(+values.get('Cout.A')!, total >> 1)
  }
})
test('undefined inputs, high impedance and conflicting drivers', () => {
  assert.deepEqual(evaluate('tri', ['1', '0']), ['Z'])
  assert.deepEqual(evaluate('and', ['0', 'X']), ['0'])
  const c = example().sheets[0].circuit
  c.wires.push(wire({ id: 'A', pin: 'Y' }, { id: 'B', pin: 'Y' }))
  assert.ok(simulate(c, l).result.issues.includes('conflict'))
})
test('clocked D flip-flop samples a rising edge', () => {
  const p = (id: string, type: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
  const w = (id: string, pin: string) => wire({ id, pin: 'Y' }, { id: 'D', pin })
  const c = {
    parts: [p('H', 'high'), p('C', 'clock'), p('D', 'dff')],
    wires: [w('H', 'D'), w('C', 'CLK')],
  }
  const a = simulate(c, l)
  assert.equal(a.result.values.get('D.Q'), '0')
  assert.equal(simulate(c, l, 2, a.state).result.values.get('D.Q'), '1')
})
test('a wire crossing alone cannot deliver a signal', () => {
  const c = example().sheets[0].circuit
  const a = simulate(c, l).result.values
  assert.equal(a.get('J1.J'), '1')
  assert.equal(a.get('J2.J'), '0')
  c.wires.push(wire({ id: 'J1', pin: 'J' }, { id: 'J2', pin: 'J' }))
  assert.equal(simulate(c, l).result.values.get('J2.J'), 'X')
})
test('a floating terminal is diagnosed and Z never becomes a fabricated low output', () => {
  const p = part('buf', { x: 10, y: 10 }, 'BUF')
  const r = simulate({ parts: [p], wires: [] }, l).result
  assert.ok(r.issues.includes('floating'))
  assert.equal(r.values.get(p.id + '.A'), 'Z')
  assert.equal(r.values.get(p.id + '.Y'), 'X')
})
