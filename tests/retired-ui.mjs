import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch } from './foundation.mjs'
import { autosaved, decodeProject } from './files.mjs'
import { tsImport } from 'tsx/esm/api'
const { categories } = await tsImport('../src/core/devices.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { page: p, browser, errors } = await launch(undefined, true)
p.setDefaultTimeout(6000)
const find = (s) => p.locator(s)
const press = (s) => p.keyboard.press(s)
const modes = () =>
  find('.labbar select')
    .first()
    .locator('option')
    .evaluateAll((xs) => xs.map((x) => x.value))
async function check() {
  assert.deepEqual(await modes(), ['digital', 'analog'])
  assert.equal(await find('[data-layout],.layout,[data-legacy],.heatEdit,.library .limited').count(), 0)
  const kinds = await find('.library [data-kind]').evaluateAll((xs) => xs.map((x) => x.dataset.kind))
  for (const id of categories.objects) assert.ok(!kinds.includes(id), id)
  assert.equal(await find('[data-kind=solenoid]').getAttribute('data-category'), 'drawIndicators')
}
try {
  await check()
  await p.waitForFunction(() => !!localStorage.getItem('ewb.current'))
  const original = await autosaved(p)
  const path = 'tests/fixtures/legacy/Heat-Spreading.ewb'
  const fixture = decodeProject(await readFile(path, 'utf8'))
  await find('input[type=file]').setInputFiles(path)
  await find('dialog .primary').click()
  await check()
  assert.equal(await find('.canvas .part').count(), 0)
  await find('.labbar select').first().selectOption('analog')
  await check()
  await find('.labbar select').first().selectOption('digital')
  await p.waitForFunction(() => {
    const raw = JSON.parse(localStorage.getItem('ewb.current'))
    return (raw?.payload ?? raw)?.sheets?.[0].mode === 'digital'
  })
  const saved = await autosaved(p)
  assert.deepEqual(saved.sheets[0].circuit, fixture.sheets[0].circuit)
  await p.evaluate(() =>
    localStorage.setItem(
      'ewb.preferences',
      JSON.stringify({ ...JSON.parse(localStorage.getItem('ewb.preferences')), legacyTools: true }),
    ),
  )
  await p.reload()
  await check()
  await find('header .btn').last().click()
  assert.equal(await find('dialog [data-legacy]').count(), 0)
  await press('Escape')
  const old = {
    ...original,
    sheets: original.sheets.map((s) => ({ ...s, mode: 'integrity', layoutOpen: true })),
  }
  await find('input[type=file]').setInputFiles({
    name: 'old.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(old)),
  })
  await find('dialog .primary').click()
  await check()
  assert.equal(await find('.canvas .wire').count(), 16)
  await press('F6')
  await find('[data-signal]').first().waitFor()
  await press('Shift+F5')
  await press('Control+k')
  await find('[role=combobox]').fill('testbench')
  await press('Enter')
  await find('.experiments').waitFor()
  assert.deepEqual(
    await find('.experiments')
      .getByLabel('Analysis', { exact: true })
      .locator('option')
      .evaluateAll((xs) => xs.map((x) => x.value)),
    ['digital', 'analog', 'dc', 'frequency'],
  )
  assert.deepEqual(errors, [])
  console.log(
    'Legacy file, autosave, old preferences, logic recovery, catalog and supported experiment modes passed',
  )
} finally {
  await browser.close()
}
