import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const demo = process.env.ANALOG_ACCEPTANCE_DEMO || 'examples/Analog-Validation.ewb'
const { page: p, browser, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
const find = (s) => p.locator(s)
const press = (s) => p.keyboard.press(s)
const trace = (id) => find('[data-trace=' + id + ']')
try {
  await p.getByTitle('Settings', { exact: true }).click()
  await find('dialog select').nth(1).selectOption('2')
  await press('Escape')
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  await find('input[type=file]').setInputFiles(demo)
  await find('dialog .primary').click()
  await press('1')
  await press('F5')
  await find('[data-animation=running]').waitFor()
  const dc = await Promise.all(
    ['P5', 'N5', 'OPEN5'].map(async (id) => {
      const w = trace(id)
      const value = async (attr) => {
        const raw = await w.getAttribute(attr)
        assert.ok(raw?.trim() && Number.isFinite(Number(raw)), id + ' missing ' + attr)
        return Number(raw)
      }
      return {
        id,
        v: await value('data-volts'),
        amps: await value('data-wire-current'),
        color: await w.locator('path').first().getAttribute('stroke'),
        dots: await w.locator('[data-flow]').count(),
      }
    }),
  )
  const [red, green, gray] = dc
  assert.ok(
    Math.abs(red.v - 5) < 0.001 &&
      Math.abs(red.amps + 0.005) < 1e-6 &&
      red.color === '#ff354b' &&
      red.dots === 1,
  )
  assert.ok(
    Math.abs(green.v + 5) < 0.001 &&
      Math.abs(green.amps - 0.0025) < 1e-6 &&
      green.color === '#42ff72' &&
      green.dots === 1,
  )
  assert.ok(
    Math.abs(gray.v - 5) < 0.001 &&
      Math.abs(gray.amps) < 1e-9 &&
      gray.color === '#808080' &&
      gray.dots === 0,
  )
  console.log(JSON.stringify(dc))
  if (process.env.ANALOG_ACCEPTANCE_DC_SHOT)
    await p.screenshot({ path: process.env.ANALOG_ACCEPTANCE_DC_SHOT })
  await press('Shift+F5')
  await find('.tablist').getByRole('button', { name: '2. RC: заряд за одну сталу часу' }).click()
  await press('1')
  await p.locator('.part[data-id=CRC]').click()
  for (let i = 0; i < 25; i++) await press('F6')
  const annotation = find('[data-wire-readout=NodeRC]')
  const v = Number(await annotation.getAttribute('data-readout-voltage'))
  const physical = 5 * (1 - Math.exp(-1))
  const discrete = 5 * (1 - 1.005 ** -200)
  console.log({
    volts: v,
    analytic: physical,
    backwardEuler: discrete,
    state: await find('.state').innerText(),
  })
  assert.match(await find('.state').innerText(), /Tick 25\b/)
  assert.ok(Math.abs(v - physical) < 0.006 && Math.abs(v - discrete) < 0.0005)
  assert.match(
    await find('[data-part-measurements=CRC] [data-measure=voltage] strong').textContent(),
    /^3\.1\d+ V$/,
  )
  if (process.env.ANALOG_ACCEPTANCE_RC_SHOT)
    await p.screenshot({ path: process.env.ANALOG_ACCEPTANCE_RC_SHOT })
  assert.deepEqual(errors, [])
  console.log('Analog: loaded/energized-open signed display and RC at one time constant passed')
} finally {
  await browser.close()
}
