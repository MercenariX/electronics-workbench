import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runTarget, runCircuit, sameTopology } from '../src/core/runScope'
import { part, wire, type Definition, type Circuit } from '../src/core/model'
import { simulate } from '../src/simulation/digital'
const device = (type: string, id: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
const link = (a: string, b: string, id: string) => ({
  ...wire({ id: a, pin: 'Y' }, { id: b, pin: 'A' }),
  id,
})
const board: Circuit = {
  parts: [
    device('high', 'A'),
    device('output', 'B'),
    device('low', 'C'),
    device('output', 'D'),
    device('region', 'tag'),
  ],
  wires: [link('A', 'B', 'one'), link('C', 'D', 'two')],
}
test('selection includes complete wiring, omits overlapping neighbours, ignores annotations', () => {
  for (const ids of [['A'], ['one'], ['tag', 'B'], ['A', 'B']]) {
    const target = runTarget(board, new Map(), undefined, ids)
    assert.deepEqual(target.members, new Set(['A', 'B', 'one']))
    assert.equal(target.expanded, ids.length === 2 && ids.includes('A') ? false : true)
    const result = simulate(runCircuit(board, target), new Map()).result
    assert.equal(result.values.get('B.A'), '1')
    assert.equal(result.values.has('D.A'), false)
  }
  assert.equal(runTarget(board, new Map(), 'digital', []).prompt, 'chooseRunTarget')
  assert.deepEqual(
    runTarget(board, new Map(), 'digital', ['tag']).members,
    new Set(['A', 'B', 'C', 'D', 'one', 'two']),
  )
  assert.deepEqual(runTarget(board, new Map(), 'digital', ['A', 'D']), {})
})
test('selected hierarchy evaluates its own definition and omits the neighbouring instance', () => {
  const def: Definition = {
    id: 'inverter',
    name: 'Inverter',
    version: 1,
    description: '',
    circuit: {
      parts: [device('input', 'I'), device('not', 'N'), device('output', 'O')],
      wires: [link('I', 'N', 'WI'), link('N', 'O', 'WO')],
    },
    ports: [
      { id: 'A', name: 'A', dir: 'in', target: { id: 'I', pin: 'Y' } },
      { id: 'Y', name: 'Y', dir: 'out', target: { id: 'O', pin: 'A' } },
    ],
  }
  const lib = new Map([[def.id, def]])
  const c = {
    parts: [
      device('high', 'H'),
      device('inverter', 'U1'),
      device('inverter', 'U2'),
      device('output', 'Q'),
    ],
    wires: [link('H', 'U1', 'W1'), link('U1', 'Q', 'W2')],
  }
  const result = simulate(runCircuit(c, runTarget(c, lib, 'digital', ['U1'])), lib).result
  assert.deepEqual(result.issues, [])
  assert.equal(result.values.get('Q.A'), '0')
  assert.equal(result.values.has('U2.Y'), false)
})
test('topology distinguishes rewiring and device changes from an inspection edit', () => {
  assert.ok(
    sameTopology(board, { ...board, parts: board.parts.map((p) => ({ ...p, x: 100, ref: 'new' })) }),
  )
  assert.ok(!sameTopology(board, { ...board, wires: [link('A', 'D', 'one'), board.wires[1]] }))
  assert.ok(!sameTopology(board, { ...board, parts: board.parts.map((p) => ({ ...p, impl: 'new' })) }))
})

test('open pencil strokes do not prompt for a separate simulation scope', () => {
  const v = device('dcv', 'V')
  const r = device('resistor', 'R')
  const g = device('ground', 'G')
  const a = { ...device('junction', 'J1'), domain: 'analog' as const, looseEnd: true as const }
  const b = { ...device('junction', 'J2'), domain: 'analog' as const, looseEnd: true as const }
  const stub = { ...wire({ id: a.id, pin: 'J' }, { id: b.id, pin: 'J' }), drawn: true as const }
  const c = {
    parts: [a, b, v, r, g],
    wires: [
      wire({ id: v.id, pin: 'P' }, { id: r.id, pin: 'P' }),
      wire({ id: r.id, pin: 'N' }, { id: g.id, pin: 'G' }),
      stub,
    ],
  }
  const scope = runTarget(c, new Map(), 'analog', [])
  assert.equal(scope.prompt, undefined)
  assert.ok(scope.members?.has(v.id))
  assert.ok(!scope.members?.has(a.id))
  assert.equal(runTarget(c, new Map(), 'analog', [stub.id]).prompt, 'wrongRunTarget')
  const branch = wire({ id: r.id, pin: 'P' }, { id: a.id, pin: 'J' })
  c.wires.push(branch)
  assert.deepEqual(runTarget(c, new Map(), 'analog', [stub.id]), {})
})
