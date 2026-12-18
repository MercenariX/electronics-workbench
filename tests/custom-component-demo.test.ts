import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { geometry, library } from '../src/core/model'
import { readFile } from '../src/core/packages'
import { pngSize, symbolGeometry, artworkLead } from '../src/core/symbol'
import { simulate } from '../src/simulation/digital'

test('original transparent artwork uses exact right-input/left-output lead geometry and a real editable full adder', () => {
  const doc = readFile(readFileSync('examples/Png-Component-Demo.ewb', 'utf8'))
  assert.equal(doc.format, 'ewb')
  if (doc.format !== 'ewb') throw Error('demo is not a project')
  const [def] = doc.defs
  const symbol = def.symbol!
  const { w, h } = pngSize(def.image!)
  const padded =
    'data:image/png;base64,' + readFileSync('examples/Png-Component-Icon.png').toString('base64')
  assert.deepEqual(pngSize(padded), { w: 456, h: 286 })
  assert.deepEqual({ w, h }, { w: 326, h: 188 })
  assert.deepEqual(symbol.artwork, { w, h })
  const body = symbolGeometry(symbol, def.ports)
  assert.deepEqual(body.box, { x: -w / 2, y: -h / 2, w, h })
  for (const p of body.pins) assert.equal(p.x, (p.dir === 'in' ? 1 : -1) * (w / 2 + artworkLead))
  for (const p of def.circuit.parts.filter((p) => ['input', 'output'].includes(p.type))) {
    assert.equal(Math.sign(p.x), p.type === 'input' ? 1 : -1)
  }
  assert.deepEqual(
    def.circuit.parts
      .filter((p) => ['xor', 'and', 'or'].includes(p.type))
      .map((p) => p.type)
      .sort(),
    ['and', 'and', 'or', 'xor', 'xor'],
  )
  const c = doc.sheets[0].circuit
  const l = library(doc.defs)
  const g = geometry(c, l)
  for (const line of g.routes.values()) assert.equal(new Set(line.map((p) => p.y.toFixed(8))).size, 1)
  for (let n = 0; n < 8; n++) {
    let total = 0
    for (const [i, id] of ['A', 'B', 'Cin'].entries()) {
      const level = ((n >> i) & 1) as 0 | 1
      c.parts.find((p) => p.id === id)!.level = level
      total += level
    }
    const { values, issues } = simulate(c, l).result
    assert.deepEqual(issues, [])
    assert.equal(values.get('Sum.A'), String(total % 2))
    assert.equal(values.get('Cout.A'), String(total >> 1))
  }
})
