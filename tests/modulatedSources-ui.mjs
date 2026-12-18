import { launch } from './foundation.mjs'
import { tsImport } from 'tsx/esm/api'
import assert from 'node:assert/strict'
const { part, project, sheet, wire } = await tsImport('../src/core/model.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { page: p, browser, errors } = await launch()
const find = (s) => p.locator(s)
const add = (type, id, x, y, params) => ({ ...part(type, { x, y }, id), id, params })
const connect = (a, ap, b, bp) => wire({ id: a, pin: ap }, { id: b, pin: bp })
try {
  for (const [type, field, newValue] of [
    ['amSource', 'Modulation depth', '25%'],
    ['fmSource', 'Frequency deviation', '600 Hz'],
    ['noiseSource', 'Noise seed', '187'],
  ]) {
    const doc = project(type, {
      ...sheet(type, {
        parts: [
          add(type, 'V', -180, 0, { offset: 1, amplitude: 2 }),
          add('resistor', 'R', 90, -100, { resistance: 1000 }),
          add('ground', 'G', 90, 100),
        ],
        wires: [connect('V', 'P', 'R', 'P'), connect('V', 'N', 'G', 'G'), connect('R', 'N', 'G', 'G')],
      }),
      mode: 'analog',
    })
    await find('input[type=file]').setInputFiles({
      name: type + '.ewb',
      mimeType: 'application/json',
      buffer: Buffer.from(serialize(doc)),
    })
    await find('dialog .primary').click()
    await find('.part[data-id=V]').click()
    const points = find('.waveplot polyline')
    const before = await points.getAttribute('points')
    const input = p.getByLabel(field, { exact: true })
    await input.fill(newValue)
    await input.press('Enter')
    assert.notEqual(await points.getAttribute('points'), before, type)
    await find('.part[data-id=R]').click()
    await p.keyboard.press('F6')
    const v = find('[data-part-measurements=R] [data-measure=voltage] strong')
    assert.match(await v.textContent(), /V$/)
  }
  assert.deepEqual(errors, [])
  console.log('AM depth, FM deviation, seeded noise preview, and native resistor output passed')
} finally {
  await browser.close()
}
