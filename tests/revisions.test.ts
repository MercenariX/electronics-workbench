import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  type Part,
  part,
  wire,
  type Definition,
  type Circuit,
  library,
  project,
  sheet,
} from '../src/core/model'
import {
  canRemove,
  fork,
  migrate,
  planChange,
  preferred,
  replacement,
  revisionOf,
  setDefault,
} from '../src/core/revisions'
import { association, matches, shape } from '../src/core/variants'
import { cmosLab } from '../src/core/labs'
import { bundle, merge, portList, readFile, serialize } from '../src/core/packages'
import { contract } from '../src/simulation/contract'
import { simulate } from '../src/simulation/digital'
import { analog } from '../src/simulation/analog'
const device = (type: string, id: string): Part => ({ ...part(type, { x: 0, y: 0 }, id), id })
function edge(a: string, b: string) {
  const term = (s: string) => ({ id: s.split('.')[0], pin: s.split('.')[1] })
  return wire(term(a), term(b))
}
function define(circuit: Circuit, id: string): Definition {
  return {
    id,
    name: id,
    version: 1,
    description: '',
    circuit,
    ports: portList(circuit).map((q) => ({ ...q, id: q.name })),
  }
}
function logic(id: string) {
  const circuit = {
    parts: [device('input', 'A'), device('input', 'B'), device('output', 'Y')],
    wires: [edge('A.Y', 'Y.A')],
  }
  return define(circuit, id)
}
test('external mapping follows stable identities through port reordering, structural and table models', () => {
  const base = logic('Base'),
    alt = logic('Alt'),
    l = library([base, alt])
  const input = device('Base', 'X')
  alt.ports.reverse()
  alt.association = association(input, alt, l)
  assert.deepEqual(alt.association.pins, { A: 'A', B: 'B', Y: 'Y' })
  const next = replacement(input, alt.id, l).next!
  assert.deepEqual(contract(next, l), { cases: 4 })
  alt.rules = [
    { when: '-0', then: '0' },
    { when: '-1', then: '1' },
  ]
  alt.useTable = true
  assert.deepEqual(contract(next, l), { cases: 4 })
  const c = { parts: [next], wires: [] }
  const pkg = readFile(serialize(bundle(c, l)))
  assert.deepEqual(pkg.defs.map((d) => d.id).sort(), ['Alt', 'Base'])
  alt.association.pins = { A: 'B', B: 'A', Y: 'Y' }
  assert.deepEqual(contract(next, l), { input: '01', expected: '0', actual: '1' })
  alt.association.pins.B = 'B'
  assert.throws(() => serialize(bundle(c, l)))
})
test('a NAND claim is proved against the native gate including DC inputs and rejects a false table', () => {
  const { s, def } = cmosLab(),
    p = s.circuit.parts[2],
    l = library([def])
  assert.deepEqual(contract(p, l), { cases: 4 })
  assert.equal(matches(shape('and'), def, l), false)
  def.useTable = true
  def.rules = [{ when: '--', then: '1' }]
  assert.deepEqual(contract(p, l), { input: '11', actual: '1', expected: '0' })
  const next = replacement(p, 'nand', l)
  assert.equal(next.next?.impl, undefined)
  assert.deepEqual(next.loss, [])
  assert.equal(p.impl, def.id)
})
test('overrides transfer by device and field, incompatible ranges and foreign pins are reported before applying', () => {
  const { s, def } = cmosLab(),
    p = s.circuit.parts[2]
  p.overrides = { Q3_onR: 21 }
  const alt = fork(def, 'Independent')
  assert.equal(alt.circuit, def.circuit)
  const l = library([alt, def])
  assert.deepEqual(replacement(p, alt.id, l).next!.overrides, p.overrides)
  alt.bindings = alt.bindings!.map((b) => ({ ...b, max: 5 }))
  const plan = replacement(p, alt.id, l)
  assert.deepEqual(plan.loss, ['Rds(on) · Q3'])
  assert.equal(plan.next?.overrides, undefined)
  assert.deepEqual(p.overrides, { Q3_onR: 21 })
  assert.equal(replacement({ ...p, params: { inputs: 3 } }, alt.id, l).problem, 'incompatiblePins')
  const v2 = revisionOf(def, fork(def, 'Revision'), l)
  assert.deepEqual(replacement(p, v2.id, library([def, v2]), true).next!.overrides, p.overrides)
})
test('two capacitor subcircuits keep separate charge throughout a multi-step transient', () => {
  const inner = {
    parts: [
      { ...device('analogPort', 'P'), flip: true },
      device('analogPort', 'N'),
      device('capacitor', 'C'),
    ],
    wires: [edge('P.J', 'C.P'), edge('N.J', 'C.N')],
  }
  const shared = define(inner, 'Charge')
  shared.kind = 'analog'
  shared.bindings = [
    { name: 'initial', description: '', target: 'C', field: 'initialV', min: -10, max: 10, value: 0 },
  ]
  const a = device(shared.id, 'A'),
    b = device(shared.id, 'B')
  a.overrides = { C_initialV: 3 }
  b.overrides = { C_initialV: -2 }
  const outer = {
    parts: [a, b, device('resistor', 'RA'), device('resistor', 'RB'), device('ground', 'G')],
    wires: [
      edge('A.P', 'RA.P'),
      edge('B.P', 'RB.P'),
      ...['A', 'B', 'RA', 'RB'].map((id) => edge(id + '.N', 'G.G')),
    ],
  }
  const l = library([shared])
  const round = readFile(serialize(bundle(outer, l)))
  assert.ok(round.format === 'ewbs')
  let s = analog(round.circuit, l, 0, 1e-7)
  for (let j = 1; j <= 8; j++) {
    assert.ok(s.memory.get('A/C@charge')! > 0 && s.memory.get('B/C@charge')! < 0)
    assert.ok(Math.abs(s.memory.get('A/C')! / s.memory.get('B/C')! + 1.5) < 1e-9)
    s = analog(round.circuit, l, j * 1e-7, 1e-7, s)
  }
  assert.equal(inner.parts[2].params, undefined)
})
test('selected and all migration keep history and copy a shared parent once', () => {
  const original = logic('Select'),
    a = device(original.id, 'A1'),
    b = device(original.id, 'B1')
  const wrapper = logic('Outer')
  wrapper.circuit = { ...wrapper.circuit, parts: [...wrapper.circuit.parts, device(original.id, 'I')] }
  const board = sheet('Board', { parts: [a, b, device('Outer', 'X'), device('Outer', 'Y')], wires: [] })
  const doc = project('Revisions', board)
  const next = revisionOf(original, fork(original, 'Select'), library([original]))
  doc.defs = [original, wrapper, next]
  const keep = migrate(doc, original, next, 'keep')
  assert.equal(keep.doc, doc)
  const some = migrate(doc, original, next, 'selected', [{ sheet: board.id, ids: ['A1'] }])
  assert.deepEqual(
    some.doc.sheets[0].circuit.parts.map((q) => q.type),
    [next.id, original.id, 'Outer', 'Outer'],
  )
  const all = migrate(doc, original, next, 'all')
  assert.equal(all.created, 1)
  const current = all.doc.sheets[0].circuit.parts
  assert.equal(current[2].type, current[3].type)
  assert.notEqual(current[2].type, 'Outer')
  assert.equal(wrapper.circuit.parts.at(-1)!.type, original.id)
  assert.equal(all.doc.defs.at(-1)!.circuit.parts.at(-1)!.type, next.id)
  assert.doesNotThrow(() => serialize(all.doc))
  assert.equal(canRemove(doc, next.id), true)
  assert.equal(canRemove(all.doc, next.id), false)
  const defaulted = setDefault(doc, original.id, next.id)
  assert.equal(preferred(a, defaulted, library(doc.defs)).impl, next.id)
  assert.equal(canRemove(defaulted, next.id), false)
  assert.equal(canRemove(setDefault(defaulted, original.id), next.id), true)
})
test('alternative closure is explicit and transitive, merge remaps custom bases without altering local models', () => {
  const base = logic('Base'),
    alt = logic('Other'),
    extra = logic('Different'),
    inner = logic('Dependency')
  const l = library([base, alt, extra, inner])
  alt.association = association(device(base.id, 'U'), alt, l)
  alt.circuit = { ...alt.circuit, parts: [...alt.circuit.parts, device(inner.id, 'N')] }
  const c = { parts: [device(base.id, 'U')], wires: [] }
  assert.deepEqual(bundle(c, l).defs, [base])
  const pkg = bundle(c, l, true)
  assert.deepEqual(pkg.defs, [base, alt, inner])
  assert.doesNotThrow(() => serialize(pkg))
  const imported = merge([{ ...base, name: 'Local' }], pkg)
  const converted = imported.defs.find((d) => d.name === 'Other')!
  assert.equal(converted.association!.base, imported.circuit.parts[0].type)
  assert.notEqual(converted.association!.base, base.id)
  assert.equal(imported.defs[0].name, 'Local')
  assert.doesNotThrow(() => serialize({ ...pkg, defs: imported.defs, circuit: imported.circuit }))
  base.association = { base: alt.id, pins: { A: 'A', B: 'B', Y: 'Y' } }
  assert.throws(() => serialize(pkg))
})
test('a bulk change reports incompatible members and leaves their wiring and values intact', () => {
  const { s, def } = cmosLab(),
    doc = project('Bulk', s)
  doc.defs = [def]
  const plan = planChange(doc, [{ sheet: s.id, ids: ['U1', 'A'] }], (p, l) => replacement(p, 'nand', l))
  assert.equal(plan.skipped.length, 1)
  assert.equal(plan.changed, 1)
  assert.equal(plan.doc.sheets[0].circuit.wires, s.circuit.wires)
  assert.equal(simulate(plan.doc.sheets[0].circuit, library(doc.defs)).result.values.get('Y.A'), '1')
  assert.equal(s.circuit.parts[2].impl, def.id)
})

