import { launch } from '../tests/foundation.mjs'
import { tsImport } from 'tsx/esm/api'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { readFile, serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const doc = readFile(readFileSync('.cache/chain.ewb', 'utf8'))
const { parts } = doc.sheets[0].circuit
for (const p of parts) {
  const rail = p.id.startsWith('V'),
    n = Number(p.id.slice(1)) * (rail ? 25 : 1)
  const x = n % 100,
    y = Math.floor(n / 100)
  p.x = (y % 2 ? 99 - x : x) * 200
  p.y = y * 180 + (rail ? 78 : 0)
}
const { page, browser, errors } = await launch(process.argv[2])
page.setDefaultTimeout(60000)
try {
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Runtime.getHeapUsage')).usedSize
  }
  const load = page.locator('input[type=file]')
  await load.setInputFiles({
    name: 'dense.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(doc)),
  })
  await page.locator('dialog .primary').click()
  await page.locator('.canvas [data-id=U0]').waitFor()
  const before = await heap()
  const start = performance.now()
  await page.keyboard.press('1')
  await page.waitForFunction(
    () =>
      document.querySelector('.canvas [data-id=U9999]') ||
      Number(
        document.querySelector('.canvas [data-visible-parts]')?.getAttribute('data-visible-parts'),
      ) === 10400,
  )
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
  )
  const fitMs = +(performance.now() - start).toFixed(2)
  const growthMiB = +(((await heap()) - before) / 1048576).toFixed(2)
  const svgElements = await page.locator('.canvas *').count()
  const target = parts.find((p) => p.id === 'U4751')
  const pos = await page.evaluate(({ x, y }) => {
    const matrix = document.querySelector('.canvas g[transform]').getScreenCTM()
    const p = new DOMPoint(x, y).matrixTransform(matrix)
    return { x: p.x, y: p.y }
  }, target)
  if (process.env.SHOTS) await page.screenshot({ path: '../checks03/dense.png' })
  const at = performance.now()
  await page.mouse.click(pos.x, pos.y)
  await page.waitForFunction(
    () => document.querySelector('.inspector input[aria-label=Reference]')?.value === 'U4751',
  )
  const pickMs = +(performance.now() - at).toFixed(2)
  console.log(
    JSON.stringify({ grid: '100x100', fitMs, growthMiB, svgElements, pickMs, selected: target.id }),
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
