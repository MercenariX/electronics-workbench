import { launch } from './foundation.mjs'
import { strict as assert } from 'node:assert'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
try {
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.evaluate(() =>
    localStorage.setItem(
      'ewb.preferences',
      JSON.stringify({ lang: 1, grid: true, dark: false, snap: true, sensitivity: 1, step: 10 }),
    ),
  )
  await p.reload()
  await p.waitForSelector('.part')
  await p.locator('input[type=file]').setInputFiles('examples/Orbita-8.ewb')
  await p.locator('dialog .primary').click()
  const shot = async (name) => {
    if (process.env.SHOTS) await p.screenshot({ path: '.cache/orbita-' + name + '.png' })
  }
  await p.waitForSelector('[data-id=cpu]')
  await shot('main')
  await p.keyboard.press('F5')
  await p.waitForFunction(
    () => document.querySelector('.state').textContent.match(/\d+/)?.[0] >= 14,
    undefined,
    { timeout: 20000 },
  )
  await p.keyboard.press('F5')
  console.log(await p.locator('.state').innerText())
  await shot('live')
  for (const i of [1, 2, 3, 0]) {
    await p.locator('.tab').nth(i).locator('button').first().click()
    if (i) await shot('s' + i)
  }
  await p.locator('[data-id=cpu]').dblclick()
  await p.waitForSelector('.publish')
  await shot('core')
  await p.keyboard.press('Control+1')
  await p.locator('.tab').first().locator('button').first().click()
  await p.setViewportSize({ width: 1280, height: 768 })
  await shot('compact')
  assert.deepEqual(errors, [])
  console.log('EWB opened and executed')
} finally {
  await browser.close()
}
