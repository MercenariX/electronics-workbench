import assert from 'node:assert/strict'
import test from 'node:test'
import { importSpice, spiceNumber, SpiceError } from '../src/core/spice'
import { library, part, wire, type Part } from '../src/core/model'
import { bundle, readFile, serialize, merge } from '../src/core/packages'
import { matches } from '../src/core/variants'
import { analog } from '../src/simulation/analog'
import { parseSI } from '../src/core/devices'
const source = `* Compound two-port load
.SUBCKT Series P N
X1 P mid Stage
X2 mid N stage
.ENDS Series
.subckt Stage P N
R1 P N 1K
C1 P N 100n
.ends
.end`
test('SPICE numbers distinguish M, MEG, prefixes and scientific notation', () => {
  assert.equal(spiceNumber('22M'), 0.022)
  assert.equal(spiceNumber('22meg'), 22e6)
  assert.equal(spiceNumber('2e-3'), 0.002)
  assert.equal(spiceNumber('.125K'), 125)
  assert.equal(parseSI('22M'), 22e6)
  for (const s of ['1Megohm', 'NaN', '1+2', '0', '-1', '1e500', '22mil', '{R}'])
    assert.throws(() => spiceNumber(s), SpiceError)
})
test('a SPICE hierarchy is editable, substitutes by port name and produces the expected DC load', () => {
  const pkg = importSpice(source)
  const [stage, series] = pkg.defs,
    l = library(pkg.defs)
  assert.deepEqual(
    pkg.defs.map((d) => d.name),
    ['Stage', 'Series'],
  )
  assert.equal(series.circuit.parts.filter((p) => p.type === stage.id).length, 2)
  assert.equal(stage.circuit.parts.find((p) => p.ref === 'R1')!.params?.resistance, 1000)
  assert.deepEqual(
    stage.ports.map((p) => p.name),
    ['P', 'N'],
  )
  const device = (type: string, id: string): Part => ({ ...part(type, { x: 0, y: 0 }, id), id })
  const p = device('resistor', 'R')
  assert.ok(matches(p, series, l))
  p.impl = series.id
  const v = device('dcv', 'V'),
    g = device('ground', 'G')
  const c = {
    parts: [v, g, p],
    wires: [
      wire({ id: 'V', pin: 'P' }, { id: 'R', pin: 'P' }),
      wire({ id: 'V', pin: 'N' }, { id: 'R', pin: 'N' }),
      wire({ id: 'V', pin: 'N' }, { id: 'G', pin: 'G' }),
    ],
  }
  const doc = readFile(serialize(bundle(c, l)))
  assert.equal(doc.defs.length, 2)
  const s = analog(c, l, 0, 1e5)
  assert.ok(Math.abs(s.readings.get('R')!.i - 5 / 2000.01) < 1e-10)
  const merged = merge(pkg.defs, importSpice(source))
  assert.deepEqual(
    merged.defs.map((d) => d.name),
    ['Stage', 'Series', 'Stage (2)', 'Series (2)'],
  )
  assert.ok(merged.defs[3].circuit.parts.some((p) => p.type === merged.defs[2].id))
})
test('SPICE errors are local, bounded and atomic', () => {
  const cases: [string, number][] = [
    ['.include data', 1],
    ['.subckt U A B\nR1 A B 1k\nD1 A B model\n.ends', 3],
    ['.subckt A P N\nX1 P N B\n.ends\n.subckt B P N\nX1 P N A\n.ends', 5],
    ['.subckt U A B\nR1 A B 1k\nr1 a b 2K\n.ends', 3],
    ['.subckt U A B\nL1 A B 0\n.ends', 2],
    ['.subckt U A A\nR1 A B 1k\n.ends', 1],
    ['.subckt U A B\nX1 A B missing\n.ends', 2],
    ['.subckt U A B\nR1 A misspelling 2K\n.ends', 1],
    ['.subckt U A B\nR1 A B 1k\n.ends U\n.end\n.more', 5],
  ]
  for (const [s, n] of cases)
    assert.throws(
      () => importSpice(s),
      (e) => e instanceof SpiceError && e.line === n,
      s,
    )
  const d = importSpice('.subckt Tank IN OUT\nL1 IN OUT 1m\nC1 OUT 0 50n\n.ends Tank').defs[0]
  assert.equal(d.circuit.parts.find((p) => p.type === 'inductor')?.params?.inductance, 0.001)
  assert.ok(d.circuit.parts.some((p) => p.type === 'ground'))
})
