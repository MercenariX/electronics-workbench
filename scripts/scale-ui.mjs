import { launch } from '../tests/foundation.mjs'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
const { browser, page, errors } = await launch(process.argv[2])
const median = (a) => +a.sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(2)
try {
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Runtime.getHeapUsage')).usedSize
  }
  const before = await heap()
  await page.locator('input[type=file]').setInputFiles('.cache/chain.ewb')
  await page.locator('dialog .primary').waitFor()
  const start = performance.now()
  await page.locator('dialog .primary').evaluate((el) => el.click())
  await page.locator('[data-id=U0]').waitFor()
  const loadMs = +(performance.now() - start).toFixed(2)
  const displayed = await page.locator('.canvas [data-id]').count()
  assert.ok(displayed < 100)
  const retainedMiB = +(((await heap()) - before) / 1048576).toFixed(2)
  const sample = async (fn, n = 11) => {
    let times = []
    for (let i = 0; i <= n; i++) {
      const a = performance.now()
      await fn(i)
      if (i) times.push(performance.now() - a)
    }
    return median(times)
  }
  const board = await page.locator('.board').boundingBox()
  const cx = board.x + board.width / 2,
    cy = board.y + board.height / 2
  // A rendered selection must match the clicked instance, not just receive an event.
  const selection = await sample(async (i) => {
    await page.mouse.click(cx + (i % 2) * 220, cy)
    await page.waitForFunction(
      (ref) => document.querySelector('.inspector input[aria-label=Reference]')?.value === ref,
      'U' + (i % 2),
    )
  })
  const wheels = await page.evaluate(async () => {
    const canvas = document.querySelector('.canvas'),
      b = canvas.getBoundingClientRect(),
      values = []
    for (let i = 0; i < 22; i++) {
      const g = canvas.querySelector('g[transform]'),
        prev = g.getAttribute('transform')
      const start = performance.now()
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          clientX: b.x + b.width / 2,
          clientY: b.y + b.height / 2,
          deltaY: i % 2 ? 120 : -120,
        }),
      )
      while (prev === g.getAttribute('transform')) {
        if (performance.now() - start > 10000) throw Error('zoom failed')
        await new Promise(requestAnimationFrame)
      }
      if (i > 0) values.push(performance.now() - start)
    }
    return values
  })
  const navStart = performance.now()
  await page.keyboard.press('1')
  await page.waitForFunction(
    () => document.querySelector('[data-id=U5000]') || document.querySelector('[data-visible-parts]'),
  )
  const fitMs = +(performance.now() - navStart).toFixed(2)
  const overview = await page.evaluate(() => {
    const batched = document.querySelector('[data-visible-parts]')
    return batched
      ? Number(batched.getAttribute('data-visible-parts')) +
          Number(batched.getAttribute('data-visible-wires'))
      : document.querySelectorAll('.canvas [data-id]').length
  })
  assert.ok(overview > 400)
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      chromium: browser.version(),
      viewport: page.viewportSize(),
      loadMs,
      retainedMiB,
      displayed,
      selection,
      zoom: median(wheels),
      fitMs,
      overview,
    }),
  )
} finally {
  await browser.close()
}
