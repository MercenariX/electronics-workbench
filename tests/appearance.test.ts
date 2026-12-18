import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geometry, part, project, sheet, library, pinsFor, type Part } from '../src/core/model'
import { sameCircuit, sameActiveLibrary } from '../src/core/appearance'
import { cmosLab } from '../src/core/labs'
import { portable, insertPackage } from '../src/core/spatial'
import { readFile, serialize } from '../src/core/packages'
import { simulate } from '../src/simulation/digital'
test('IEC, ANSI and original glyphs share pin geometry, dimensions and runtime inputs', () => {
  const types = [
    'resistor',
    'pot',
    'rheostat',
    'ntc',
    'ldr',
    'polar',
    'capacitor',
    'varcap',
    'ground',
    'or',
    'tri',
    'not',
    'nand',
    'xor',
    'schmitt',
  ]
  const parts: Part[] = types.map((k, i) => ({
    ...part(k, { x: i * 140, y: -100 }, 'X' + i),
    turn: i % 4,
    flip: i % 2 === 0,
    graphic: { x: 2, y: 1.5, locked: false },
  }))
  const c = { parts, wires: [] },
    lib = new Map()
  const g = geometry(c, lib)
  for (const appearance of ['iec', 'ansi', 'classic'] as const) {
    const updated = { ...c, parts: parts.map((p) => ({ ...p, appearance })) }
    assert.deepEqual(geometry(updated, lib), g)
    assert.ok(sameCircuit(c, updated))
  }
  assert.equal(sameCircuit(c, { ...c, parts: parts.map((p) => ({ ...p, level: 1 })) }), false)
  assert.equal(sameCircuit(c, { ...c, parts: parts.map((p) => ({ ...p, params: {} })) }), false)
})
test('symbol import into a different convention keeps selected implementation, wire anchors and signal', () => {
  const { s, def } = cmosLab(),
    doc = project('Source', s),
    l = library([def])
  doc.defs = [def]
  doc.symbols = 'iec'
  const gate = s.circuit.parts[2]
  gate.graphic = { x: 1.4, y: 0.75, locked: false }
  s.circuit.parts[0].level = s.circuit.parts[1].level = 1
  const pkg = readFile(serialize(portable(doc, s, s.circuit, false, true)))
  assert.ok(pkg.format === 'ewbs')
  const target = project('Target', sheet('Host'))
  target.sheets.push(sheet('Keep', { parts: [part('resistor', { x: 0, y: 0 }, 'R')], wires: [] }))
  target.symbols = 'ansi'
  const imported = insertPackage(target, pkg, { x: 0, y: 0 }, { w: 800, h: 600 }).doc
  const c = imported.sheets[0].circuit
  assert.equal(c.parts[2].appearance, 'iec')
  assert.equal(imported.symbols, 'ansi')
  assert.equal(c.parts[2].impl, def.id)
  assert.deepEqual(pinsFor(c.parts[2], l), pinsFor(gate, l))
  assert.deepEqual(geometry(c, l).routes, geometry(s.circuit, l).routes)
  assert.equal(simulate(c, l).result.values.get('Y.A'), '0')
  assert.ok(sameActiveLibrary(c, l, library([def, { ...def, id: 'Unused' }])))
  assert.ok(!sameActiveLibrary(c, l, library([{ ...def, version: 2 }])))
})
