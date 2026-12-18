import test from 'node:test'
import assert from 'node:assert/strict'
import { part, wire, type Circuit } from '../src/core/model'
import { compile, solve } from '../src/simulation/digital'
import { signalPaths } from '../src/simulation/signalPaths'

const device = (type: string, id: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
const link = (a: string, b: string, id: string) => {
  const pin = (s: string) => {
    const [id, pin] = s.split('.')
    return { id, pin }
  }
  return { ...wire(pin(a), pin(b)), id }
}
function run(c: Circuit) {
  const graph = compile(c, new Map())
  const { result, drivers } = solve(graph)
  return { ...result, directions: signalPaths(c.wires, graph, result.values, drivers) }
}
test('directed high signal follows fan-out to inputs and skips the dead branch regardless of draw direction', () => {
  const c = {
    parts: [
      device('high', 'S'),
      device('junction', 'J'),
      device('junction', 'stub'),
      device('output', 'Q'),
      device('output', 'T'),
    ],
    wires: [
      link('J.J', 'S.Y', 'trunk'),
      link('Q.A', 'J.J', 'reverse'),
      link('J.J', 'T.A', 'direct'),
      link('J.J', 'stub.J', 'open'),
    ],
  }
  const result = run(c)
  assert.equal(result.values.get('stub.J'), '1')
  assert.deepEqual(Object.fromEntries(result.directions), { trunk: -1, reverse: -1, direct: 1 })
  c.parts[0] = device('low', 'S')
  assert.equal(run(c).directions.size, 0)
})
test('bus with a disabled output resolves its driver and never animates floating, ambiguous or conflicting signals', () => {
  const c = {
    parts: [
      device('high', 'A'),
      device('high', 'B'),
      device('low', 'L'),
      device('tri', 'T'),
      device('output', 'O'),
    ],
    wires: [
      link('A.Y', 'T.A', 'data'),
      link('L.Y', 'T.EN', 'enable'),
      link('T.Y', 'O.A', 'disabled'),
      link('B.Y', 'O.A', 'driven'),
    ],
  }
  assert.deepEqual(Object.fromEntries(run(c).directions), { data: 1, driven: 1 })
  c.wires[1] = link('A.Y', 'T.EN', 'enable')
  const both = run(c)
  assert.equal(both.values.get('O.A'), '1')
  assert.deepEqual(Object.fromEntries(both.directions), { data: 1, enable: 1 })
  c.parts[1] = device('low', 'B')
  const conflict = run(c)
  assert.equal(conflict.values.get('O.A'), 'X')
  assert.equal(conflict.issues[0], 'conflict')
  assert.ok(['B', 'T'].includes(conflict.problem!.id))
  assert.deepEqual(Object.fromEntries(conflict.directions), { data: 1, enable: 1 })
  c.wires.pop()
  c.wires[1] = link('L.Y', 'T.EN', 'enable')
  const floating = run(c)
  assert.equal(floating.values.get('O.A'), 'Z')
  assert.equal(floating.issues[0], 'floating')
  assert.deepEqual(floating.problem, { id: 'O', pin: 'A' })
  assert.deepEqual(Object.fromEntries(floating.directions), { data: 1 })
})
