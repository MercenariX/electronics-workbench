import assert from 'node:assert/strict'
import { launch, chooseCircuit } from './foundation.mjs'

const { page, browser, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
const press = (k) => page.keyboard.press(k)
page.setDefaultTimeout(5000)
async function read() {
  return page.evaluate(async () => {
    // Let the ResizeObserver and React layout run before reading the SVG.
    for (let f = 0; f < 4; f++) await new Promise((resolve) => requestAnimationFrame(resolve))
    const canvas = document.querySelector('.canvas')
    const g = canvas.querySelector(':scope > g[transform]')
    const rect = canvas.getBoundingClientRect()
    const transform = g.transform.baseVal
    const { a: z } = transform.getItem(1).matrix
    const { e: x, f: y } = transform.getItem(2).matrix
    const { e: cx, f: cy } = transform.getItem(0).matrix
    if (Math.abs(cx - rect.width / 2) > 1 || Math.abs(cy - rect.height / 2) > 1)
      throw Error('Stale board center')
    return { width: rect.width, view: { x, y, z } }
  })
}
async function verify(mode) {
  await press('1')
  const start = await read()
  const canvas = page.locator('.canvas')
  const rect = await canvas.boundingBox()
  await page.mouse.move(rect.x + rect.width * 0.36, rect.y + rect.height * 0.4)
  await page.mouse.wheel(95, 72)
  const panned = await read()
  assert.notDeepEqual(panned.view, start.view)
  for (const delta of [0, 460, -920]) {
    if (delta) {
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, delta)
      if (delta < 0) {
        await read()
        await page.mouse.wheel(0, delta)
      }
      await page.keyboard.up('Control')
    }
    const before = await read()
    if (delta > 0) assert.ok(before.view.z < panned.view.z)
    if (delta < 0) assert.ok(before.view.z > panned.view.z)
    for (let i = 0; i < 3; i++) {
      await press('Tab')
      const full = await read()
      assert.ok(full.width > before.width)
      assert.deepEqual(full.view, before.view, mode + ' expanded')
      await press('Tab')
      const restored = await read()
      assert.deepEqual(restored, before, mode + ' restored, cycle ' + (i + 1))
    }
    console.log(mode, '3 Tab cycles preserve zoom and center at', before.view)
  }
}
try {
  await verify('digital')

  await chooseCircuit(page, 'dividerExample')
  await verify('analog')
  const before = await read()
  await press('Tab')
  await page.waitForTimeout(800)
  await page.reload()
  await page.locator('.canvas').waitFor()
  assert.deepEqual((await read()).view, before.view, 'Restore saved view on reload from expanded board')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
