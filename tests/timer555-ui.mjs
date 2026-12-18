import assert from 'node:assert/strict'
import { tsImport } from 'tsx/esm/api'
import { launch } from './foundation.mjs'

const { part, project, sheet, wire } = await tsImport('../src/core/model.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { browser, page, errors } = await launch(process.env.EWB_HTML || 'dist/index.html', true)
const make = (type, id, x, y, params) => ({ ...part(type, { x, y }, id), id, params })
const link = (a, ap, b, bp) => wire({ id: a, pin: ap }, { id: b, pin: bp })
try {
  assert.equal(await page.locator('[data-kind="timer555"]').getAttribute('data-category'), 'drawHybrid')
  const circuit = {
    parts: [
      make('voltageRail', 'V', -270, -100, { dc: 9, impedance: 0.01 }),
      make('timer555', 'IC', 0, 0),
      make('resistor', 'RL', 200, 0, { resistance: 1000 }),
      make('ground', 'G', 200, 145),
    ],
    wires: [
      link('V', 'P', 'IC', 'VCC'),
      link('IC', 'VCC', 'IC', 'RESET'),
      link('IC', 'GND', 'G', 'G'),
      link('IC', 'TRIG', 'G', 'G'),
      link('IC', 'THRES', 'G', 'G'),
      link('IC', 'OUT', 'RL', 'P'),
      link('RL', 'N', 'G', 'G'),
    ],
  }
  const doc = project('555 output test', { ...sheet('Native timer', circuit), mode: 'analog' })
  await page.locator('input[type=file]').setInputFiles({
    name: '555.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(doc)),
  })
  await page.locator('dialog .primary').click()
  await page.locator('.part[data-id=RL]').click()
  await page.keyboard.press('F6')
  await page.keyboard.press('F6')
  const value = page.locator('[data-part-measurements=RL] [data-measure=voltage] strong')
  assert.ok(Math.abs(parseFloat(await value.textContent()) - 8.738) < 0.01)
  assert.deepEqual(errors, [])
  console.log('555 native Draw tile, project import and loaded output passed with no network')
} finally {
  await browser.close()
}
