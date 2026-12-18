import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
export async function launch(
  htmlPath = 'dist/index.html',
  fromDisk = false,
  { freshTour = false } = {},
) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http') && r.url() !== 'http://localhost:3456/') errors.push(r.url())
  })
  await page.route('http://localhost:3456/', (r) =>
    r.fulfill({ path: htmlPath, contentType: 'text/html' }),
  )
  await page.goto(fromDisk ? pathToFileURL(htmlPath).href : 'http://localhost:3456/')
  if (!freshTour) {
    // Most workflows start after onboarding. Dismiss it using the app's own
    // action; tests that exercise first launch opt out explicitly.
    const skipTour = page.locator('.tourCard button').first()
    if (await skipTour.isVisible()) await skipTour.click()
  }
  return { browser, page, errors }
}
if (import.meta.url === new URL('file://' + process.argv[1]).href) {
  const { browser, page, errors } = await launch()
  await page.getByTitle('Settings', { exact: true }).click()
  for (const [i, lang] of ['en', 'uk', 'ja', 'fr'].entries()) {
    await page.locator('dialog select').first().selectOption(String(i))
    await page.waitForFunction((v) => document.documentElement.lang === v, lang)
    assert.equal(
      await page.locator('dialog select').nth(1).locator('option').nth(2).innerText(),
      ['Black', 'Чорна', 'ブラック', 'Noir'][i],
    )
  }
  await page.locator('dialog select').nth(1).selectOption('1')
  await page.reload()
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === 'dark' && document.documentElement.lang === 'fr',
  )
  assert.equal(await page.locator('header .brand').innerText(), '')
  assert.equal(await page.getByRole('img', { name: 'Electronic Workbench' }).locator('svg').count(), 1)
  await page.locator('header .btn').last().click()
  await page.locator('dialog select').nth(1).selectOption('2')
  await page.reload()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  assert.equal(
    await page.locator('.board').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(0, 0, 0)',
  )
  if (process.env.SHOTS) await page.screenshot({ path: '../checks03/black.png' })
  console.log('Logo alone and persistent pure black canvas passed')
  await page.mouse.move(510, 410)
  const before = await page.locator('.nav').innerText()
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -280)
  await page.keyboard.up('Control')
  await page.waitForFunction((v) => document.querySelector('.nav').innerText !== v, before)
  assert.deepEqual(errors, [])
  await browser.close()
  console.log('offline locale/theme persistence and navigation passed')
}

export async function openTile(page, kind) {
  const item = page.locator('[data-kind="' + kind + '"]')
  if (!(await item.isVisible())) {
    const branch = await item.getAttribute('data-category')
    await page.locator('.library [data-branch="' + branch + '"]').click()
    await item.waitFor()
  }
  return item
}

// Follow the menu's own category and subcategory buttons as a user would.
export async function chooseCircuit(page, id) {
  await page.locator('[data-native-examples]').click()
  for (let level = 0; level < 4; level++) {
    const branch = page.locator('[data-contains~="' + id + '"][aria-expanded="false"]').last()
    if (!(await branch.count())) break
    await branch.click()
  }
  await page.locator('[data-native-example="' + id + '"]').click()
}
