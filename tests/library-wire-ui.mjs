import assert from 'node:assert/strict'
import { launch, openTile } from './foundation.mjs'

const { browser, page, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
page.setDefaultTimeout(6000)
const canvas = page.locator('svg.canvas')
const placed = canvas.locator('.part')
const wireTool = page.locator('[data-library-tool=wire]')
const toolbarWire = page.locator('.toolbar button[title^="Wire"]')
const field = page.locator('[data-component-search]')
const pin = (n, name) => placed.nth(n).locator('[data-pin="' + name + '"]')
const screenPoint = (x, y) =>
  canvas
    .locator(':scope > g[transform]')
    .first()
    .evaluate(
      (g, point) => {
        const p = new DOMPoint(...point).matrixTransform(g.getScreenCTM())
        return [p.x, p.y]
      },
      [x, y],
    )

try {
  await page.locator('button[title^="New schematic"]').first().click()
  assert.equal(await wireTool.getAttribute('data-kind'), null, 'Wire is not a placeable component')
  assert.equal(await wireTool.getAttribute('draggable'), null)
  assert.equal(await wireTool.locator('kbd').textContent(), 'W')
  for (const [kind, x, y] of [
    ['input', -210, -95],
    ['output', 150, -95],
  ]) {
    await (await openTile(page, kind)).click()
    await page.mouse.click(...(await screenPoint(x, y)))
  }
  await field.fill('not-a-library-term')
  assert.equal(await wireTool.count(), 0)
  await field.fill('wire')
  await field.press('ArrowDown')
  assert.equal(await wireTool.evaluate((el) => document.activeElement === el), true)
  await field.press('Enter')
  assert.equal(
    await toolbarWire.getAttribute('aria-pressed'),
    'true',
    'Search activated the normal Wire tool',
  )
  assert.equal(await wireTool.getAttribute('aria-pressed'), 'true')
  await pin(0, 'Y').click()
  await page.keyboard.down('Shift')
  await page.mouse.click(...(await screenPoint(-25, 40)))
  await page.keyboard.up('Shift')
  await pin(1, 'A').click()
  await canvas.locator('.wire').first().waitFor()
  assert.equal(await canvas.locator('.wire').count(), 1)
  assert.equal(await placed.count(), 2)
  await page.keyboard.press('Escape')
  assert.equal(await wireTool.getAttribute('aria-pressed'), 'false')
  await toolbarWire.click()
  assert.equal(
    await wireTool.getAttribute('aria-pressed'),
    'true',
    'Toolbar and library share active state',
  )
  await page.evaluate(() => {
    const pref = JSON.parse(localStorage.getItem('ewb.preferences'))
    localStorage.setItem(
      'ewb.preferences',
      JSON.stringify({ ...pref, keys: { ...pref.keys, wire: 'Shift+W' } }),
    )
  })
  await page.reload()
  assert.equal(await wireTool.locator('kbd').textContent(), 'Shift+W')
  await page.keyboard.press('Shift+w')
  assert.equal(await wireTool.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log(
    'Library Wire is searchable, reuses the real tool and respects its configured shortcut offline',
  )
} finally {
  await browser.close()
}
