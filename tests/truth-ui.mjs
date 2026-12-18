import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
const d = p.locator('dialog'),
  rows = d.locator('.ruleRows>.row')
const button = (name) => d.getByRole('button', { name, exact: true })
try {
  await p.waitForSelector('.part')
  await p.keyboard.press('Control+a')
  await p.keyboard.press('Control+Shift+k')
  await d.locator('input').first().fill('8 cases')
  await d.locator('[data-truth-limit]').selectOption('2')
  assert.ok(await d.locator('[data-truth-generate]').isDisabled())
  await d.locator('[data-truth-limit]').selectOption('3')
  await d.locator('[data-truth-generate]').click()
  assert.equal(await rows.count(), 8)
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    d.locator('[data-rule-download]').click(),
  ])
  const text = await readFile(await file.path(), 'utf8')
  assert.match(text, /I1,I2,I3,O1,O2/)
  await rows.first().locator('input').last().fill('11')
  await button('Done').click()
  await button('Verify schematic').click()
  assert.match(await d.locator('[data-truth-report]').innerText(), /000 → Measured 00 · Expected 11/)
  await d.locator('.defLogic>.secondary').click()
  const csv = d.locator('[data-rule-file]')
  const load = (s) =>
    csv.setInputFiles({ name: 'table.csv', mimeType: 'text/csv', buffer: Buffer.from(s) })
  await load('0,0')
  await d.locator('.editorRules .warn').waitFor()
  await load(text)
  await d.locator('.editorRules .warn').waitFor({ state: 'hidden' })
  assert.equal(await rows.first().locator('input').last().inputValue(), '00')
  await button('Done').click()
  await button('Verify schematic').click()
  assert.match(await d.locator('[data-truth-report]').innerText(), /All rows match/)
  await d.locator('.primary').click()
  await p.locator('[data-branch=drawBlocks]').click()
  await p.waitForSelector('.mine [data-kind]')
  assert.deepEqual(errors, [])
  console.log(
    'Constructor enumeration, bounded generation, manual comparison, and CSV round trip passed',
  )
} finally {
  await browser.close()
}
