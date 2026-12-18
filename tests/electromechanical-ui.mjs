import { launch } from './foundation.mjs'
import { tsImport } from 'tsx/esm/api'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const { part, project, sheet, wire } = await tsImport('../src/core/model.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5000)
const find = (s) => p.locator(s)
const press = (s) => p.keyboard.press(s)
const item = (id) => find('.part[data-id=' + id + ']')
const row = (key) => find('[data-part-measurements] [data-measure=' + key + '] strong')
const add = (type, id, x, y, params) => ({ ...part(type, { x, y }, id), id, params })
const connect = (a, ap, b, bp, via) => wire({ id: a, pin: ap }, { id: b, pin: bp }, via)
const doc = project('Electromechanical bench', {
  ...sheet('5 V winding tests', {
    parts: [
      add('voltageRail', 'V', -300, 0, { dc: 5 }),
      add('motor', 'M', 0, -100, { series: 10 }),
      add('solenoid', 'S', 0, 100, { series: 10 }),
      { ...add('junction', 'J', 200, 0), domain: 'analog' },
      add('ground', 'G', 330, 0),
    ],
    wires: [
      connect('V', 'P', 'M', 'P', [
        { x: -160, y: 0 },
        { x: -160, y: -100 },
      ]),
      connect('M', 'P', 'S', 'P', [
        { x: -160, y: -100 },
        { x: -160, y: 100 },
      ]),
      connect('M', 'N', 'J', 'J', [{ x: 200, y: -100 }]),
      connect('S', 'N', 'J', 'J', [{ x: 200, y: 100 }]),
      connect('J', 'J', 'G', 'G'),
    ],
  }),
  mode: 'analog',
  timestep: 0.001,
})
try {
  const source = serialize(doc)
  if (process.env.ELECTROMECHANICAL_DEMO) await writeFile(process.env.ELECTROMECHANICAL_DEMO, source)
  await find('input[type=file]').setInputFiles({
    name: 'electromechanical.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(source),
  })
  await find('dialog .primary').click()
  await press('1')
  await item('M').click()
  await press('F6')
  assert.match(await row('angular-speed').textContent(), /rad\/s$/)
  assert.match(await row('motor-torque').textContent(), /N·m$/)
  assert.match(await row('back-emf').textContent(), / V$|mV$/)
  const speed = await row('angular-speed').textContent()
  await press('F6')
  assert.notEqual(await row('angular-speed').textContent(), speed)
  await item('S').click()
  assert.match(await row('displacement').textContent(), /m$/)
  assert.match(await row('plunger-speed').textContent(), /m\/s$/)
  assert.match(await row('solenoid-force').textContent(), /N$/)
  assert.match(await row('back-emf').textContent(), /V$/)
  assert.match(await row('effective-l').textContent(), /H$/)
  const position = async () =>
    Number(await item('S').locator('[data-plunger]').getAttribute('data-plunger'))
  const before = await position()
  assert.ok(before > 0 && before < 1)
  await press('F6')
  assert.notEqual(await position(), before)
  assert.match(await find('.modelStatus').innerText(), /Inductance is specified at rest/)
  if (process.env.ELECTROMECHANICAL_SCREENSHOT)
    await p.screenshot({ path: process.env.ELECTROMECHANICAL_SCREENSHOT })
  assert.deepEqual(errors, [])
  console.log(
    'Analog board stepping, motor speed/torque/back EMF and solenoid stroke/speed/force passed',
  )
} finally {
  await browser.close()
}
