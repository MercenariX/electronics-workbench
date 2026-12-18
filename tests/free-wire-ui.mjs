import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch, openTile } from './foundation.mjs'
import { decodeProject } from './files.mjs'
const { browser, page, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
page.setDefaultTimeout(6000)
const board = page.locator('svg.canvas')
const wires = board.locator('.wire')
const loose = board.locator('[data-loose-end]')
const joins = board.locator('[data-joined-junction]')
const point = (x, y) =>
  board
    .locator(':scope > g[transform]')
    .first()
    .evaluate(
      (g, pt) => {
        const p = new DOMPoint(...pt).matrixTransform(g.getScreenCTM())
        return [p.x, p.y]
      },
      [x, y],
    )
const draw = async (a, b, beforeRelease = async () => {}) => {
  await page.mouse.move(...(await point(...a)))
  await page.mouse.down()
  await page.mouse.move(...(await point(...b)), { steps: 7 })
  await beforeRelease()
  await page.mouse.up()
}
const count = (n) =>
  page.waitForFunction((n) => document.querySelectorAll('svg.canvas .wire').length === n, n)
const saved = async () => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const bytes = await readFile(await file.path())
  return { bytes, c: decodeProject(bytes.toString()).sheets.at(-1).circuit }
}
try {
  await page.locator('button[title^="New schematic"]').first().click()
  await page.keyboard.press('w')
  await draw([-230, -140], [-80, -80], async () => {
    const pending = board.locator('.wire-preview')
    assert.equal(await pending.getAttribute('stroke-dasharray'), null)
    assert.match(await pending.getAttribute('d'), /^M-230 -140L-80 -80$/)
    assert.equal(await wires.count(), 0)
  })
  await count(1)
  assert.equal(await loose.count(), 2)
  assert.match(await wires.first().locator('path').first().getAttribute('d'), /^M-230 -140L-80 -80$/)
  await page.keyboard.press('Control+z')
  await count(0)
  assert.equal(await loose.count(), 0)
  await page.keyboard.press('w')
  await draw([-210, -70], [210, -64])
  await count(1)
  assert.match(await wires.first().locator('path').first().getAttribute('d'), /^M-210 -70L210 -70$/)
  await draw([0, -175], [0, 140])
  await count(2)
  assert.equal(await joins.count(), 0, 'crossed only, not joined')
  await draw([120, -70], [120, -150])
  await count(4)
  assert.equal(await joins.count(), 1, 'real split has a single junction marker')
  assert.match(await joins.first().getAttribute('fill'), /white|#fff|var\(--junction/i)
  // W may be used for as many strokes as needed until Escape.
  await draw([70, 80], [150, 115], async () => {
    await page.keyboard.press('Escape')
  })
  await count(4)
  const { bytes, c } = await saved()
  assert.equal(c.wires.filter((w) => w.drawn).length, 4)
  assert.equal(c.parts.filter((p) => p.looseEnd).length, 5)
  const j = c.parts.find((p) => p.automatic)
  assert.ok(j)
  assert.equal(c.wires.filter((w) => w.a.id === j.id || w.b.id === j.id).length, 3)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'wire-edit.ewb', mimeType: 'application/json', buffer: bytes })
  await page.locator('dialog .primary').click()
  await count(4)
  assert.equal(await joins.count(), 1)
  assert.equal(await loose.count(), 5)
  assert.deepEqual(errors, [])
  console.log(
    'W: solid direct drag, diagonal preservation, light axial snap, no-dot crossing, white tee, undo/cancel, and persisted open ends',
  )
} finally {
  await browser.close()
}
