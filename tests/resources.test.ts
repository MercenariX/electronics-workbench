import { test } from 'node:test'
import assert from 'node:assert/strict'
import { project, sheet, library, part, wire } from '../src/core/model'
import { compare, mark, recover, forget } from '../src/core/checkpoints'
import { readFile, serialize, bundle, merge } from '../src/core/packages'
import { cmosLab } from '../src/core/labs'
import { fork } from '../src/core/revisions'
function fixture() {
  const { s, def } = cmosLab()
  const d = project('Saved', s)
  d.defs = [def, fork(def, 'Twin')]
  d.sheets.push({
    ...sheet('Detail', def.circuit),
    source: def.id,
    placement: { parent: s.id, x: 1700, y: -110 },
  })
  return d
}
test('checkpoint restore adds a safety point, shares revisions and preserves newer work', () => {
  const d = fixture(),
    a = mark(d, 'First'),
    s = a.sheets[0]
  assert.equal(a.checkpoints![0].state.sheets, d.sheets)
  const b = {
    ...a,
    sheets: [
      {
        ...s,
        circuit: {
          ...s.circuit,
          parts: s.circuit.parts.map((p, i) => (i === 2 ? { ...p, overrides: { Q3_onR: 1 } } : p)),
        },
      },
      a.sheets[1],
    ],
  }
  const diff = compare(a, b)
  assert.equal(diff.parameters, 1)
  assert.match(diff.details[0], /Q3_onR/)
  const result = recover(b, a.checkpoints![0].id, 'Before restore')
  assert.equal(result.checkpoints?.length, 2)
  assert.equal(result.sheets[0], s)
  assert.equal(result.checkpoints![1].state.sheets, b.sheets)
  const text = serialize(result)
  assert.ok(text.length < JSON.stringify(result).length * 0.55)
  const copy = readFile(text)
  assert.equal(copy.format, 'ewb')
  assert.equal(copy.defs[0].circuit, copy.defs[1].circuit)
  assert.equal(copy.defs[0].circuit, copy.sheets[1].circuit)
  assert.equal(copy.checkpoints![1].state.sheets[0].circuit.parts[2].overrides?.Q3_onR, 1)
  assert.equal(forget(copy, copy.checkpoints![0].id).checkpoints?.length, 1)
  assert.throws(() => recover(copy, 'missing', 'Try'))
  assert.throws(() => mark({ ...copy, checkpoints: Array(24).fill(copy.checkpoints![0]) }, 'Overflow'))
})
test('packed blocks round trip non-default fields, shared materials, image data and wire traces', () => {
  const d = fixture(),
    c = d.sheets[0].circuit
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z/8AAAAASUVORK5CYII='
  for (const def of d.defs) def.image = image
  for (let i = 0; i < 400; i++) {
    const id = 'extra' + i
    c.parts.push({
      ...part('buf', { x: i, y: -i }, 'Z' + i, 'Test'),
      id,
      flip: true,
      turn: 1,
      period: 10,
      w: 88,
      h: 112,
      level: 1,
      heat: { material: {name:"Cu",k:398,density:8960,cp:385,epsilon:0.05,sigma:5.95e7,slope:0} },
    })
    if (i) c.wires.push(wire({ id: 'extra' + (i - 1), pin: 'Y' }, { id, pin: 'A' }, [{ x: 5, y: 11 }]))
  }
  const text = serialize(d)
  assert.equal(JSON.parse(text).version, 2)
  assert.equal(text.split(image).length, 2)
  const round = readFile(text)
  assert.deepEqual(JSON.parse(JSON.stringify(round)), JSON.parse(JSON.stringify(d)))
})
test('reject missing, forward and cyclic pointers, expansion bombs, malformed rows and nested snapshots', () => {
  const d = mark(fixture(), 'Before')
  const packed = JSON.parse(serialize(d))
  for (const r of [
    { ...packed, resources: [] },
    { ...packed, resources: [{ $: 0 }] },
    { ...packed, resources: [{ $: -1 }] },
    { ...packed, resources: [{ $: 1 }, {}] },
    { ...packed, resources: [{ $parts: [[[1]]], $wires: [] }] },
    {
      ...packed,
      resources: ['x'.repeat(1000), ...Array.from({ length: 24 }, (_, i) => [{ $: i }, { $: i }])],
    },
    { ...packed, format: 'ewbs' },
    { ...packed, payload: { ...packed.payload, checkpoints: [{ ...d.checkpoints![0], state: d }] } },
    { ...packed, payload: { ...packed.payload, active: 'lost' } },
  ])
    assert.throws(() => readFile(JSON.stringify(r)))
  const bad = fixture()
  bad.sheets[1].placement!.parent = bad.sheets[1].id
  assert.throws(() => serialize(bad))
})
test('id and name conflicts are resolved once, then an identical import reuses its own copy', () => {
  const d = fixture(),
    pkg = bundle(d.sheets[0].circuit, library(d.defs))
  const local = { ...d.defs[0], description: 'Another local model' }
  const a = merge([local], pkg),
    b = merge(a.defs, pkg)
  assert.equal(b.defs.length, 2)
  assert.equal(a.circuit.parts[2].impl, b.circuit.parts[2].impl)
  assert.notEqual(b.circuit.parts[2].impl, local.id)
})
test('Cached checkpoint blocks validate row type and scope before reuse', () => {
  const base = fixture()
  for (let i = 0; i < 130; i++) base.sheets[0].circuit.parts.push(part('input', { x: i, y: 0 }, 'X' + i))
  const d = mark(base, 'Before')
  const raw = JSON.parse(serialize(d))
  const block = raw.resources.find(
    (a: unknown) => Array.isArray(a) && Array.isArray(a[0]) && a[0][1] === 'input',
  )
  assert.ok(block)
  const damaged = structuredClone(raw)
  damaged.resources[raw.resources.indexOf(block)][0][2] = 'unsafe coordinate'
  assert.throws(() => readFile(JSON.stringify(damaged)))
  const bad = structuredClone(raw)
  const c = bad.resources.find((o: Record<string, unknown>) => o.$parts && o.$wires)
  c.$wires = c.$parts
  assert.throws(() => readFile(JSON.stringify(bad)))
  const old = readFile(JSON.stringify(raw))
  assert.ok(old.format === 'ewb')
  assert.equal(old.sheets[0].circuit, old.checkpoints![0].state.sheets[0].circuit)
  const corrupted = structuredClone(raw)
  corrupted.payload.checkpoints[0].state.defs = []
  assert.throws(() => readFile(JSON.stringify(corrupted)))
})
