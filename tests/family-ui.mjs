import { decodeProject } from './files.mjs'
import { launch, openTile } from './foundation.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(4500)
const d = p.locator('dialog'),
  K = (k) => p.keyboard.press('Control+' + k),
  count = p.locator('[data-count]')
const part = p.locator('[data-custom-symbol]').first()
const download = async (k) => {
  const [file] = await Promise.all([p.waitForEvent('download'), K(k)])
  return decodeProject(await readFile(await file.path(), 'utf8'))
}
try {
  await p.waitForSelector('.part')
  await K('t')
  await K('Shift+k')
  await d.locator('[data-family-create]').click()
  await d.locator('input').first().fill('NAND variable')
  await d.locator('[data-family-kind]').selectOption('nandFamily')
  await d.locator('[data-family-size]').selectOption('4')
  await d.locator('.symbolEditor summary').click()
  assert.equal(await d.locator('[data-pin-demo]').count(), 5)
  await d.locator('.primary').click()
  const rect = await p.locator('.canvas').boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  await p.mouse.click(x, y)
  await (await openTile(p, 'input')).click()
  await p.mouse.click(x - 246, y + 45)
  await p.locator('.switch [data-pin=Y]').click()
  await p.locator('[data-pin=D3]').click()
  // An exactly horizontal SVG centerline has a zero-height geometric bounding box.
  await p.waitForSelector('.wire', { state: 'attached' })
  await part.click()
  await count.selectOption('2')
  assert.match(await d.innerText(), /D3/)
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('.wire').count(), 1)
  assert.equal(await p.locator('[data-pin=D3]').count(), 1)
  await count.selectOption('2')
  await d.locator('.primary').click()
  assert.equal(await p.locator('.wire').count(), 0)
  assert.equal(await p.locator('[data-pin=D3]').count(), 0)
  await K('z')
  assert.equal(await p.locator('.wire').count(), 1)
  await count.selectOption('6')
  assert.equal(await p.locator('[data-pin=D5]').count(), 1)
  const a = await download('s')
  assert.equal(a.sheets.at(-1).circuit.parts[0].count, 6)
  assert.equal(a.defs[0].family.size, 4)
  await p.locator('[data-model-tools]>summary').click()
  await p.locator('[data-fork]').click()
  await p.locator('[data-proof="ok"]').waitFor()
  const forked = await download('s')
  const selected = forked.sheets.at(-1).circuit.parts[0]
  assert.equal(forked.defs.length, 2)
  assert.equal(selected.count, 6)
  assert.equal(selected.impl, forked.defs[1].id)
  assert.equal(forked.defs[1].association.count, 6)
  assert.equal(forked.defs[1].family, undefined)
  assert.equal(forked.defs[1].circuit.parts.length, 8)
  await p.locator('[data-model]').selectOption('')
  assert.equal(await count.inputValue(), '6')
  assert.equal(await p.locator('.wire').count(), 1)
  console.log(
    'Independent six-input implementation and restoration of the generated family retained all pins',
  )
  await part.dblclick()
  await p.waitForSelector('.publish')
  assert.equal(await p.locator('.part').count(), 8)
  assert.equal(await p.locator('.wire').count(), 7)
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/family.png' })
  await p.reload()
  await p.waitForSelector('.publish')
  assert.equal(await p.locator('.part').count(), 8)
  assert.deepEqual(errors, [])
  console.log(
    'Generated structure, count change, disconnection confirmation, cancel, undo and saved instance width passed',
  )
} catch (e) {
  console.error(errors, await d.locator('.warn').allTextContents())
  await p.screenshot({ path: '../checks03/family-error.png' })
  throw e
} finally {
  await browser.close()
}
