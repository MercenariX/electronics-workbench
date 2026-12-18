import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { part, wire, geometry, type Circuit } from '../src/core/model'
import { compile, solve } from '../src/simulation/digital'
const count = 5000
const c: Circuit = { parts: [], wires: [] }
for (let i = 0; i <= count; i++) {
  const id = 'p' + i
  c.parts.push({ ...part(i ? 'not' : 'high', { x: i * 180, y: 0 }, id), id })
  if (i) c.wires.push(wire({ id: 'p' + (i - 1), pin: 'Y' }, { id, pin: 'A' }))
}
const l = new Map()
const graph = compile(c, l)
function time(name: string, fn: () => unknown) {
  fn()
  const values = Array.from({ length: 11 }, () => {
    const a = performance.now()
    fn()
    return performance.now() - a
  }).sort((a, b) => a - b)
  console.log(name, values[5].toFixed(2), 'ms')
}
console.log(process.version, process.arch, count, 'inverters, one source, 11 trials after warmup')
time('Geometry', () => geometry(c, l))
time('Compile', () => compile(c, l))
time('Settle', () => assert.equal(solve(graph).result.values.get('p' + count + '.Y'), '1'))
