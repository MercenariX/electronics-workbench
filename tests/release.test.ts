import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { readFile, serialize } from '../src/core/packages'
import { insertPackage, portable } from '../src/core/spatial'
import { project, sheet, library, type Part } from '../src/core/model'
import { contract } from '../src/simulation/contract'
import { runExperiment, statusOf } from '../src/simulation/experiments'

const load = (name: string) => readFile(readFileSync('examples/' + name, 'utf8'))
const near = (x: number, y: number, error: number) =>
  assert.ok(Math.abs(x - y) < error, x + ' vs ' + y + ' ± ' + error)
test('Bundled testbenches run after reading the release file, with independently verified samples', () => {
  const doc = load('Engineering-Tests.ewb')
  assert.ok(doc.format === 'ewb')
  const snapshot = serialize(doc),
    lib = library(doc.defs)
  let samples = 0,
    runs = 0,
    checks = 0
  const kinds = new Set<string>()
  for (const s of doc.sheets)
    for (const o of s.experiments ?? []) {
      const report = runExperiment(o, s, lib)
      assert.equal(statusOf(report), 'testPass', o.name)
      kinds.add(o.mode)
      runs += report.runs.length
      checks += report.checked
      for (const run of report.runs) {
        assert.deepEqual(run.warnings, [])
        samples += run.samples[0].length
        const [x, y] = run.settings.map((a) => a.value)
        const [a, b, c] = run.summary.map(Number)
        if (o.mode === 'dc') {
          const current = y / (x + 2000 + 0.01)
          near(a, current, 1e-9)
          near(b, x * current ** 2, 1e-8)
          near(c, current * 2000, 1e-6)
        } else if (o.mode === 'frequency') {
          const omegaRC = 2 * Math.PI * x * 1e-4
          near(a, -10 * Math.log10(1 + omegaRC ** 2), 0.0004)
          near(b, (-180 / Math.PI) * Math.atan(omegaRC), 0.006)
        } else if (o.mode === 'analog') {
          // The step at sample 10 is integrated over that interval by backward Euler.
          near(a, 10e-6 + Math.log(2) * 1000 * x, 1e-6)
        } else if (o.mode === 'digital' && o.axes.length) {
          // Check every bit before the shared reset, including 15 → 0.
          for (let i = 0; i < 3; i++) {
            const bits = run.samples
              .slice(3)
              .reverse()
              .map((col) => col[i])
              .join('')
            assert.equal(parseInt(bits, 2), (x + (i ? 1 : 0)) % 16)
          }
        }
      }
    }
  assert.deepEqual(kinds, new Set(['digital', 'analog', 'dc', 'frequency']))
  assert.equal(runs, 59)
  assert.equal(checks, 768)
  assert.equal(samples, 2233)
  assert.equal(serialize(doc), snapshot)
})
test('Release .ewbs includes working alternatives, saved checks and its isolated CMOS region', () => {
  const pkg = load('Gate-Variants.ewbs')
  assert.ok(pkg.format === 'ewbs')
  const { doc } = insertPackage(
    project('New', sheet('NAND')),
    pkg,
    { x: 300, y: -100 },
    { w: 1000, h: 600 },
  )
  assert.equal(doc.defs.length, 2)
  const [s, region] = doc.sheets
  const lib = library(doc.defs)
  const device = s.circuit.parts.find((p) => p.id === 'U1')!
  assert.equal(device.overrides?.Q3_onR, 0.25)
  assert.equal(region.placement?.parent, s.id)
  assert.equal(region.source, device.impl)
  const active = portable(doc, s, s.circuit, false, true)
  assert.equal(active.defs.length, 1)
  assert.equal(active.defs[0].id, device.impl)
  for (const d of doc.defs) {
    const p: Part = {
      ...device,
      impl: d.id,
      overrides: d.id === device.impl ? device.overrides : undefined,
    }
    assert.deepEqual(contract(p, lib), { cases: 4 })
    const changed = {
      ...s,
      circuit: { ...s.circuit, parts: s.circuit.parts.map((q) => (q === device ? p : q)) },
    }
    assert.equal(statusOf(runExperiment(s.experiments![0], changed, lib)), 'testPass')
  }
})
