import { test } from 'node:test'
import assert from 'node:assert/strict'
import { labSheet, cmosLab } from '../src/core/labs'
import { type Project, library, project, part, sheet } from '../src/core/model'
import { translate } from '../src/locales/catalog'
import { simulate } from '../src/simulation/digital'
import { analog } from '../src/simulation/analog'
import { assignParameter, parameters } from '../src/core/parameters'
import { filterParts, netMembers, bulkParameter, targets, type Filters } from '../src/core/selection'
import { example } from '../src/core/example'
const t = translate(0),
  none = new Map()
test('filter by logic reading, exact net, group, category, label, ID, model and version', () => {
  const d = example(),
    c = d.sheets[0].circuit
  const r = { logic: simulate(c, none).result }
  const pick = (f: Partial<Filters>) =>
    filterParts(d, none, ['U1'], { scope: 'active', ...f }, r).flatMap((h) => h.parts.map((p) => p.id))
  assert.deepEqual(pick({ type: 'xor' }), ['U1', 'U2'])
  assert.deepEqual(pick({ category: 'gates', sample: 'logic', state: '1' }), ['U1', 'U2'])
  assert.deepEqual(pick({ net: 'A.Y' }), ['A', 'U1', 'U3'])
  assert.deepEqual(pick({ net: 'U1.Y' }), ['U1', 'U2', 'U4'])
  assert.deepEqual(pick({ scope: 'selection', type: 'xor' }), ['U1'])
  const p = c.parts[2]
  p.group = 'Band'
  p.label = 'Custom input'
  assert.deepEqual(pick({ query: 'cin', group: 'band' }), ['Cin'])
  assert.deepEqual(pick({ query: 'custom inp', group: '*' }), ['Cin'])
  const { def, s } = cmosLab(),
    doc = project('Test', s)
  doc.defs = [def]
  const q = filterParts(doc, library(doc.defs), [], { scope: 'active', model: def.id, version: 1 })[0]
  assert.deepEqual(
    q.parts.map((p) => p.ref),
    ['U1'],
  )
})
test('workspace and project scopes avoid duplicate IDs and change compatible fields only', () => {
  const a = labSheet('analog', t),
    b = labSheet('analog', t),
    z = labSheet('analog', t)
  b.placement = { parent: a.id, x: 0, y: 0 }
  const d: Project = { ...project('Many', a), sheets: [a, b, z] }
  const query: Filters = { scope: 'workspace', parameter: 'resistance', op: '≥', value: 1000 }
  const matches = filterParts(d, none, [], query)
  assert.equal(matches.length, 2)
  assert.equal(filterParts(d, none, [], { ...query, scope: 'project' }).length, 3)
  const field = parameters(matches[0].parts[0], none).find((o) => o.key === 'resistance')!
  const edits = targets(matches)
  edits[0].ids.push('C1')
  const plan = bulkParameter(d, edits, field, 3300)
  assert.equal(plan.changed, 2)
  assert.equal(plan.skipped.length, 1)
  const resistance = (d: Project) =>
    d.sheets.map((s) => s.circuit.parts.find((p) => p.id === 'R1')!.params!.resistance)
  assert.deepEqual(resistance(plan.doc), [3300, 3300, 1000])
  assert.deepEqual(resistance(d), [1000, 1000, 1000])
  assert.equal(bulkParameter(d, edits, field, -1).changed, 0)
  assert.equal(plan.doc.sheets[0].circuit.wires, a.circuit.wires)
})
test('analog filter uses measured values and never crosses passive devices on a net', () => {
  const a = labSheet('analog', t),
    d = project('Measurements', a)
  const elec = analog(a.circuit, none, 0.0001, 1e-5)
  const r = { logic: simulate(a.circuit, none).result, sample: { time: 0.0001, elec } }
  const h = filterParts(
    d,
    none,
    [],
    { scope: 'project', sample: 'current', value: elec.readings.get('R1')!.i, type: 'resistor' },
    r,
  )
  assert.equal(h[0].parts[0].ref, 'R1')
  assert.deepEqual([...netMembers(a.circuit, none, 'R1.P')].sort(), ['R1', 'V1'])
  assert.ok(netMembers(a.circuit, none, 'R1.N').has('C1'))
})
test('parameter paths agree with the active electrical and logical models', () => {
  const { s, def } = cmosLab(),
    l = library([def])
  const u = s.circuit.parts[2]
  assert.deepEqual(
    parameters(u, l).map((f) => f.key),
    ['bind.Q3_onR'],
  )
  const changed = assignParameter(u, l, 'bind.Q3_onR', 0.22)
  assert.equal(changed.overrides?.Q3_onR, 0.22)
  assert.equal(u.overrides, undefined)
  assert.throws(() => assignParameter(u, l, 'inverted', 3))
  assert.throws(() => assignParameter(part('xor', { x: 0, y: 0 }, 'Q'), l, 'inputs', 5))
  const resistor = part('resistor', { x: 0, y: 0 }, 'R1')
  assert.ok(!parameters(resistor, l).some((f) => f.key === 'thermalMass' || f.key === 'feedback'))
  assert.throws(() => assignParameter(resistor, l, 'physical.width', 0.1))
  const blank = sheet('empty')
  assert.deepEqual(filterParts(project('empty', blank), l, [], { scope: 'active' }), [])
})
