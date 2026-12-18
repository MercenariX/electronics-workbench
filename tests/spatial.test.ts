import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cmosLab } from '../src/core/labs'
import { fork } from '../src/core/revisions'
import {
  beside,
  draft,
  insertPackage,
  portable,
  relocate,
  withoutSheet,
  world,
} from '../src/core/spatial'
import { library, project, sheet, part } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { scaffold } from '../src/core/scaffold'
import { compile, solve } from '../src/simulation/digital'
import { analog } from '../src/simulation/analog'
const size = { w: 1024, h: 720 }
function fixture() {
  const { s, def } = cmosLab(),
    doc = project('Spatial', s)
  doc.defs = [def, fork(def, 'NAND lab B')]
  const l = library(doc.defs)
  const region = beside(doc, s, draft(def, l, size), l)
  region.name = 'Alternate name'
  doc.sheets.push(region)
  s.circuit.parts[2].overrides = { Q3_onR: 2 }
  return { s, doc, l, region, def }
}
test('the host and placed analog implementation have isolated domains even with coincident coordinates', () => {
  const { s, doc, l, region } = fixture()
  const overlap = relocate(doc, region.id, { x: 0, y: 0 })
  assert.equal(world(overlap.sheets[1]).x, region.view.x)
  const graph = compile(overlap.sheets[0].circuit, l)
  assert.equal(graph.devices.length, 4)
  assert.equal(solve(graph).result.values.get('Y.A'), '1')
  assert.ok(analog(region.circuit, l, 0, 0.001).readings.has('Q1'))
  assert.ok(!graph.visible.has('Q1.G'))
  const detached = withoutSheet(overlap, s.id)
  assert.equal(detached.sheets.length, 1)
  assert.equal(detached.sheets[0].placement, undefined)
  assert.doesNotThrow(() => serialize(detached))
})
test('host export and region export restore relative placements and active implementation after a collision', () => {
  const { doc, s, region, def } = fixture()
  const active = portable(doc, s, s.circuit, false, true),
    full = portable(doc, s, s.circuit, true, true)
  assert.equal(active.defs.length, 1)
  assert.equal(full.defs.length, 2)
  const source = readFile(serialize(full))
  if (source.format !== 'ewbs') throw Error()
  const dest = project('Other', sheet('Clean'))
  dest.defs = [{ ...def, description: 'Private' }]
  const delta = { x: 125, y: -42 }
  const next = insertPackage(dest, source, delta, size).doc
  const [host, internal] = next.sheets
  assert.equal(internal.name, region.name)
  assert.equal(internal.placement?.x, region.placement!.x + delta.x)
  assert.equal(internal.placement?.y, region.placement!.y + delta.y)
  assert.equal(internal.placement?.parent, host.id)
  assert.deepEqual(host.circuit.parts[2].overrides, { Q3_onR: 2 })
  assert.equal(host.circuit.parts[2].impl, internal.source)
  assert.notEqual(internal.source, def.id)
  assert.deepEqual(internal.circuit, JSON.parse(JSON.stringify(region.circuit)))
  const local = portable(doc, region, region.circuit, false, true)
  const rebuilt = insertPackage(dest, local, delta, size).doc
  assert.equal(rebuilt.sheets[0].circuit.parts.length, 0)
  assert.equal(rebuilt.active, rebuilt.sheets[1].id)
  assert.deepEqual(rebuilt.sheets[1].circuit, region.circuit)
  assert.throws(() => serialize({ ...full, locations: [{ ...full.locations![0], source: 'missing' }] }))
})
test('internal templates use independent real devices, named directional ports and complete wiring', () => {
  const r = part('resistor', { x: 20, y: 40 }, 'R')
  r.params = { resistance: 100 }
  const a = scaffold(r, new Map())
  assert.equal(a.parts[0].type, 'resistor')
  assert.deepEqual(
    a.parts.slice(1).map((p) => p.ref),
    ['P', 'N'],
  )
  assert.equal(a.wires.length, 2)
  const gate = part('nand', { x: 20, y: 40 }, 'G')
  gate.params = { inputs: 4 }
  const b = scaffold(gate, new Map())
  assert.equal(b.parts.length, 6)
  assert.equal(b.wires.length, 5)
  assert.equal(b.parts.at(-1)!.type, 'output')
  assert.throws(() => scaffold(part('text', { x: 0, y: 0 }, 'T'), new Map()))
})

test('All variants collects legacy choices used elsewhere without exporting unused lookalikes', () => {
  const { doc, s, def } = fixture()
  const legacy = fork({ ...def, association: undefined }, 'Legacy')
  const privateModel = fork(legacy, 'Unused')
  doc.defs.push(legacy, privateModel)
  const other = sheet('Second')
  other.circuit.parts.push({ ...s.circuit.parts[2], impl: legacy.id })
  doc.sheets.push(other)
  const active = portable(doc, s, s.circuit, false, true)
  const all = portable(doc, s, s.circuit, true, true)
  assert.equal(active.defs.length, 1)
  assert.ok(all.defs.includes(legacy))
  assert.ok(!all.defs.includes(privateModel))
})
