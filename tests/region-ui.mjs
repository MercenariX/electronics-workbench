import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const origin = 'http://localhost:3456/'
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
try {
  for (const [timezoneId, locale, restricted] of [
    ['Europe/Moscow', 'uk-UA', true],
    ['Asia/Vladivostok', 'en-US', true],
    ['Europe/Kyiv', 'ru-RU', false],
    ['Europe/Simferopol', 'uk-UA', false],
    ['Europe/Minsk', 'fr-FR', false],
    ['Etc/GMT-3', 'ru-RU', false],
  ]) {
    const p = await browser.newPage({ locale, timezoneId, offline: true })
    const calls = []
    p.on('request', (req) => {
      if (req.url() !== origin && req.url().startsWith('http')) calls.push(req.url())
    })
    await p.route(origin, (r) => r.fulfill({ path: 'dist/index.html', contentType: 'text/html' }))
    await p.goto(origin)
    await p
      .locator(restricted ? 'main a[href="https://db-ip.com"]' : 'header .brand')
      .waitFor({ timeout: 3000 })
    assert.equal(await p.locator('.part').count(), restricted ? 0 : 14)
    if (restricted) assert.equal(await p.evaluate(() => localStorage.length), 0)
    assert.deepEqual(calls, [])
    await p.close()
  }
  console.log(
    'Offline region checks, neighboring regions, language independence and no renderer networking passed',
  )
} finally {
  await browser.close()
}
