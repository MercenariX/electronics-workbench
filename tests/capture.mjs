import { launch } from './foundation.mjs'
const { browser, page, errors } = await launch()
for (const width of [1440, 1280, 1024]) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 })
  await page.evaluate(() => localStorage.clear())
  if (width !== 1440) await page.reload()
  await page.waitForTimeout(250)
  await page.screenshot({ path: '../screen' + width + '.png' })
}
console.log(errors)
await browser.close()
