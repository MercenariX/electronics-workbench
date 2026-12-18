import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { browser, page, errors } = await launch()
try {
  for (const width of [1440, 1024, 900]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 680 })
    for (let i = 0; i < 4; i++) {
      await page.locator('header .btn').last().click()
      await page.locator('dialog select').first().selectOption(String(i))
      await page
        .locator('dialog select')
        .nth(1)
        .selectOption(String(i % 2))
      await page.locator('dialog .primary').click()
      await page.waitForTimeout(140)
      const bad = await page.evaluate(() =>
        [...document.querySelectorAll('header,.toolbar,footer,.inspector .details,.library,.tabs')]
          .filter((e) => e.scrollWidth > e.clientWidth + 3)
          .map((e) => [e.className || e.tagName, e.scrollWidth - e.clientWidth]),
      )
      console.log(width, i, bad)
      assert.deepEqual(bad, [])
      if ((width === 1024 && i === 1) || (width === 900 && i === 2) || (width === 1440 && i === 3))
        await page.screenshot({ path: '.cache/locale' + i + '.png' })
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
