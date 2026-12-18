import test from 'node:test'
import assert from 'node:assert/strict'
import { part, project, sheet, wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { wave, waveformRate } from '../src/simulation/wave'
import { analog } from '../src/simulation/analog'
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
const p = (type: string, id: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
const link = (a: string, ap: string, b: string, bp: string) =>
  wire({ id: a, pin: ap }, { id: b, pin: bp })
test('AM voltage source has editable modulation depth and true envelope sidebands', () => {
  const s = {
    ...p('amSource', 'V'),
    params: { freq: 1000, modulationHz: 100, modulationDepth: 50, amplitude: 2, offset: 1, phase: 90 },
  }
  near(wave(s, 0), 3)
  near(wave(s, 0.0025), -2)
  near(wave(s, 0.0075), 0)
  near(waveformRate(s), 1100)
})
test('FM integrates the signed frequency deviation while preserving amplitude', () => {
  const s = {
    ...p('fmSource', 'V'),
    params: { freq: 1000, modulationHz: 100, frequencyDeviation: 300, amplitude: 2 },
  }
  near(wave(s, 0), 0)
  near(wave(s, 0.0025), 2 * Math.sin(5 * Math.PI + 3))
  near(wave(s, 0.005), 2 * Math.sin(10 * Math.PI + 6))
  near(waveformRate(s), 1400)
})
test('seeded noise repeats, holds within sample interval, and changes with seed', () => {
  const s = { ...p('noiseSource', 'V'), params: { freq: 100, amplitude: 2, offset: 1, noiseSeed: 42 } }
  near(wave(s, 0.0001), wave(s, 0.0099))
  assert.notEqual(wave(s, 0.01), wave(s, 0.0099))
  assert.notEqual(wave(s, 0.01), wave({ ...s, params: { ...s.params, noiseSeed: 43 } }, 0.01))
  assert.ok(Array.from({ length: 100 }, (_, k) => wave(s, k / 99)).every((x) => x >= -1 && x <= 3))
})
test('each source is a real driven two-terminal part and survives file reopen', () => {
  for (const t of ['amSource', 'fmSource', 'noiseSource']) {
    const s = { ...p(t, 'V'), params: { impedance: 2, amplitude: 1, offset: 1, freq: 1000 } }
    const r = { ...p('resistor', 'R'), params: { resistance: 1000 } }
    const c = {
      parts: [s, r, p('ground', 'G')],
      wires: [link('V', 'P', 'R', 'P'), link('V', 'N', 'G', 'G'), link('R', 'N', 'G', 'G')],
    }
    const saved = readFile(serialize(project(t, sheet(t, c))))
    assert.ok(saved.format === 'ewb')
    const cr = saved.sheets[0].circuit
    near(analog(cr, new Map(), 0, Infinity).readings.get('R')!.v, 1000 / 1002)
    for (const time of [0.00013, 0.00197]) {
      near(analog(cr, new Map(), time, 1e-5).readings.get('R')!.v, (wave(s, time) * 1000) / 1002)
    }
  }
})
