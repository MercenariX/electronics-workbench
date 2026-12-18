import test from 'node:test'
import assert from 'node:assert/strict'
import {
  part,
  wire,
  library,
  pinsFor,
  partSize,
  project,
  sheet,
  type Definition,
  type Circuit,
  type Part,
} from '../src/core/model'
import { bundle, merge, readFile, serialize } from '../src/core/packages'
import { defaultSymbol } from '../src/core/symbol'
import { reconnect } from '../src/core/reconfigure'
import {
  generateFamily,
  familyView,
  familySizes,
  familyKinds,
  type FamilyKind,
} from '../src/core/families'
import { simulate, type Memory } from '../src/simulation/digital'
const make = (kind: FamilyKind, size: number): Definition => ({
  id: 'custom',
  name: kind,
  description: '',
  version: 1,
  family: { kind, size },
  symbol: defaultSymbol(),
  ...generateFamily(kind, size),
})
const device = (type: string, id: string): Part => ({ ...part(type, { x: 0, y: 0 }, id), id })
function harness(kind: FamilyKind, n: number, values: Record<string, number>) {
  const d = make(kind, familySizes[kind][0])
  const lib = library([d])
  const p = { ...device(d.id, 'U'), count: n }
  const c: Circuit = { parts: [p], wires: [] }
  for (const pin of pinsFor(p, lib)) {
    const input = pin.dir === 'in'
    const item = device(input ? 'input' : 'output', pin.id)
    if (input) item.level = (values[pin.id] ?? 0) as 0 | 1
    c.parts.push(item)
    c.wires.push(wire({ id: 'U', pin: pin.id }, { id: item.id, pin: input ? 'Y' : 'A' }))
  }
  return { d, lib, c, p }
}
const bits = (name: string, v: number, n: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [name + i, (v >> i) & 1]))
for (const kind of familyKinds)
  test('generated ' + kind + ' uses one library definition across all supported sizes', () => {
    const base = make(kind, familySizes[kind][0])
    const lib = library([base])
    const c: Circuit = { parts: [], wires: [] }
    for (const n of familySizes[kind]) {
      const p = { ...device(base.id, 'U' + n), count: n }
      c.parts.push(p)
      const d = familyView(base, p)!
      assert.equal(familyView(base, p), d)
      assert.deepEqual(
        pinsFor(p, lib).map((q) => q.id),
        d.ports.map((o) => o.id),
      )
      assert.equal(d.circuit, generateFamily(kind, n).circuit)
      assert.ok(partSize(p, lib).h >= 120)
    }
    const packed = readFile(serialize(bundle(c, lib)))
    if (packed.format !== 'ewbs') throw Error('invalid')
    assert.equal(packed.defs.length, 1)
    assert.equal(merge([base], packed).defs.length, 1)
  })
test('NAND, mux tree, decoder, adder carry and bus follow computed input patterns', () => {
  const cases: [FamilyKind, number, Record<string, number>, Record<string, number>][] = [
    ['nandFamily', 8, bits('D', 255, 8), { Y: 0 }],
    ['nandFamily', 4, bits('D', 7, 4), { Y: 1 }],
    ['muxFamily', 8, { ...bits('S', 6, 3), D6: 1 }, { Y: 1 }],
    ['muxFamily', 16, { ...bits('S', 12, 4), D11: 1 }, { Y: 0 }],
    ['decoderFamily', 4, bits('A', 11, 4), bits('Y', 1 << 11, 16)],
    [
      'addFamily',
      8,
      { ...bits('A', 224, 8), ...bits('B', 63, 8), Cin: 1 },
      { ...bits('S', 32, 8), Cout: 1 },
    ],
    ['busFamily', 16, bits('D', 0xb62d, 16), bits('Q', 0xb62d, 16)],
  ]
  for (const [kind, n, input, expected] of cases) {
    const { lib, c } = harness(kind, n, input)
    const { result } = simulate(c, lib)
    assert.deepEqual(result.issues, [], kind)
    for (const [pin, v] of Object.entries(expected))
      assert.equal(result.values.get(pin + '.A'), String(v), kind + ' ' + pin)
  }
})
test('separate registers sharing generated logic capture different words and hold state', () => {
  const d = make('registerFamily', 2),
    lib = library([d])
  const c: Circuit = { parts: [device('input', 'Clock')], wires: [] }
  for (const [id, pattern] of [
    ['U', 5],
    ['V', 10],
  ] as const) {
    const p = { ...device(d.id, id), count: 4 }
    c.parts.push(p)
    for (let i = 0; i < 4; i++) {
      const a = device('input', id + 'I' + i)
      a.level = ((pattern >> i) & 1) as 0 | 1
      c.parts.push(a)
      c.wires.push(wire({ id: a.id, pin: 'Y' }, { id, pin: 'D' + i }))
    }
    c.wires.push(wire({ id: 'Clock', pin: 'Y' }, { id, pin: 'CLK' }))
  }
  let state: Memory = new Map()
  for (let i = 0; i <= 2; i++) {
    if (i === 1) c.parts[0].level = 1
    if (i === 2)
      c.parts.forEach((p) => {
        if (p.id !== 'Clock') p.level = 0
      })
    const r = simulate(c, lib, i, state)
    state = r.state
    if (i > 0)
      for (const [id, v] of [
        ['U', 5],
        ['V', 10],
      ] as const)
        for (let j = 0; j < 4; j++)
          assert.equal(r.result.values.get(id + '.Q' + j), String((v >> j) & 1))
  }
  assert.equal(state.size, 8)
})
test('changes prune only absent endpoints and reject untrusted topology and size', () => {
  const { c, p, lib, d } = harness('nandFamily', 4, {})
  p.physical = {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    depth: 1,
    pads: { D0: { x: 0, y: 1 }, D3: { x: 1, y: 1 } },
  }
  const change = reconnect(c, lib, new Map([[p.id, { ...p, count: 2 }]]))
  assert.equal(c.wires.length, 5)
  assert.equal(change.removed.length, 2)
  assert.deepEqual(Object.keys(change.circuit.parts[0].physical!.pads!), ['D0'])
  assert.equal(change.circuit.wires[0].id, c.wires[0].id)
  assert.doesNotThrow(() => serialize(bundle(change.circuit, lib)))
  const doc = project('sample', sheet('A', c))
  doc.defs = [structuredClone(d)]
  doc.defs[0].circuit.parts[0].type = 'and'
  assert.throws(() => serialize(doc))
  doc.defs = [d]
  p.count = 10
  assert.throws(() => serialize(doc))
})

