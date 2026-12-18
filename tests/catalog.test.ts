import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  basic,
  groups,
  paletteType,
  part,
  project,
  sheet,
  geometry,
  pinsFor,
  wire,
  partSize,
  partDomain,
  partBox,
  type Part,
  type Circuit,
} from '../src/core/model'
import { merge, bundle, serialize, readFile } from '../src/core/packages'
import { scaleSymbols, dragSymbol } from '../src/core/sizing'
import { activeField } from '../src/core/parameters'
import { params, specs, validParams, domain } from '../src/core/devices'
import { simulate } from '../src/simulation/digital'
import { initialize } from './legacyFixture'
import { analog } from '../src/simulation/analog'
import { messages, type Key, translate } from '../src/locales/catalog'
const lib = new Map()
const mk = (type: string, id = 'D') => ({ ...part(type, { x: 0, y: 0 }, id), id }) as Part
const link = (id: string, pin: string, to: string, out: string) =>
  wire({ id, pin }, { id: to, pin: out })
const audit = readFileSync('docs/LIBRARY-AUDIT.md', 'utf8')
test('complete registry audit and unique ordered palette', () => {
  const types = Object.values(groups).flat()
  assert.equal(new Set(types).size, types.length)
  assert.equal(types[0], 'ground')
  for (const k of basic) {
    if (domain(k) === 'thermal') {
      assert.ok(!types.includes(k), 'retired object in the palette')
      continue
    }
    assert.ok(audit.includes('| ' + k + ' |'), k)
    if (!['text', 'region'].includes(k))
      assert.ok(
        types.some((t) => t === k),
        k,
      )
    if (paletteType(k) !== k) assert.ok(types.some((t) => t === paletteType(k)))
  }
})
for (const k of basic)
  test('catalog / ' + k + ' / connectivity, fields, geometry, domains and both file formats', () => {
    const p = mk(k)
    const qs = pinsFor(p, lib)
    assert.equal(new Set(qs.map((q) => q.id)).size, qs.length)
    const fields = specs(k)
    assert.ok(validParams(p))
    for (const [name, s] of Object.entries(fields)) {
      assert.equal(params(p, name), s.default)
      const edited = (v: number) => ({ ...p, params: { [name]: v } })
      assert.ok(!validParams(edited(s.max + Math.max(1, Math.abs(s.max) * 0.01))), k + ' max ' + name)
      assert.ok(!validParams(edited(s.min - Math.max(1, Math.abs(s.min) * 0.01))), k + ' min ' + name)
      if (s.integer) assert.ok(!validParams(edited(s.min + 0.5)), k + ' integer ' + name)
      const field = name.startsWith('word') ? 'rom4' : name
      if (domain(k) !== 'thermal' && activeField(name))
        for (let i = 0; i < 4; i++) assert.ok(translate(i)(field as Key))
      const v = [s.default * 1.15, s.default + 1, s.default - 1, s.min, s.max].find(
        (v) => v !== s.default && validParams(edited(v)),
      )
      if (v !== undefined) assert.equal(params(edited(v), name), v)
    }
    if (k in messages) for (let i = 0; i < 4; i++) assert.ok(translate(i)(k as Key))
    const c: Circuit = { parts: [p], wires: [] }
    if (partDomain(p, lib) === 'digital') {
      for (const q of qs) {
        const o = mk(q.dir === 'in' ? 'high' : 'output', 'pin' + q.id)
        c.parts.push(o)
        c.wires.push(link('D', q.id, o.id, q.dir === 'in' ? 'Y' : 'A'))
      }
      const r = simulate(c, lib).result
      // All-high control pins disable the transceiver and leave the test probes undriven.
      assert.deepEqual(r.issues, k === 'transceiver4' ? ['floating'] : [])
      if (k === 'transceiver4')
        for (const pin of qs.filter((q) => q.dir === 'out'))
          assert.equal(r.values.get('D.' + pin.id), 'Z')
      for (const q of qs) assert.ok('01XZ'.includes(r.values.get('D.' + q.id) ?? '?'), k)
    } else if (partDomain(p, lib) === 'analog') {
      c.parts.push(mk('ground', 'G'))
      for (const q of qs) c.wires.push(link('D', q.id, 'G', 'G'))
      if (k !== 'ground' && k !== 'analogPort') {
        const m = analog(c, lib, 0, 0.001).readings.get('D')!
        assert.ok(Number.isFinite(m.heat) && m.heat >= 0)
      }
    } else {
      assert.equal(pinsFor(p, lib).length, 0, 'retired objects expose no electrical pins')
    }
    const g = geometry(c, lib)
    assert.equal(g.routes.size, c.wires.length)
    const doc = project(k, sheet('test', c))
    const saved = readFile(serialize(doc))
    assert.deepEqual(saved, JSON.parse(JSON.stringify(doc)))
    const portable = readFile(serialize(bundle(c, lib)))
    if (portable.format !== 'ewbs') throw Error(k)
    assert.deepEqual(merge([], portable).circuit, JSON.parse(JSON.stringify(c)))
  })
test('multi-selection resizing transforms pins in local coordinates, preserves metric data, route and logic', () => {
  const a = mk('input', 'A'),
    b = mk('not', 'B'),
    d = mk('output', 'Y')
  a.x = -200
  d.x = 200
  b.turn = 1
  b.flip = true
  const start = initialize(
    { parts: [a, b, d], wires: [link('A', 'Y', 'B', 'A'), link('B', 'Y', 'Y', 'A')] },
    lib,
    1e-4,
  )
  const next = scaleSymbols(start, ['A', 'B'], () => ({ x: 2, y: 0.5, locked: false }))
  assert.deepEqual(start.wires, next.wires)
  assert.deepEqual(
    start.parts.map((o) => o.physical),
    next.parts.map((o) => o.physical),
  )
  assert.deepEqual(simulate(start, lib).result, simulate(next, lib).result)
  const geom = geometry(next, lib)
  assert.equal(geom.pins.get('B.A')!.y, 120)
  assert.equal(geom.pins.get('A.Y')!.x, -100)
  assert.equal(geom.routes.get(next.wires[0].id)!.at(-1)!.y, 120)
  assert.equal(partBox(next.parts[1], lib).w, 44)
  assert.equal(partBox(next.parts[1], lib).h, 240)
  assert.deepEqual(partSize(b, lib), { w: 120, h: 88 })
  const resized = dragSymbol(next, ['B'], 'B', { x: 22, y: 120 }, { x: 44, y: 60 }, false)
  assert.deepEqual(resized.parts[1].graphic, { x: 1, y: 1, locked: false })
  assert.deepEqual(readFile(serialize(bundle(next, lib))), JSON.parse(JSON.stringify(bundle(next, lib))))
})
test('synchronization preserves verified geometry and existing traces', () => {
  const a = initialize(
    { parts: [mk('input', 'A'), mk('output', 'B')], wires: [link('A', 'Y', 'B', 'A')] },
    lib,
    0.0001,
  )
  a.parts[0].physical!.estimated = false
  a.parts[0].physical!.x = 3
  a.wires[0].trace!.via = [{ x: 0.07, y: 0.1 }]
  const b = initialize({ ...a, parts: [...a.parts, mk('resistor', 'R')] }, lib, 0.00005)
  assert.deepEqual(b.parts.slice(0, 2), a.parts)
  assert.deepEqual(b.wires, a.wires)
  assert.equal(b.parts[2].physical!.estimated, true)
})