test('A registered three-input default creates the right native interface before selecting the model', () => {
  const gate = device('nand', 'N')
  gate.params = { inputs: 3 }
  const d = define(
    {
      parts: [
        device('input', 'A'),
        device('input', 'B'),
        device('input', 'C'),
        gate,
        device('output', 'Y'),
      ],
      wires: [edge('A.Y', 'N.A'), edge('B.Y', 'N.B'), edge('C.Y', 'N.C'), edge('N.Y', 'Y.A')],
    },
    'Triple',
  )
  const l = library([d])
  d.association = association(gate, d, l)
  const doc = setDefault({ ...project('Triple', sheet('Use')), defs: [d] }, 'nand', d.id)
  const p = preferred(device('nand', 'P'), doc, l)
  assert.equal(p.params!.inputs, 3)
  assert.equal(p.impl, d.id)
  assert.deepEqual(contract(p, l), { cases: 8 })
  doc.sheets[0].circuit.parts.push(p)
  assert.doesNotThrow(() => serialize(doc))
  assert.equal(replacement(p, 'nand', l).next!.params!.inputs, 3)
})

test('A newer version listed first follows the remapped series on conflicting and repeated imports', () => {
  const base = logic('Base')
  const local = { ...base, description: 'private' }
  const v2 = revisionOf(base, fork(base, 'Revised'), library([base]))
  const c = { parts: [device(v2.id, 'Latest'), device(base.id, 'Original')], wires: [] }
  const pkg = bundle(c, library([v2, base]), true)
  assert.equal(pkg.defs[0].id, v2.id)
  const a = merge([local], pkg),
    b = merge(a.defs, pkg)
  assert.equal(b.defs.length, 3)
  assert.deepEqual(a.circuit, b.circuit)
  const newer = b.defs.find((d) => d.id === b.circuit.parts[0].type)!
  const imported = b.defs.find((d) => d.id === b.circuit.parts[1].type)!
  assert.notEqual(imported.id, base.id)
  assert.equal(newer.series, imported.id)
  assert.deepEqual(
    bundle({ parts: [device(newer.id, 'X')], wires: [] }, library(b.defs), true)
      .defs.map((d) => d.id)
      .sort(),
    [newer.id, imported.id].sort(),
  )
})