import { association, matches } from '../src/core/variants'
import { fork, preferred, replacement, revisionOf, setDefault } from '../src/core/revisions'
import { scaffold } from '../src/core/scaffold'
import { contract } from '../src/simulation/contract'
test('Capture one generated width as a linked, editable variant without modifying the template', () => {
  const { d, c, p, lib } = harness('nandFamily', 6, bits('D', 63, 6))
  const captured = familyView(d, p)!
  const alt = fork({ ...captured, family: undefined }, 'Six-input private circuit')
  lib.set(alt.id, alt)
  alt.association = association(p, alt, lib)
  assert.equal(alt.association.count, 6)
  const doc = setDefault({ ...project('Six inputs', sheet('Main')), defs: [d, alt] }, d.id, alt.id)
  const placed = preferred(device(d.id, 'Test'), doc, lib)
  assert.equal(placed.count, 6)
  assert.equal(placed.impl, alt.id)
  assert.doesNotThrow(() => serialize(doc))
  const board = scaffold(p, lib)
  assert.equal(board.parts[0].count, 6)
  const next = replacement(p, alt.id, lib).next!
  assert.equal(next.type, d.id)
  assert.equal(next.count, 6)
  assert.equal(next.impl, alt.id)
  assert.equal(matches({ ...p, count: 3 }, alt, lib), false)
  assert.deepEqual(contract(next, lib), { cases: 64 })
  const embedded = { ...c, parts: [next, ...c.parts.slice(1)] }
  assert.equal(simulate(embedded, lib).result.values.get('Y.A'), '0')
  const packed = readFile(serialize(bundle(embedded, lib)))
  assert.ok(packed.format === 'ewbs')
  assert.equal(packed.defs.length, 2)
  assert.equal(packed.circuit.parts[0].count, 6)
  const restored = replacement(next, d.id, lib).next!
  assert.equal(restored.count, 6)
  assert.equal(restored.impl, undefined)
  assert.deepEqual(pinsFor(restored, lib), pinsFor(next, lib))
  const v2 = revisionOf(alt, fork(alt, alt.name), lib)
  assert.equal(v2.association?.count, 6)
  alt.association = { ...alt.association, count: 2 }
  assert.throws(() => serialize(bundle(embedded, lib)))
})
test('Same-family revisions can be defaults and keep explicitly selected instance widths', () => {
  const { d, p, lib } = harness('busFamily', 8, bits('D', 41, 8))
  const v2 = revisionOf(d, fork(d, d.name), lib)
  lib.set(v2.id, v2)
  const doc = setDefault({ ...project('Bus', sheet('Bus')), defs: [d, v2] }, d.id, v2.id)
  const next = preferred(p, doc, lib)
  assert.equal(next.impl, v2.id)
  assert.equal(next.count, 8)
  assert.deepEqual(contract(next, lib), { cases: 256 })
  assert.deepEqual(pinsFor(next, lib), pinsFor(p, lib))
  assert.doesNotThrow(() => serialize(doc))
  const foreign = fork(d, 'Other')
  lib.set(foreign.id, foreign)
  assert.equal(matches(p, foreign, lib), false)
})
