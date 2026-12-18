import assert from 'node:assert/strict'
import test from 'node:test'
import { part, project, sheet, type Part, type Project, type Sheet } from '../src/core/model'
import { readFile, serialize, validate } from '../src/core/packages'
import { mark, recover, compare } from '../src/core/checkpoints'
import { editorBundle, editorProject, storageProject } from '../src/core/editorProject'
import { initialExperiment, planExperiments } from '../src/core/experiments'
import { portable } from '../src/core/spatial'
import { remove } from '../src/core/edit'

function legacy(): Project {
  const device = (id: string, type: string, links?: Part['links']): Part => ({
    ...part(type, { x: 0, y: 0 }, id),
    id,
    links,
  })
  const tab: Sheet = {
    ...sheet('Mixed v1', {
      parts: [
        device('S', 'sink'),
        device('R', 'resistor', [
          { target: 'S', kind: 'contact' },
          { target: 'T', kind: 'separate' },
        ]),
        device('D', 'substrate'),
        device('T', 'resistor'),
        device('F', 'fan', [
          { target: 'T', kind: 'control' },
          { target: 'S', kind: 'mount' },
        ]),
        device('Cu', 'copper'),
      ],
      wires: [],
    }),
    mode: 'thermal',
    timestep: 10,
    analogInterval: 1e-5,
    layoutOpen: true,
    dielectric: 'D',
    returnPlane: 'Cu',
  }
  const dc = initialExperiment(tab, new Map(), 'dc')
  tab.experiments = [
    dc,
    { ...dc, id: 'old', mode: 'thermal', signals: [{ id: 'S', kind: 'temp', reduce: 'last' }] },
  ]
  return readFile(serialize(project('Example', tab))) as Project
}
test('v1 projection restores original order, references and saved testbenches after edits', () => {
  const doc = legacy()
  const open = editorProject(doc)
  const s = open.sheets[0]
  assert.deepEqual(
    s.circuit.parts.map((p) => p.id),
    ['R', 'T'],
  )
  assert.equal(s.mode, 'analog')
  assert.equal(s.layoutOpen, undefined)
  assert.equal(s.timestep, 1e-5)
  assert.equal(s.heatInterval, 10)
  assert.equal(s.dielectric, undefined)
  assert.equal(s.returnPlane, undefined)
  assert.deepEqual(s.circuit.parts[0].links, [{ kind: 'separate', target: 'T' }])
  validate(open)
  assert.throws(() => planExperiments(s.experiments![1], s, new Map()), /unsupported/)
  const renamed = {
    ...s,
    name: 'Revised',
    circuit: {
      ...s.circuit,
      parts: s.circuit.parts.map((p) => (p.id === 'R' ? { ...p, label: 'edited' } : p)),
    },
  }
  const changed = storageProject({ ...open, sheets: [renamed] })
  validate(changed)
  const actual = (readFile(serialize(changed)) as Project).sheets[0]
  const expected = doc.sheets[0]
  assert.deepEqual(
    actual.circuit.parts.map((p) => p.id),
    expected.circuit.parts.map((p) => p.id),
  )
  assert.deepEqual(actual.circuit.parts[1], { ...expected.circuit.parts[1], label: 'edited' })
  assert.equal(actual.dielectric, 'D')
  assert.equal(actual.returnPlane, 'Cu')
  assert.deepEqual(actual.experiments, expected.experiments)
  assert.deepEqual(storageProject(editorProject(changed)), changed)
  assert.equal(actual.mode, 'analog')
  assert.equal(actual.name, 'Revised')
})

test('deleting electrical parts prunes stale links while a checkpoint can recover them', () => {
  const first = editorProject(legacy())
  const marked = mark(storageProject(first), 'Before')
  const saved = editorProject(marked),
    s = saved.sheets[0]
  assert.equal(compare(marked.checkpoints![0].state, storageProject(saved)).removed, 0)
  const changed = storageProject({ ...saved, sheets: [{ ...s, circuit: remove(s.circuit, ['T']) }] })
  validate(changed)
  assert.equal(
    changed.sheets[0].circuit.parts.flatMap((p) => p.links ?? []).some((a) => a.target === 'T'),
    false,
  )
  const recovered = editorProject(recover(changed, marked.checkpoints![0].id, 'After'))
  assert.equal(recovered.sheets[0].mode, 'analog')
  assert.deepEqual(recovered.sheets[0].circuit, first.sheets[0].circuit)
  const roundtrip = readFile(serialize(storageProject(recovered))) as Project
  assert.equal(roundtrip.checkpoints?.length, 2)
  assert.deepEqual(roundtrip.sheets[0].circuit, marked.sheets[0].circuit)
})

test('imported v1 sheet fragments place only editable electrical content', () => {
  const doc = legacy()
  const tab = doc.sheets[0]
  const pkg = portable(doc, tab, tab.circuit, false, true)
  const active = editorBundle(pkg)
  assert.equal(active.header?.mode, 'analog')
  assert.equal(active.header?.returnPlane, undefined)
  assert.deepEqual(
    active.circuit.parts.map((p) => p.id),
    ['R', 'T'],
  )
  assert.deepEqual(Object.getOwnPropertySymbols(active.header!), [])
  validate(active)
  assert.equal(pkg.circuit.parts.length, 6)
})
