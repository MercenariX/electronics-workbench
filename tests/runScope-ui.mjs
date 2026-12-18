import { launch } from './foundation.mjs'
import { part, wire, sheet, project } from '../src/core/model'
import { serialize } from '../src/core/packages'
import { labSheet } from '../src/core/labs'
import { translate } from '../src/locales/catalog'
import assert from 'node:assert/strict'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5500)
const loc = (s) => p.locator(s)
const press = (k) => p.keyboard.press(k)
const btn = (k) =>
  loc('button[title^="' + k + '"]')
    .first()
    .click()
const item = (k) => loc('.part[data-id=' + k + ']')
const outputs = async (a, b) => {
  assert.equal(await item('O1').locator('[data-terminal-value]').textContent(), a)
  assert.equal(await item('O2').locator('[data-terminal-value]').textContent(), b)
}
const open = async (doc) => {
  await loc('input[type=file]').setInputFiles({
    name: 'test.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(doc)),
  })
  await loc('dialog .primary').click()
}
try {
  const parts = [],
    wires = []
  for (const i of [1, 2]) {
    const y = i === 1 ? -120 : 120
    for (const [id, k, x] of [
      ['C', 'clock', -140],
      ['O', 'output', 140],
    ])
      parts.push({ ...part(k, { x, y }, id + i), id: id + i, period: 2 })
    wires.push({ ...wire({ id: 'C' + i, pin: 'Y' }, { id: 'O' + i, pin: 'A' }), id: 'W' + i })
  }
  await open(project('Test', sheet('Two clocks', { parts, wires })))
  await item('C1').waitFor()
  await press('F5')
  await loc('dialog .primary').waitFor()
  assert.match(await loc('dialog').innerText(), /Several circuits/)
  await press('Escape')
  const b = await loc('.canvas').boundingBox()
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2
  await p.mouse.move(x - 248, y - 207)
  await p.mouse.down()
  await p.mouse.move(x + 245, y - 30, { steps: 14 })
  await p.mouse.up()
  assert.match(await loc('.inspector').innerText(), /3 elements/)
  await outputs('0', '0')
  await btn('Run simulation')
  await p.waitForFunction(() => document.querySelector('.state').innerText.includes('Tick 2'))
  await btn('Pause')
  await outputs('1', '0')
  assert.equal(await loc('[data-idle=true]').count(), 3)
  assert.match(await loc('[data-run-target]').innerText(), /Selected circuit/)
  await item('O2').click()
  await press('F6')
  await outputs('1', '0')
  await btn('Timing')
  assert.match(await loc('.timing').innerText(), /C1/)
  assert.doesNotMatch(await loc('.timing').innerText(), /C2|O2/)
  await btn('Timing')
  await press('Shift+F5')
  await outputs('0', '0')
  await press('F6')
  await press('F6')
  await outputs('0', '1')
  assert.match(await loc('[data-run-target]').innerText(), /Connected circuit/)
  await btn('Delete')
  await p.waitForFunction(() => document.querySelector('.state').innerText === 'Ready')
  await press('Control+z')
  await item('O2').waitFor()
  await press('Escape')
  await press('F6')
  await loc('dialog .primary').click()
  await press('F6')
  await outputs('1', '1')
  assert.equal(await loc('[data-run-target]').innerText(), 'Whole sheet')
  await btn('Stop')
  await item('O1').click()
  await loc('header nav button').nth(3).click()
  await loc('[data-action=runSheet]').click()
  await loc('[data-run-target=sheet]').waitFor()
  await loc('.tablist .btn').click()
  await p.waitForFunction(() => document.querySelector('.state').innerText === 'Ready')
  assert.equal(await loc('[data-run-target]').count(), 0)
  console.log(
    'Run, pause, step, timing, reset, deletion, undo and whole-sheet choice passed for two independent clocks',
  )
  const analog = labSheet('analog', translate(0))
  analog.circuit.parts.push({ ...part('resistor', { x: 0, y: -240 }, 'R3'), id: 'R3' })
  await open(project('Analog', analog))
  await item('R1').click()
  await press('F6')
  await loc('[data-run-target=selection]').waitFor()
  assert.match(await loc('.state').innerText(), /Tick 1/)
  assert.equal(await item('R3').getAttribute('data-idle'), 'true')
  await item('R3').click()
  await press('F6')
  assert.match(await loc('.state').innerText(), /Tick 2/)
  assert.ok((await loc('[data-readings] text').count()) > 0)
  await btn('DC / AC analysis')
  assert.doesNotMatch(await loc('.dcScroll').first().innerText(), /R3/)
  assert.deepEqual(errors, [])
  console.log('Analog selection excludes unrelated resistor from solve and DC dialog')
} catch (e) {
  console.error(
    await loc('body')
      .innerText()
      .then((t) => t.slice(-700)),
    errors,
  )
  throw e
} finally {
  await browser.close()
}
