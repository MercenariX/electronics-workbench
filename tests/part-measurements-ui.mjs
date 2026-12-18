import assert from 'node:assert/strict'
import { tsImport } from 'tsx/esm/api'
import { launch } from './foundation.mjs'
import { autosaved } from './files.mjs'

const { part, project, sheet, wire } = await tsImport('../src/core/model.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const component = (type, id, x, y, params) => ({
  ...part(type, { x, y }, id),
  id,
  ...(params && { params }),
})
const circuit = {
  parts: [
    component('voltageRail', 'V', -230, -30, { dc: 5 }),
    component('resistor', 'R', 15, -30, { resistance: 1000 }),
    component('ground', 'G', 230, 96),
  ],
  wires: [
    wire({ id: 'V', pin: 'P' }, { id: 'R', pin: 'P' }),
    wire({ id: 'R', pin: 'N' }, { id: 'G', pin: 'G' }),
  ],
}
const doc = project('Probe without instrument', { ...sheet('Probe fixture', circuit), mode: 'analog' })
const { browser, page, errors } = await launch('dist/index.html', true)
const find = (s) => page.locator(s)
const select = async (id) => find('.canvas .part[data-id=' + id + ']').click()
const readout = (key) => find('.inspector [data-part-measurements] [data-measure=' + key + '] strong')
const expect = async (key, text) => {
  await readout(key).filter({ hasText: text }).waitFor({ timeout: 6000 })
  assert.equal(await readout(key).textContent(), text)
}
try {
  await find('input[type=file]').setInputFiles({
    name: 'probe.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(doc)),
  })
  await find('dialog[open] .primary').click()
  await select('R')
  assert.equal(await find('[data-part-measurements=R] > strong').textContent(), 'Measurements')
  await expect('voltage', '5 V')
  await expect('current', '5 mA')
  await expect('power', '25 mW')
  await find('[data-part-measurements=R] summary').click()
  await expect('pin-P', '5 V')
  await expect('pin-N', '0 V')

  await select('V')
  const dc = page.getByLabel('DC level', { exact: true })
  await dc.fill('-5 V')
  await dc.press('Enter')
  await select('R')
  await expect('voltage', '-5 V')
  await expect('current', '-5 mA')
  await expect('power', '25 mW')
  if (process.env.PART_MEASUREMENT_SHOT)
    await page.screenshot({ path: process.env.PART_MEASUREMENT_SHOT })
  await page.waitForFunction(() => localStorage.getItem('ewb.current')?.includes('"dc":-5'))
  const saved = (await autosaved(page)).sheets.find((s) => s.name === 'Probe fixture').circuit
  assert.deepEqual(saved.wires, circuit.wires)
  assert.deepEqual(
    saved.parts.map(({ id, type }) => [id, type]),
    [
      ['V', 'voltageRail'],
      ['R', 'resistor'],
      ['G', 'ground'],
    ],
  )

  await find('.labbar select').first().selectOption('digital')
  assert.equal(await find('[data-part-measurements]').count(), 0)
  await find('.labbar select').first().selectOption('analog')
  await select('G')
  await page.keyboard.press('Delete')
  await select('R')
  for (const name of ['voltage', 'current', 'power']) await expect(name, '—')
  assert.match(await find('[data-part-measurements=R]').textContent(), /Check connections, ground/)
  assert.deepEqual(errors, [])
  console.log(
    'On-disk Properties: ±5 V, ±5 mA, +25 mW, pin voltages, missing ground and no inserted instruments passed',
  )
} finally {
  await browser.close()
}
