import assert from 'node:assert/strict'
import { launch, chooseCircuit } from './foundation.mjs'

const { page: p, browser, errors } = await launch()
const find = (s) => p.locator(s)
const mode = () => find('.labbar select').first()
const counts = async () => Promise.all(['.tab', '.canvas .part', '.canvas .wire'].map((s) => find(s).count()))
const warning = find('.labwarn[role=status]')
try {
  const original = await counts()
  await mode().selectOption('analog')
  await warning.waitFor()
  assert.equal(await warning.locator('button').count(), 0)
  assert.deepEqual(await counts(), original)
  assert.match(await warning.textContent(), /Use Digital logic/)
  await p.keyboard.press('F5')
  assert.deepEqual(await counts(), original)

  const expected = [
    ['en', /Use Digital logic/],
    ['uk', /Цифрова логіка/],
    ['ja', /デジタルロジック/],
    ['fr', /logique numérique/],
  ]
  for (const [i, [lang, match]] of expected.entries()) {
    await find('header .btn').last().click()
    await find('dialog select').first().selectOption(String(i))
    await p.waitForFunction((locale) => document.documentElement.lang === locale, lang)
    await p.keyboard.press('Escape')
    assert.match(await warning.textContent(), match)
    assert.equal(await warning.locator('button').count(), 0)
    assert.deepEqual(await counts(), original)
  }
  await find('header .btn').last().click()
  await find('dialog select').first().selectOption('0')
  await p.keyboard.press('Escape')
  await mode().selectOption('digital')
  assert.deepEqual(await counts(), original)
  await p.keyboard.press('F6')
  await find('.state').filter({ hasText: 'Tick 1' }).waitFor()

  const example = async (id) => {

    await chooseCircuit(p, id)
    assert.equal(await mode().inputValue(), 'analog')
    await p.keyboard.press('F6')
    await find('[data-readings]').waitFor()
    assert.equal(await warning.count(), 0)
  }
  await example('rcExample')
  await example('resistorBank')
  assert.equal(await find('[data-supply-current=V1]').textContent(), '17.9 mA')
  const loaded = await counts()
  await find('.part[data-id=GND]').click()
  await p.keyboard.press('Delete')
  await warning.waitFor()
  assert.match(await warning.textContent(), /Add a connected ground/)
  assert.equal(await warning.locator('button').count(), 0)
  assert.equal((await counts())[0], loaded[0])
  assert.deepEqual(errors, [])
  console.log('Analog stays on the active sheet, gives localized logic-only and ground guidance, and runs native RC and resistor networks')
} finally {
  await browser.close()
}
