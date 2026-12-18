import assert from 'node:assert/strict'
import { launch, openTile } from './foundation.mjs'
import { decodeProject } from './files.mjs'
import { readFile } from 'node:fs/promises'

const { browser, page, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
page.setDefaultTimeout(6000)
const placed = page.locator('.canvas .part')
const xy = (part) =>
  part.getAttribute('transform').then((s) =>
    s
      .match(/^translate\(([^ ]+) ([^ ]+)\)/)
      .slice(1)
      .map(Number),
  )
const boardPoint = (x, y) =>
  page
    .locator('.canvas > g[transform]')
    .first()
    .evaluate(
      (el, pt) => {
        const world = new DOMPoint(...pt).matrixTransform(el.getScreenCTM())
        return [world.x, world.y]
      },
      [x, y],
    )
const arm = async () => (await openTile(page, 'and')).click()
const pin = (n, id) =>
  placed
    .nth(n)
    .locator('[data-pin="' + id + '"]')
    .evaluate((el) => {
      const p = new DOMPoint(0, 0).matrixTransform(el.getScreenCTM())
      return { x: p.x, y: p.y }
    })
const coordinate = (n, id) =>
  placed
    .nth(n)
    .locator('[data-pin="' + id + '"]')
    .evaluate((el) => {
      const canvas =
        el.closest('svg.canvas')?.querySelector('g[transform]') ??
        el.closest('.canvas').querySelector('g[transform]')
      const q = new DOMPoint(0, 0)
        .matrixTransform(el.getScreenCTM())
        .matrixTransform(canvas.getScreenCTM().inverse())
      return [q.x, q.y]
    })
const waitCount = (n) =>
  page.waitForFunction((n) => document.querySelectorAll('.canvas .part').length === n, n)
const drag = async (before, after) => {
  await page.mouse.move(...before)
  await page.mouse.down()
  await page.mouse.move(...after, { steps: 6 })
}
try {
  await page.locator('button[title^="New schematic"]').first().click()
  await waitCount(0)
  await arm()
  await page.keyboard.down('Alt')
  await page.mouse.click(...(await boardPoint(-213, 17)))
  await page.keyboard.up('Alt')
  await waitCount(1)
  const [ax, ay] = await xy(placed.first())
  assert.ok(Math.abs(ay - 17) < 1, 'Alt bypasses grid rounding')
  assert.ok(Math.abs(ax + 213) < 1, 'Alt bypasses grid rounding')
  await arm()
  await page.mouse.move(...(await boardPoint(70, ay + 6)))
  await page.locator('[data-align-guide="y"]').waitFor({ state: 'attached' })
  const ghost = await xy(page.locator('.canvas .previewPart'))
  assert.equal(ghost[1], ay, 'ghost uses neighbor even off-grid')
  await page.mouse.down()
  await page.mouse.up()
  await waitCount(2)
  assert.deepEqual(await xy(placed.nth(1)), ghost, 'commit equals ghost')
  await drag(await boardPoint(ghost[0], ghost[1]), await boardPoint(ax + 5, ay + 130))
  await page.locator('[data-align-guide="x"]').waitFor({ state: 'attached' })
  await page.mouse.up()
  const [bx, by] = await xy(placed.nth(1))
  assert.equal(bx, ax, 'drag aligns on the perpendicular axis')
  assert.notEqual(by, ay)
  await arm()
  await page.keyboard.down('Alt')
  await page.mouse.click(...(await boardPoint(132, 22)))
  await page.keyboard.up('Alt')
  await waitCount(3)
  const [cx, cy] = await xy(placed.nth(2))
  assert.notEqual(cy, ay, 'Alt suppresses nearby align guide too')

  const start = await pin(0, 'Y')
  const [sx, sy] = await coordinate(0, 'Y')
  const end = await pin(2, 'A')
  const [ex, ey] = await coordinate(2, 'A')
  await page.mouse.click(start.x, start.y)
  const bendPoint = await boardPoint((sx + ex) / 2, sy + 6)
  await page.mouse.move(...bendPoint)
  const [, startY, , bendY] = (await page.locator('.wire-preview').getAttribute('d'))
    .split(/[ML\s]/)
    .filter(Boolean)
    .map(Number)
  assert.equal(startY, bendY, 'wire ghost is exactly horizontal')
  assert.ok(Math.abs(bendY - sy) < 1e-7)
  await page.keyboard.down('Shift')
  await page.mouse.click(...bendPoint)
  await page.keyboard.up('Shift')
  await page.mouse.click(end.x, end.y)
  await page.locator('.canvas .wire').waitFor()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('button[title^="Save"]').first().click(),
  ])
  const doc = decodeProject(await readFile(await download.path(), 'utf8'))
  const c = doc.sheets.find((t) => t.id === doc.active).circuit
  const [w] = c.wires
  assert.equal(w.via[0].y, sy, 'persisted wire matches horizontal ghost')
  assert.equal(w.a.pin, 'Y')
  assert.equal(w.b.pin, 'A')
  assert.equal(c.parts.find((p) => p.id === w.b.id).x, cx)
  assert.notEqual(ey, sy)
  assert.deepEqual(errors, [])
  console.log(
    'Offline board: snap preview/commit, two axes, Alt bypass, exact pin connection and persisted wire passed',
  )
} finally {
  await browser.close()
}
