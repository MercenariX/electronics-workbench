// The former companion entry is now the built-in Workbench example menu.
import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { page, browser, errors } = await launch()
try {
  await page.getByTitle('Settings', { exact: true }).click()
  await page.locator('dialog select').nth(1).selectOption('2')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  const themed = async (panel) => {
    const colors = await panel.evaluate((el) => {
      const css = getComputedStyle(el)
      const sample = document.createElement('div')
      sample.style.backgroundColor = 'var(--paper)'
      sample.style.color = 'var(--text)'
      el.append(sample)
      const expected = getComputedStyle(sample)
      const result = [
        css.backgroundColor,
        getComputedStyle(el.querySelector('button')).color,
        expected.backgroundColor,
        expected.color,
      ]
      sample.remove()
      return result
    })
    assert.equal(colors[0], 'rgb(0, 0, 0)')
    assert.equal(colors[0], colors[2])
    assert.equal(colors[1], colors[3])
  }
  await page.getByRole('button', { name: 'Options', exact: true }).click()
  await themed(page.getByRole('menu', { name: 'Options' }))
  await page.keyboard.press('Escape')
  const tabCount = await page.locator('.tab').count()
  const circuits = page.locator('[data-native-examples]')
  await circuits.press('ArrowDown')
  const menu = page.getByRole('menu', { name: 'Circuits' })
  await themed(menu)
  assert.equal(await menu.getByRole('menuitem').count(), 6)
  await page.locator('[data-gallery=basicsGroup]:focus').waitFor()
  await page.keyboard.press('End')
  await page.locator('[data-blank]:focus').waitFor()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  await page.locator('[data-gallery=flipFlops]:focus').waitFor()
  await page.keyboard.press('ArrowRight')
  await page.locator('[data-native-example=srExample]:focus').waitFor()
  await page.keyboard.press('ArrowLeft')
  await page.locator('[data-gallery=flipFlops]:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-native-examples]:focus').waitFor()
  await circuits.click()
  await page.locator('[data-gallery=seqGroup]').hover()
  await page.locator('[data-gallery=flipFlops]').hover()
  await page.locator('[data-native-example=jkExample]').click()
  assert.equal(await page.locator('.tab').count(), tabCount + 1)
  assert.equal(await menu.count(), 0)
  assert.equal(await page.locator('.circuitCompanion, iframe').count(), 0)
  await page.keyboard.press('F6')
  await page.locator('.state').filter({ hasText: 'Tick 1' }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Themed native Circuits and Options menus, keyboard navigation, native JK tab, simulation and prior tab preservation passed',
  )
} finally {
  await browser.close()
}
