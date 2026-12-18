import assert from 'node:assert/strict'
import { launch } from './foundation.mjs'

const { page: p, browser, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
p.setDefaultTimeout(6500)
const find = (s) => p.locator(s)
const press = (k) => p.keyboard.press(k)
async function theme(index) {
  await p.getByTitle('Settings', { exact: true }).click()
  await p.getByLabel('Theme', { exact: true }).selectOption(String(index))
  await press('Escape')
  await p.waitForFunction(
    (expected) => document.documentElement.dataset.theme === expected,
    ['light', 'dark', 'black'][index],
  )
}
async function toggle(id) {
  await p.locator('header nav button').filter({ hasText: 'Options' }).click()
  await find('[data-option=' + id + ']').click()
  await press('Escape')
}
const css = (rgb) => 'rgb(' + rgb.join(', ') + ')'
const light = { high: [0, 113, 55], low: [197, 32, 57], plus: [0, 100, 94], minus: [181, 12, 82] }
const dark = { high: [66, 255, 114], low: [255, 53, 75], plus: [0, 231, 158], minus: [255, 64, 99] }
const neutral = [128, 128, 128],
  gold = [255, 223, 67]
const luminance = (rgb) =>
  rgb.reduce((y, v, i) => {
    const c = v / 255
    return y + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  }, 0)
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
const stroke = (el) => el.evaluate((node) => getComputedStyle(node).stroke)
const legend = () =>
  find('.currentLegend span').evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopColor))
async function pixels(colors) {
  const canvas = find('.board')
  const paper = await canvas.evaluate((n) =>
    getComputedStyle(n).backgroundColor.match(/\d+/g).map(Number),
  )
  const counts = await p.evaluate(
    async ({ url, colors }) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const c = document.createElement('canvas')
      c.width = image.width
      c.height = image.height
      const ctx = c.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const data = ctx.getImageData(0, 0, c.width, c.height).data
      const counts = colors.map(() => 0)
      for (let j = 0; j < colors.length; j++) {
        const [r, g, b] = colors[j]
        for (let i = 0; i < data.length; i += 4)
          if (data[i] === r && data[i + 1] === g && data[i + 2] === b) counts[j]++
      }
      return counts
    },
    { url: 'data:image/png;base64,' + (await canvas.screenshot()).toString('base64'), colors },
  )
  for (const [i, c] of colors.entries()) {
    assert.ok(counts[i] > 30, css(c) + ' pixels ' + counts[i])
    if (c !== gold && c !== neutral)
      assert.ok(contrast(luminance(c), luminance(paper)) >= 4.5, css(c) + ' on ' + css(paper))
  }
}
try {
  await press('F6')
  await find('[data-signal]').first().waitFor()
  for (const index of [0, 1, 2, 0]) {
    await theme(index)
    const { high, plus } = index ? dark : light
    const w = find('[data-signal]').first()
    const id = await w.getAttribute('data-signal')
    const wire = find('.wire[data-id="' + id + '"] [data-wire-color]')
    assert.equal(await stroke(wire), css(high))
    assert.equal(await stroke(w), css(gold))
    assert.deepEqual(await legend(), [css(high), css(neutral)])
    await pixels([high, gold])
    await toggle('showVoltage')
    assert.equal(await stroke(wire), css(plus))
    assert.equal((await legend())[0], css(plus))
    await toggle('showVoltage')
  }
  await press('Shift+F5')
  await find('input[type=file]').setInputFiles('examples/Analog-Validation.ewb')
  await find('dialog .primary').click()
  await press('1')
  await press('F6')
  const trace = (id) => find('[data-trace=' + id + '] [data-wire-color]')
  await trace('P5').waitFor({ state: 'attached' })
  for (const index of [0, 2, 1, 0]) {
    await theme(index)
    const { high, low, plus, minus } = index ? dark : light
    assert.equal(await stroke(trace('P5')), css(low))
    assert.equal(await stroke(trace('N5')), css(high))
    assert.equal(await stroke(trace('OPEN5')), css(neutral))
    assert.equal(await find('[data-flow=OPEN5]').count(), 0)
    assert.deepEqual(await legend(), [css(high), css(low), css(neutral)])
    await pixels([high, low, neutral, gold])
    await toggle('showVoltage')
    assert.equal(await stroke(trace('P5')), css(plus))
    assert.equal(await stroke(trace('N5')), css(minus))
    assert.equal(await stroke(trace('OPEN5')), css(plus))
    assert.equal(await find('[data-flow=OPEN5]').count(), 0)
    assert.deepEqual(await legend(), [css(plus), css(minus), css(neutral)])
    await pixels([plus, minus, neutral, gold])
    await toggle('showVoltage')
  }
  await press('Shift+F5')
  assert.equal(await find('[data-flow],[data-signal]').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Light, dark and black canvases passed pixel, contrast, legend, current, logic and voltage checks offline',
  )
} finally {
  await browser.close()
}
