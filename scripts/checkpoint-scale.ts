import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { mark } from '../src/core/checkpoints'
import { readFile, serialize } from '../src/core/packages'
const base = readFileSync('.cache/chain.ewb', 'utf8')
const project = readFile(base)
assert.ok(project.format === 'ewb')
let doc = project
const n = 24
for (let i = 0; i < n; i++) {
  const tab = doc.sheets[0]
  const parts = tab.circuit.parts.slice()
  const index = i * 128 + 1
  parts[index] = { ...parts[index], label: 'Change ' + i }
  doc = mark({ ...doc, sheets: [{ ...tab, circuit: { ...tab.circuit, parts } }] }, 'Change ' + i)
}
const start = performance.now()
const text = serialize(doc)
const saved = performance.now()
const copy = readFile(text)
const loaded = performance.now()
assert.ok(copy.format === 'ewb')
const snapshots = copy.checkpoints!
assert.equal(snapshots.length, n)
const first = snapshots[0].state.sheets[0].circuit
for (let i = 0; i < n; i++) {
  const c = snapshots[i].state.sheets[0].circuit
  assert.equal(c.wires[1024], first.wires[1024])
  assert.equal(c.parts[9000], first.parts[9000])
  assert.equal(c.parts[128 * i + 1].label, 'Change ' + i)
  assert.equal(c.parts[128 * (i + 1) + 1].label, '')
}
assert.ok(text.length < base.length * 1.25)
console.log(
  JSON.stringify({
    checkpoints: n,
    differentEdits: n,
    bytes: Buffer.byteLength(text),
    saveAndVerify: Math.round(saved - start),
    load: Math.round(loaded - saved),
  }),
)
