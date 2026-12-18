import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
const lab = async (k) => {
  await p.locator('header nav button').first().click()
  await p.locator('.menu [data-action="labExamplesMenu"]').click()
  await p.locator('dialog [data-example="' + (k === 'cmos' ? 'labCMOS' : k) + '"]').click()
}
const failures = []
try {
  for (let i = 0; i < 4; i++) {
    await p.locator('header .btn').last().click()
    await p.locator('dialog select').first().selectOption(String(i))
    await p.locator('dialog .primary').click()
    await p.setViewportSize({ width: 900, height: 610 })
    for (const mode of ['analog','cmos']) {
      await lab(mode)
      if (mode === 'analog') await p.locator('.part[data-id=V1]').click()
      await p.waitForTimeout(130)
      const bad = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.labbar, .scopeBar, .labwarn, .inspector .details,.library, .scope,.toolbar,header,footer,.tabs',
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 3)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
      )
      console.log(i, mode, bad, errors)
      if (bad.length) failures.push([i, mode, bad])
      if (process.env.SHOTS && (i === 1 || i === 3))
        await p.screenshot({ path: '../small' + mode + i + '.png' })
    }
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
