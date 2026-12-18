import assert from 'node:assert/strict'
import { launch } from './foundation.mjs'

const { page, browser, errors } = await launch()
const board = page.locator('.board')
const shape = page.locator('.canvas > g').first()
const camera = () => shape.evaluate((el) => {
  const { a, e, f } = el.getCTM()
  return { z: a, x: e, y: f }
})
const near = (a, b) => assert.ok(Math.abs(a - b) < .05, a + ' ≈ ' + b)
const samePoint = (a, b) => { near(a.x, b.x); near(a.y, b.y) }
const anchor = { x: 337, y: 223 }
const send = (deltaX, deltaY, ctrlKey = false) => board.evaluate((el, { deltaX, deltaY, ctrlKey, anchor }) => {
  const b = el.getBoundingClientRect()
  const event = new WheelEvent('wheel', {
    deltaX, deltaY, ctrlKey, deltaMode: WheelEvent.DOM_DELTA_PIXEL, bubbles: true, cancelable: true,
    clientX: b.left + anchor.x, clientY: b.top + anchor.y,
  })
  el.dispatchEvent(event)
  return event.defaultPrevented
}, { deltaX, deltaY, ctrlKey, anchor })
const painted = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
const world = (camera) => ({ x: (anchor.x - camera.x) / camera.z, y: (anchor.y - camera.y) / camera.z })
try {
  const initial = await camera()
  assert.equal(await send(0, 17), true)
  await painted()
  const down = await camera()
  near(down.x, initial.x)
  near(down.y, initial.y - 17)
  near(down.z, initial.z)
  assert.equal(await send(0, -17), true)
  await painted()
  samePoint(await camera(), initial)

  assert.equal(await send(24, 0), true)
  await painted()
  const right = await camera()
  near(right.x, initial.x - 24)
  near(right.y, initial.y)
  near(right.z, initial.z)
  assert.equal(await send(-24, 0), true)
  await painted()
  samePoint(await camera(), initial)

  const pageBefore = await page.evaluate(() => [scrollX, scrollY, visualViewport.scale])
  assert.equal(await send(0, -100, true), true)
  await painted()
  const pinched = await camera()
  assert.ok(pinched.z > initial.z)
  samePoint(world(pinched), world(initial))
  assert.equal(await send(0, 100, true), true)
  await painted()
  const back = await camera()
  near(back.z, initial.z)
  samePoint(back, initial)
  assert.deepEqual(await page.evaluate(() => [scrollX, scrollY, visualViewport.scale]), pageBefore)

  const box = await board.boundingBox()
  await page.mouse.move(box.x + anchor.x, box.y + anchor.y)
  // A vertical precision gesture can look exactly like a mouse detent on Windows.
  await page.mouse.wheel(0, -100)
  await painted()
  near((await camera()).z, initial.z)
  assert.notEqual((await camera()).y, initial.y)
  await page.mouse.wheel(0, 100)
  await painted()
  samePoint(await camera(), initial)
  await page.getByRole('button', { name: 'Options', exact: true }).click()
  const pan = page.getByRole('menuitemcheckbox', { name: 'Pan with wheel', exact: true })
  assert.equal(await pan.getAttribute('aria-checked'), 'true')
  await pan.click()
  assert.equal(await pan.getAttribute('aria-checked'), 'false')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(175)
  await page.mouse.move(box.x + anchor.x, box.y + anchor.y)
  await page.mouse.wheel(0, -100)
  await painted()
  const mouseZoom = await camera()
  assert.ok(mouseZoom.z > initial.z)
  samePoint(world(mouseZoom), world(initial))
  await page.mouse.wheel(0, 100)
  await painted()
  near((await camera()).z, initial.z)

  const outside = await page.locator('.library').evaluate((outside) => {
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true })
    outside.dispatchEvent(e)
    const key = new KeyboardEvent('keydown', { key: '+', ctrlKey: true, bubbles: true, cancelable: true })
    outside.dispatchEvent(key)
    return [e.defaultPrevented, key.defaultPrevented]
  })
  assert.deepEqual(outside, [false, false])
  await page.getByRole('button', { name: 'Options', exact: true }).click()
  await pan.click()
  assert.equal(await pan.getAttribute('aria-checked'), 'true')
  await page.keyboard.press('Escape')
  const preOverride = await camera()
  assert.equal(await send(0, 100), true)
  await painted()
  const override = await camera()
  near(override.z, preOverride.z)
  near(override.y, preOverride.y - 100)
  assert.equal(await send(0, -100, true), true)
  await painted()
  assert.ok((await camera()).z > override.z)
  assert.deepEqual(errors, [])
  console.log('Board-only pan up/down/left/right, anchored pinch in/out, mouse wheel zoom and explicit wheel pan passed')
} finally {
  await browser.close()
}
