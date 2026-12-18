import { decodeProject } from './files.mjs'
import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
const press = (k) => p.keyboard.press(k)
const D = p.locator('dialog')
const primary = D.locator('.primary')
const edit = () => D.locator('.defLogic>.secondary').click()
const finish = () => D.locator('.editorRules>.row:last-child button').last().click()
const output = (i) => D.locator('.ruleRows>.row').nth(i).locator('input').last()
try {
  await p.waitForSelector('.part')
  await press('Control+t')
  await press('Control+Shift+k')
  await D.locator('input').first().fill('Parity')
  await D.getByLabel('Input count').selectOption('3')
  await D.getByLabel('Output count').selectOption('2')
  assert.equal(await D.locator('.port').count(), 5)
  assert.equal(await primary.isDisabled(), true)
  assert.equal(await D.locator('.packageBody').count(), 0)
  assert.equal(await D.getByLabel('Additional heat').count(), 0)
  await edit()
  assert.equal(await D.locator('.ruleRows>.row').count(), 8)
  for (let i = 0; i < 8; i++) {
    const n = Array.from(i.toString(2)).filter((x) => x === '1').length
    await output(i).fill(n % 2 ? '10' : '01')
  }
  const first = D.locator('.ruleRows input').first()
  await first.fill('-00')
  assert.ok(await D.locator('.editorRules .warn').isVisible())
  await first.fill('000')
  await finish()
  assert.ok(await primary.isEnabled())
  if (process.env.SHOTS) await p.screenshot({ path: '../constructor.png' })
  await primary.click()
  await p.locator('.canvas').click({ position: { x: 300, y: 300 } })
  const item = p.locator('.part').first()
  await item.dblclick()
  assert.equal(await D.locator('input').first().inputValue(), 'Parity')
  await edit()
  await output(0).fill('ZZ')
  await finish()
  await primary.click()
  const [download] = await Promise.all([p.waitForEvent('download'), press('Control+s')])
  const doc = decodeProject(await fs.readFile(await download.path(), 'utf8'))
  const circuit = doc.sheets.at(-1).circuit
  assert.equal(doc.sheets.at(-1).source, undefined)
  assert.equal(doc.defs.length, 2)
  assert.equal(doc.defs[0].rules[0].then, '01')
  assert.equal(doc.defs[1].rules[0].then, 'ZZ')
  assert.equal(circuit.parts[0].type, doc.defs[1].id)
  assert.equal(circuit.parts[0].housing, undefined)
  assert.equal(doc.defs[1].housing, undefined)
  assert.deepEqual(errors, [])
  console.log(
    'standalone table, ambiguity check, no obsolete package settings and isolated versioning passed',
  )
  await press('Control+t')
  const spice = async () => {
    await p.locator('header nav button').first().click()
    await p.locator('.menu button').filter({ hasText: 'Import passive SPICE' }).click()
  }
  await spice()
  const net = D.locator('.spiceText')
  await net.fill('.SUBCKT Broken P N\n.include other\n.ENDS')
  assert.ok(await primary.isDisabled())
  assert.match(await D.locator('.warn').innerText(), /Line 2/)
  const example = '.SUBCKT Zload P N\nR1 P N 4.7k\nC1 P N 47n\n.ENDS Zload'
  await D.locator('input[type=file]').setInputFiles({
    name: 'Zload.lib',
    mimeType: 'text/plain',
    buffer: Buffer.from(example),
  })
  await p.waitForFunction(() => !document.querySelector('dialog .primary').disabled)
  await primary.click()
  await p.locator('.canvas').click({ position: { x: 300, y: 270 } })
  await p.locator('.part').first().dblclick()
  await p.waitForSelector('.publish')
  assert.equal(await p.locator('.part').count(), 6)
  assert.equal(await p.locator('.wire').count(), 6)
  if (process.env.SHOTS) await p.screenshot({ path: '../spiceopen.png' })
  await spice()
  await net.fill(example)
  await D.getByText(/Components · Zload \(2\)/).waitFor()
  await primary.click()
  await press('Escape')
  await press('Control+z')
  assert.deepEqual(errors, [])
  console.log('SPICE rejection, local file import, editable circuit and collision handling passed')
} finally {
  await browser.close()
}
