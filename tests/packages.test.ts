import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/core/example'
import { library, part, type Definition, uid, wire } from '../src/core/model'
import { portList, fragment, merge, bundle, readFile, serialize, compatible } from '../src/core/packages'
import { simulate } from '../src/simulation/digital'
import { store, restore, backup } from '../src/core/storage'
const p = example(),
  c = p.sheets[0].circuit
const d: Definition = {
  name: 'Full',
  version: 1,
  id: uid(),
  description: '',
  circuit: c,
  ports: portList(c),
}
const l = library([d])
test('portable boundary and versioned file validation', () => {
  const cut = fragment(c, ['U1'], l)
  assert.equal(cut.parts.length, 4)
  cut.parts[0].color = '#ffded2'
  const out = readFile(serialize(bundle(cut, l)))
  assert.ok(out.format === 'ewbs')
  assert.equal(out.circuit.parts[0].color, '#ffded2')
  assert.equal(readFile(JSON.stringify({ ...p, version: 0 })).version, 1)
  for (const data of [
    null,
    { ...p, version: 2 },
    { ...p, active: 'oops' },
    { ...p, script: 'x' },
    bundle(cut, l),
  ]) {
    if (data && 'circuit' in data) data.circuit.parts[0].type = 'missing'
    assert.throws(() => readFile(JSON.stringify(data)))
  }
})
test('nested circuits package all dependencies and compute independently', () => {
  const sub = part(d.id, { x: 0, y: 0 }, 'U1')
  const ios = c.parts.filter((p) => ['input', 'output'].includes(p.type))
  const circuit = {
    parts: [sub, ...ios],
    wires: d.ports.map((port) => wire(port.target, { id: sub.id, pin: port.id })),
  }
  const top = { ...d, id: uid(), name: 'Wrapped', circuit }
  const outer = { ...circuit, parts: [{ ...sub, type: top.id }, ...ios] }
  const pkg = bundle(outer, library([top, d]))
  assert.equal(pkg.defs.length, 2)
  assert.equal(simulate(outer, library(pkg.defs)).result.values.get('Sum.A'), '1')
  assert.equal(merge([d], pkg).defs.length, 2)
  const other = merge([{ ...d, name: 'Another' }], pkg)
  assert.equal(other.defs.length, 3)
  assert.equal(simulate(other.circuit, library(other.defs)).result.values.get('Sum.A'), '1')
  assert.ok(compatible(d, { ...d, version: 2 }))
  assert.throws(() => serialize({ ...pkg, defs: [top, { ...d, circuit: outer }] }))
})
test('autosave, previous revision, migration and corrupt file', () => {
  const m = new Map(),
    s = { getItem: (k: string) => m.get(k), setItem: (k: string, v: string) => m.set(k, v) }
  store(p, s)
  store({ ...p, name: 'Next' }, s)
  assert.equal(restore(undefined, s)?.name, 'Next')
  assert.equal(restore(backup, s)?.name, p.name)
  assert.throws(() => readFile('!!!'))
})
