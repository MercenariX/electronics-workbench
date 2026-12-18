import assert from 'node:assert/strict'
import { launch, openTile } from './foundation.mjs'
const { browser, page, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
page.setDefaultTimeout(6000)
const board = page.locator('svg.canvas')
const parts = board.locator('.part')
const main = board.locator(':scope > g[transform]').first()
const to = (x, y) =>
  main.evaluate(
    (e, pt) => {
      const p = new DOMPoint(...pt).matrixTransform(e.getScreenCTM())
      return [p.x, p.y]
    },
    [x, y],
  )
const link = async (i, a, j, b) => {
  await parts
    .nth(i)
    .locator('[data-pin="' + a + '"]')
    .click()
  await parts
    .nth(j)
    .locator('[data-pin="' + b + '"]')
    .click()
}
const count = (n) =>
  page.waitForFunction((n) => document.querySelectorAll('svg.canvas .wire').length === n, n)
try {
  await page.locator('button[title^="New schematic"]').first().click()
  for (const [kind, x, y] of [
    ['text', 15, -165],
    ['voltageRail', -210, -50],
    ['resistor', 20, -50],
    ['ground', 145, 75],
  ]) {
    await (await openTile(page, kind)).click()
    await page.mouse.click(...(await to(x, y)))
    if (kind === 'text') await page.locator('dialog .primary').click()
  }
  await link(1, 'P', 2, 'P')
  await link(2, 'N', 3, 'G')
  await count(2)
  const position = parts.nth(1).locator('[data-pin=P]')
  const dot = () => board.locator('[data-trace] [data-flow]').first()
  await page.keyboard.press('F5')
  await board.locator('[data-animation=running]').waitFor()
  const forward = board.locator('[data-trace] path[data-wire-color="current"][stroke="#007137"]')
  assert.ok((await forward.count()) >= 1)
  assert.ok(Number(await forward.first().locator('..').getAttribute('data-wire-current')) > 0)
  const before = await dot().evaluate((el) => el.style.strokeDashoffset)
  await page.waitForTimeout(110)
  assert.notEqual(await dot().evaluate((el) => el.style.strokeDashoffset), before)
  await page.keyboard.press('Shift+F5')
  assert.equal(await board.locator('[data-flow]').count(), 0)
  assert.ok(await position.count())
  assert.deepEqual(errors, [])
  console.log(
    'fresh canvas with annotation then circuit: analog auto-selection, green signed flow and moving measured current',
  )
} finally {
  await browser.close()
}
