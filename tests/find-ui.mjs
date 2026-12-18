import { launch } from './foundation.mjs'
import { autosaved } from './files.mjs'
import assert from 'node:assert/strict'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5100)
const el = (s) => p.locator(s),
  press = (k) => p.keyboard.press(k)
const part = (id) => el('.part[data-id="' + id + '"]')
const search = async () => {
  await press('Control+Shift+f')
  await el('.findGrid').first().waitFor()
}
const run = async (q) => {
  await press('Control+k')
  await el('[role=combobox]').fill(q)
  await press('Enter')
}
const filter = (k, v) => el('[data-find=' + k + ']').selectOption(v)
const hits = async (n) => assert.equal(await el('[data-hit-count]').innerText(), String(n))
const state = async () => {
  await p.waitForTimeout(550)
  return autosaved(p)
}
try {
  await part('U1').waitFor()
  await run('Find and select')
  await filter('type', 'xor')
  await hits(2)
  await el('.findGrid summary').click()
  await filter('result', 'logic')
  await hits(2)
  await el('[data-find=net]').fill('A.Y')
  await hits(1)
  await el('[data-find=net]').fill('')
  await hits(2)
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/find.png' })
  await el('dialog .primary').click()
  assert.match(await el('.itemname').innerText(), /2 elements/)
  await el('.bulkFields summary').click()
  await el('[data-bulk-field]').selectOption('vHigh')
  await el('[data-bulk-value]').fill('3.3 V')
  await el('[data-bulk-apply]').click()
  assert.match(await el('.confirmDetails').innerText(), /3.3 V/)
  await el('dialog .primary').click()
  const voltage = async () =>
    (await state()).sheets[0].circuit.parts.filter((p) => p.type === 'xor').map((q) => q.params?.vHigh)
  assert.deepEqual(await voltage(), [3.3, 3.3])
  await press('Control+z')
  assert.deepEqual(await voltage(), [undefined, undefined])
  await press('Control+y')
  assert.deepEqual(await voltage(), [3.3, 3.3])
  console.log('Logic and net selection, shared value change, review and undo/redo passed')
  await press('Escape')
  await run('new schematic')
  await run('resistor')
  await el('.canvas').click({ position: { x: 370, y: 270 } })
  assert.equal(await el('.part').count(), 1)
  await search()
  await filter('scope', 'project')
  await filter('category', 'gates')
  await el('.findGrid summary').click()
  await filter('field', 'vHigh')
  await el('[data-find=number]').fill('3300mV')
  await hits(2)
  await el('.hitList button').nth(1).click()
  assert.equal(await el('[aria-label=Reference]').inputValue(), 'U1')
  await press('Control+k')
  await el('[role=combobox]').fill('save')
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/palette.png' })
  await press('ArrowDown')
  assert.ok(await el('.commandList [aria-selected=true]').count())
  await press('Escape')
  await press('Control+Shift+k')
  await el('.definitionEditor').waitFor()
  await press('Escape')
  assert.deepEqual(errors, [])
  console.log(
    'Palette insertion, project filtering with SI units, jump, keyboard navigation and constructor shortcut passed',
  )
} catch (e) {
  console.error(
    errors,
    (await el('.dialog').allInnerTexts()).map((x) => x.slice(-380)),
  )
  await p.screenshot({ path: '../checks03/findErr.png' })
  throw e
} finally {
  await browser.close()
}
