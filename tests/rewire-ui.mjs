import assert from 'node:assert/strict'
import { launch, openTile } from './foundation.mjs'
import { decodeProject } from './files.mjs'
import { readFile } from 'node:fs/promises'
const { browser, page, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
page.setDefaultTimeout(6000)
const board = page.locator('svg.canvas')
const placed = board.locator('.part')
const wire = board.locator('.wire').first()
const pin = (n, name) => placed.nth(n).locator('[data-pin="' + name + '"]')
async function to(x, y) {
  return board
    .locator(':scope > g[transform]')
    .first()
    .evaluate(
      (g, point) => {
        const p = new DOMPoint(...point).matrixTransform(g.getScreenCTM())
        return [p.x, p.y]
      },
      [x, y],
    )
}
async function drag(locator, dest, cancel = false) {
  const box = await locator.boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(...dest, { steps: 8 })
  if (cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
}
const destFor = async (loc) => {
  const box = await loc.boundingBox()
  return [box.x + box.width / 2, box.y + box.height / 2]
}
const handle = board.locator('[data-wire-end=b]')
const path = () => wire.locator('path').first().getAttribute('d')
async function doc() {
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const saved = decodeProject(await readFile(await file.path(), 'utf8'))
  return saved.sheets.find((s) => s.id === saved.active).circuit
}
try {
  await page.locator('button[title^="New schematic"]').first().click()
  for (const [kind, x, y] of [
    ['input', -210, -100],
    ['output', 150, -100],
    ['output', 150, 135],
  ]) {
    await (await openTile(page, kind)).click()
    await page.mouse.click(...(await to(x, y)))
  }
  await pin(0, 'Y').click()
  await pin(1, 'A').click()
  await wire.waitFor({ state: 'attached' })
  await page.mouse.click(...(await to(-25, -100)))
  await handle.waitFor()
  const original = await doc()
  const originalPath = await path()
  await drag(handle, await to(-12, 27), true)
  assert.equal(await path(), originalPath, 'Escape leaves original wire unchanged')
  await page.mouse.click(...(await to(-25, -100)))
  await drag(handle, await to(-20, 30))
  await board.locator('[data-loose-end]').waitFor()
  const detached = await doc()
  assert.equal(detached.wires[0].id, original.wires[0].id)
  assert.deepEqual(detached.wires[0].a, original.wires[0].a)
  assert.equal(detached.parts.find((p) => p.id === detached.wires[0].b.id).looseEnd, true)
  const floatingPath = await path()
  await page.mouse.move(...(await to(150, -100)))
  await page.mouse.down()
  await page.mouse.move(...(await to(215, -15)), { steps: 6 })
  await page.mouse.up()
  assert.equal(await path(), floatingPath, 'moving disconnected output leaves wire end behind')
  await page.mouse.click(...(await to(-110, -100)))
  await handle.waitFor()
  await drag(handle, await destFor(pin(2, 'A')))
  await board.locator('[data-loose-end]').waitFor({ state: 'detached' })
  const connected = await doc()
  assert.equal(connected.wires[0].id, original.wires[0].id)
  assert.equal(connected.wires[0].b.id, original.parts[2].id)
  await page.mouse.click(...(await to(150, 135)), { button: 'right' })
  await page.locator('[data-action=disconnectWires]').click()
  await board.locator('[data-loose-end]').waitFor()
  const menuDetached = await doc()
  assert.equal(menuDetached.wires[0].id, original.wires[0].id)
  assert.notEqual(menuDetached.wires[0].b.id, original.parts[2].id)
  assert.deepEqual(errors, [])
  console.log(
    'wire ends: attach, cancel, detach, saved loose end, move former component, retarget, context detach',
  )
} finally {
  await browser.close()
}
