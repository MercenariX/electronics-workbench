import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawDefinition, type DrawBlock } from '../src/core/drawBlocks'
import { empty, library, part, project, sheet, wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { translate } from '../src/locales/catalog'
import { simulate } from '../src/simulation/digital'

function fixture(type: DrawBlock, copies: number) {
  const def = drawDefinition(type, translate(0))
  const c = empty()
  for (let i = 0; i < copies; i++) {
    const instance = { ...part(type, { x: i * 300, y: 0 }, 'U' + i), id: 'U' + i }
    c.parts.push(instance)
    for (const port of def.ports.filter((p) => p.dir === 'in')) {
      const id = port.id + i
      c.parts.push({ ...part('input', { x: -180, y: 30 }, id), id })
      c.wires.push(wire({ id, pin: 'Y' }, { id: instance.id, pin: port.id }))
    }
  }
  const saved = readFile(serialize({ ...project('Draw blocks', sheet('Main', c)), defs: [def] }))
  assert.equal(saved.format, 'ewb')
  if (saved.format !== 'ewb') throw Error('expected native format')
  assert.deepEqual(saved.defs[0].circuit, JSON.parse(JSON.stringify(def.circuit)))
  return { c: saved.sheets[0].circuit, l: library(saved.defs) }
}

test('native half adder round-trips with inspectable XOR/AND internals and all binary results', () => {
  const { c, l } = fixture('draw-half-adder', 1)
  assert.deepEqual(
    l.get('draw-half-adder')!.circuit.parts.map((p) => p.type),
    ['input', 'input', 'xor', 'and', 'output', 'output'],
  )
  for (const a of [0, 1] as const)
    for (const b of [0, 1] as const) {
      c.parts[1].level = a
      c.parts[2].level = b
      const { values, issues } = simulate(c, l).result
      assert.deepEqual(issues, [])
      assert.equal(values.get('U0.S'), String(a ^ b))
      assert.equal(values.get('U0.C'), String(a & b))
    }
})

test('native JK instances share one implementation but not state', () => {
  const { c, l } = fixture('draw-jk', 2)
  const set = (id: string, value: 0 | 1) => {
    c.parts.find((p) => p.id === id)!.level = value
  }
  let state: ReturnType<typeof simulate>['state'] | undefined
  let tick = 0
  function step(a: string, b: string) {
    const r = simulate(c, l, tick++, state)
    state = r.state
    assert.deepEqual(r.result.issues, [])
    assert.deepEqual(
      ['U0.Q', 'U1.Q', 'U0.Qbar', 'U1.Qbar'].map((k) => r.result.values.get(k)),
      [a, b, a === '1' ? '0' : '1', b === '1' ? '0' : '1'],
    )
  }
  step('0', '0')
  set('J0', 1)
  set('CLK0', 1)
  step('0', '0')
  set('CLK0', 0)
  step('1', '0')
  set('K0', 1)
  set('J1', 1)
  set('CLK0', 1)
  set('CLK1', 1)
  step('1', '0')
  set('CLK0', 0)
  set('CLK1', 0)
  step('0', '1')
  set('J1', 0)
  set('K1', 1)
  set('CLK1', 1)
  step('0', '1')
  set('CLK1', 0)
  step('0', '0')
})

function trace(type: DrawBlock) {
  const { c, l } = fixture(type, 1)
  let tick = 0
  let state: ReturnType<typeof simulate>['state'] | undefined
  const step = (levels: Record<string, 0 | 1> = {}) => {
    for (const [name, v] of Object.entries(levels)) c.parts.find((p) => p.id === name + '0')!.level = v
    const run = simulate(c, l, tick++, state)
    state = run.state
    assert.deepEqual(run.result.issues, [])
    return (port: string) => run.result.values.get('U0.' + port)
  }
  const edge = (levels: Record<string, 0 | 1> = {}) => {
    step({ ...levels, CLK: 0 })
    return step({ CLK: 1 })
  }
  const bits = (sample: ReturnType<typeof step>) => [3, 2, 1, 0].map((i) => sample('Q' + i)).join('')
  return { step, edge, bits }
}

test('SIPO shifts one stage per rising edge and holds between edges', () => {
  const { step, edge, bits } = trace('draw-sipo4')
  assert.equal(bits(step()), '0000')
  assert.equal(bits(edge({ SIN: 1 })), '0001')
  assert.equal(bits(step({ SIN: 0 })), '0001')
  assert.equal(bits(edge()), '0010')
  assert.equal(bits(edge({ SIN: 1 })), '0101')
  assert.equal(bits(edge({ SIN: 0 })), '1010')
})

test('PISO synchronously loads and shifts MSB first', () => {
  const { step, edge } = trace('draw-piso4')
  assert.equal(step()('SOUT'), '0')
  assert.equal(edge({ LOAD: 1, D3: 1, D2: 0, D1: 1, D0: 1 })('SOUT'), '1')
  assert.deepEqual(
    [edge({ LOAD: 0, SIN: 0 }), edge(), edge(), edge()].map((x) => x('SOUT')),
    ['0', '1', '1', '0'],
  )
})

test('parallel-load counter holds, loads above enable, increments and wraps', () => {
  const { step, edge, bits } = trace('draw-load-count4')
  assert.equal(bits(step()), '0000')
  assert.equal(bits(edge({ LOAD: 1, EN: 0, D3: 1, D2: 1, D1: 1, D0: 0 })), '1110')
  assert.equal(bits(edge({ LOAD: 0, EN: 0 })), '1110')
  assert.equal(bits(edge({ EN: 1 })), '1111')
  assert.equal(bits(edge()), '0000')
  assert.equal(bits(edge()), '0001')
})

test('74157 and 74158 select all four lanes together and differ in active and disabled polarity', () => {
  for (const type of ['draw-74157', 'draw-74158'] as const) {
    const { step } = trace(type)
    for (const SEL of [0, 1] as const) {
      for (const Gbar of [0, 1] as const) {
        for (let word = 0; word < 256; word++) {
          const levels: Record<string, 0 | 1> = { SEL, Gbar }
          for (let i = 0; i < 4; i++) {
            levels['A' + i] = ((word >> i) & 1) as 0 | 1
            levels['B' + i] = ((word >> (4 + i)) & 1) as 0 | 1
          }
          const out = step(levels)
          for (let i = 0; i < 4; i++) {
            const expected = Gbar ? 0 : levels[(SEL ? 'B' : 'A') + i]
            assert.equal(out('Y' + i), String(expected ^ Number(type === 'draw-74158')))
          }
        }
      }
    }
  }
})
test('SR, clocked SR and master-slave are placeable and retain independent active levels and edges', () => {
  for (const type of ['draw-sr', 'draw-gated-sr', 'draw-master'] as const) {
    const { c, l } = fixture(type, 1)
    let memory: ReturnType<typeof simulate>['state'] | undefined
    const value = (index: number, values: Record<string, number>) => {
      for (const [key, v] of Object.entries(values))
        c.parts.find((p) => p.id === key + '0')!.level = v ? 1 : 0
      const r = simulate(c, l, index, memory)
      memory = r.state
      assert.deepEqual(r.result.issues, [])
      return r.result.values.get('U0.Q')
    }
    if (type === 'draw-sr') {
      assert.equal(value(0, { Sn: 0, Rn: 1 }), '1')
      assert.equal(value(1, { Sn: 1 }), '1')
      assert.equal(value(2, { Rn: 0 }), '0')
    } else if (type === 'draw-gated-sr') {
      assert.equal(value(0, { S: 1, R: 0, CLK: 0 }), '0')
      assert.equal(value(1, { CLK: 1 }), '1')
      assert.equal(value(2, { CLK: 0, R: 1, S: 0 }), '1')
      assert.equal(value(3, { CLK: 1 }), '0')
    } else {
      assert.equal(value(0, { D: 1, CLK: 0 }), '0')
      assert.equal(value(1, { CLK: 1 }), '0')
      assert.equal(value(2, { D: 0, CLK: 0 }), '1')
    }
  }
})
