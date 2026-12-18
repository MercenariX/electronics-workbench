import { launch } from './foundation.mjs'
import { autosaved } from './files.mjs'
import assert from 'node:assert/strict'
const { page: p, errors, browser } = await launch()
p.setDefaultTimeout(5000)
const el = (s) => p.locator(s),
  g = (id) => el('.part[data-id="' + id + '"]')
async function choose(theme) {
  await p.getByTitle('Settings', { exact: true }).click()
  await el('[data-appearance=project]').selectOption(theme)
  await p.keyboard.press('Escape')
}
async function local(theme) {
  if ((await el('.sizing').getAttribute('open')) === null) await el('.sizing summary').click()
  await el('[data-appearance=local]').selectOption(theme)
}
const routes = () =>
  el('.wire path:first-child').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('d')))
try {
  await g('U1').click()
  const path = await routes()
  await choose('iec')
  assert.match(await g('U1').textContent(), /=1/)
  assert.equal(await g('U1').getAttribute('data-symbol-style'), 'iec')
  assert.deepEqual(await routes(), path)
  await local('ansi')
  assert.equal(await g('U1').getAttribute('data-symbol-style'), 'ansi')
  assert.equal(await g('U2').getAttribute('data-symbol-style'), 'iec')
  assert.match(await g('Sum').textContent(), /1$/)
  assert.deepEqual(await routes(), path)
  await p.waitForTimeout(590)
  const saved = await autosaved(p)
  assert.equal(saved.symbols, 'iec')
  assert.equal(saved.sheets[0].circuit.parts[3].appearance, 'ansi')
  await p.reload()
  assert.equal(await g('U1').getAttribute('data-symbol-style'), 'ansi')
  await el('header nav button').first().click()
  await el('[data-action=labExamplesMenu]').click()
  await el('[data-example=analog]').click()
  await g('R1').click()
  assert.deepEqual(await el('[data-appearance=local] option').allTextContents(), ['Rectangle', 'Zigzag'])
  assert.equal(await el('[data-model-tools],[data-model]').count(), 0)
  await p.keyboard.press('F6')
  await p.keyboard.press('F6')
  const reading = await el('[data-readings] text').allTextContents(),
    step = await el('.state').innerText(),
    route = await routes()
  const first = await g('R1').locator('[data-convention] path').first().getAttribute('d')
  assert.ok(first.includes('V-12') || first.includes('-12H30'))
  assert.ok(reading.length > 0)
  await local('ansi')
  const second = await g('R1').locator('[data-convention] path').first().getAttribute('d')
  assert.notEqual(first, second)
  assert.deepEqual(await routes(), route)
  assert.deepEqual(await el('[data-readings] text').allTextContents(), reading)
  assert.equal(await el('.state').innerText(), step)
  assert.deepEqual(errors, [])
  console.log(
    'IEC/ANSI selection, analog and logic glyphs, persistence and unchanged measurements and wire attachment passed',
  )
} finally {
  await browser.close()
}
