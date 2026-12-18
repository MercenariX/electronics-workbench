import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { decodeProject } from './files.mjs'
import { launch, openTile } from './foundation.mjs'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5000)
const tile = (k) => p.locator('[data-kind="' + k + '"]')
const ref = p.locator('.inspector input[aria-label=Reference]')
const step = async (label, value) => {
  const f = p.getByLabel(label, { exact: true }).first()
  await f.fill(value)
  await f.press('Enter')
}
try {
  const all = await p.locator('.library [data-kind]').evaluateAll((xs) => xs.map((x) => x.dataset.kind))
  assert.equal(all[0], 'resistor')
  for (const [name, items] of Object.entries({
    drawInputs: ['input', 'output', 'logicDrive', 'logicSense', 'high', 'low', 'dcv'],
    drawOutputs: ['voltmeter', 'scope', 'ammeter', 'wattmeter', 'analyzer'],
    drawLogic: ['and', 'xor', 'tri', 'buf', 'schmitt'],
    drawNotes: ['text', 'region'],
    drawIndicators: ['speaker', 'motor', 'led', 'solenoid'],
  }))
    for (const item of items) assert.equal(await tile(item).getAttribute('data-category'), name, item)
  assert.equal(await tile('high').locator('span').textContent(), 'Logic 1 (HIGH)')
  assert.equal(await tile('low').locator('span').textContent(), 'Logic 0 (LOW)')
  assert.equal(await tile('ground').getAttribute('data-category'), 'drawInputs')
  for (const k of ['amSource', 'fmSource', 'noiseSource'])
    assert.equal(await tile(k).getAttribute('data-category'), 'drawInputs')
  assert.equal(await tile('wattmeter').getAttribute('data-category'), 'drawOutputs')
  assert.equal(all.filter((k) => k === 'wattmeter').length, 1)
  for (const [kind, value, x] of [
    ['input', '1', '34'],
    ['output', '0', '6'],
  ]) {
    const preview = tile(kind).locator('[data-terminal-thumbnail=' + kind + ']')
    assert.equal(await preview.locator('text').textContent(), value)
    assert.equal(await preview.locator('circle').getAttribute('cx'), x)
    assert.equal(await preview.locator('rect').count(), 0)
  }
  assert.equal(all.length, new Set(all).size)
  for (const k of ['spdt', 'dpdt', 'mbb', 'crossSwitch'])
    assert.equal(await tile(k).getAttribute('data-category'), 'drawPassive')
  for (const k of ['draw-sipo4', 'draw-piso4', 'draw-load-count4', 'draw-74157', 'draw-74158'])
    assert.equal(await tile(k).getAttribute('data-category'), 'drawDigital')
  const cpu = p.locator('[data-id=U1].part')
  await cpu.locator('[data-corner]').first().waitFor()
  const corner = await cpu.locator('[data-corner="1,1"]').boundingBox()
  const before = await cpu.boundingBox()
  const a = corner.x + corner.width / 2,
    b = corner.y + corner.height / 2
  await p.mouse.move(a, b)
  await p.mouse.down()
  await p.mouse.move(a + 32, b + 22, { steps: 8 })
  await p.mouse.up()
  assert.ok((await cpu.boundingBox()).width > before.width * 1.2)
  await p.locator('.sizing summary').click()
  await p.getByText('Reset symbol size', { exact: true }).click()
  await p.getByLabel('Lock aspect ratio').uncheck()
  await step('Scale X', '160%')
  await step('Scale Y', '75%')
  assert.equal(await p.getByLabel('Symbol width', { exact: true }).inputValue(), '192')
  assert.equal(await p.getByLabel('Symbol height', { exact: true }).inputValue(), '66')
  assert.equal(await p.locator('.wire').count(), 16)
  await p.locator('.part[data-id=B]').click()
  assert.match(await p.locator('.part[data-id=Sum]').textContent(), /0$/)
  console.log('Corner gesture, exact sizes, independent lock, live digital response passed')
  await p.locator('.libraryFilter').selectOption('1')
  assert.equal(await tile('ground').count(), 0)
  await p.locator('.library input').fill('coupled')
  assert.equal(await tile('transformer').count(), 1)
  await p.locator('.library input').fill('')
  await p.locator('.libraryFilter').selectOption('0')
  await p.locator('.tablist .btn').click()
  let n = 0
  for (const k of all) {
    await (await openTile(p, k)).click()
    await p.locator('.canvas').click({ position: { x: 340, y: 240 }, force: true })
    await p.waitForSelector('.part:not(.ghost)')
    assert.equal(await p.locator('.part').count(), 1, k)
    if (['voltageRail', 'acRail', 'squareRail'].includes(k))
      assert.deepEqual(
        await p.locator('.part [data-pin]').evaluateAll((pins) => pins.map((pin) => pin.dataset.pin)),
        ['P'],
        k,
      )

    const note = k === 'text' || k === 'region'
    const label = note ? 'Label' : 'Reference'
    const field = note ? p.locator('.inspector input[aria-label=Label]') : ref
    const value = 'T' + ++n
    const editor = k === 'text' ? p.locator('dialog[open] form input') : field
    await editor.fill(value)
    await editor.press('Enter')
    await p
      .waitForFunction(
        ({ label, value }) =>
          document.querySelector('.inspector input[aria-label=' + label + ']')?.value === value,
        { label, value },
      )
      .catch((err) => {
        throw new Error('Could not edit ' + k + ': ' + err.message)
      })
    assert.equal(await field.inputValue(), value, k)
    assert.equal(await p.locator('.inspector .itemname h3').count(), 1, k)
    await p.locator('.toolbar [title^=Delete]').first().click()
    assert.equal(await p.locator('.part').count(), 0, k)
  }
  for (const [k, x] of [
    ['draw-jk', 220],
    ['draw-jk', 440],
    ['draw-half-adder', 620],
  ]) {
    await (await openTile(p, k)).click()
    await p.locator('.canvas').click({ position: { x, y: 260 }, force: true })
  }
  assert.equal(await p.locator('.canvas .part').count(), 3)
  const [download] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')])
  const file = await readFile(await download.path())
  const doc = decodeProject(file.toString('utf8'))
  assert.equal(doc.defs.filter((d) => d.id === 'draw-jk').length, 1)
  assert.equal(doc.defs.filter((d) => d.id === 'draw-half-adder').length, 1)
  const liveSheet = doc.sheets.find((s) => s.id === doc.active)
  assert.equal(liveSheet.circuit.parts.filter((part) => part.type === 'draw-jk').length, 2)
  await p.keyboard.press('Alt+i')
  assert.ok((await p.locator('.canvas .part').count()) > 3, 'opens the native internals, not an example')
  assert.deepEqual(errors, [])
  console.log(n, 'unique palette items placed, reference-edited, displayed and removed')
} finally {
  await browser.close()
}
