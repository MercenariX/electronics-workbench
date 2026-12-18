import { decodeProject, autosaved } from './files.mjs'
import { launch, openTile } from './foundation.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
const lab = async (k) => {
  await p.locator('header nav button').first().click()
  await p.locator('.menu [data-action="labExamplesMenu"]').click()
  await p.locator('dialog [data-example="' + (k === 'cmos' ? 'labCMOS' : k) + '"]').click()
}

const part = (id) => p.locator('.part[data-id="' + id + '"]')
const step = () => p.locator('.toolbar button[title^=Step]').click()
const get = async () => {
  await p.waitForTimeout(540)
  return autosaved(p)
}
const center = async (l) => {
  const b = await l.boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}
const btn = async (title) => p.getByTitle(title, { exact: true }).first().click()
const field = async (label, s) => {
  const el = p.getByLabel(label, { exact: true }).first()
  await el.fill(s)
  await el.press('Enter')
}
try {
  await p.waitForSelector('.part')
  const nav = await p.locator('.nav').innerText()
  await part('U1').dblclick()
  assert.equal(await p.locator('.nav').innerText(), nav)
  const search = p.locator('.library .search input')
  await search.fill('mos')
  const w = (await p.locator('.board').boundingBox()).width
  await p.locator('.west .docktools button').last().click()
  assert.ok((await p.locator('.board').boundingBox()).width > w)
  await p.locator('.tabs>.btn').first().click()
  assert.equal(await search.inputValue(), 'mos')
  await search.fill('')
  await p.locator('.east .docktools button').last().click()
  assert.equal(await p.locator('.inspector').isVisible(), false)
  await p.locator('.tabs>.btn').nth(1).click()
  await p.locator('.west .docktools button').first().click()
  assert.ok(await p.locator('.west.float').isVisible())
  await p.locator('.west .docktools button').first().click()
  console.log('panel visibility, overlay, search preservation and double-click passed')
  await lab('cmos')
  const g = part('U1')
  await g.click()
  await p.mouse.move(...(await center(g)))
  await p.mouse.down()
  await p.mouse.move(...(await center(p.locator('.library'))), { steps: 15 })
  await p.waitForSelector('.library.deleting')
  await p.mouse.up()
  await g.waitFor({ state: 'detached' })
  assert.equal(await g.count(), 0)
  assert.equal(await p.locator('.wire').count(), 0)
  await p.keyboard.press('Control+z')
  await g.waitFor()
  await p.keyboard.press('Control+y')
  if (await g.count()) await p.keyboard.press('Control+Shift+z')
  assert.equal(await g.count(), 0)
  await p.keyboard.press('Control+z')
  await g.waitFor()
  assert.equal(await p.locator('.wire').count(), 3)
  assert.equal((await get()).defs.length, 1)
  console.log('library drop removed only the instance and wires, undo and redo passed')
  await part('A').click()
  await part('B').click()
  assert.match(await part('Y').textContent(), /0$/)
  await g.click()
  await p.locator('header nav button').first().click()
  await p
    .locator('.menu button')
    .filter({ hasText: /Export schematic/i })
    .first()
    .click()
  assert.equal(await p.locator('dialog .exportAll input').isChecked(), false)
  const [download] = await Promise.all([
    p.waitForEvent('download'),
    p.locator('dialog .primary').click(),
  ])
  const pkg = decodeProject(await fs.readFile(await download.path(), 'utf8'))
  assert.equal(pkg.defs.length, 1)
  assert.equal(pkg.circuit.parts.find((o) => o.id === 'U1').impl, pkg.defs[0].id)
  assert.ok((await get()).sheets.at(-1).circuit.parts.find((o) => o.id === 'U1').impl)
  await g.dblclick()
  await part('Q1').waitFor()
  await p.locator('.publish').click()
  await p.locator('dialog button').filter({ hasText: 'Verify schematic' }).click()
  await p.getByText('All rows match').waitFor()
  await p.keyboard.press('Escape')
  console.log('CMOS simulation, selective export, reference table verification passed')
  await lab('analog')
  await btn('DC / AC analysis')
  assert.ok((await p.locator('.dcScroll').first().innerText()).includes('V2'))
  await p.locator('.responseTabs button').nth(1).click()
  assert.equal(await p.locator('.sweepPlot polyline').count(), 2)
  await btn('Inspect traces')
  await p.waitForSelector('.measurePlot .measureRow')
  assert.equal(await p.locator('.measureRow').count(), 3)
  assert.match(await p.locator('.measurePlot').innerText(), /Log scale/)
  await p.keyboard.press('Escape')
  await p.locator('.sweepPlot').first().waitFor()
  const [sweep] = await Promise.all([
    p.waitForEvent('download'),
    p.locator('dialog button').filter({ hasText: 'CSV' }).click(),
  ])
  const csv = (await fs.readFile(await sweep.path(), 'utf8')).trim().split(/\r?\n/)
  assert.equal(csv.length, 122)
  assert.ok(Math.abs(Number(csv[61].split(',')[1]) - 0.44956) < 1e-4)
  await p.keyboard.press('Escape')
  console.log('DC readings, complex response plot and CSV export passed')
  await step()
  await part('V1').click()
  await field('Frequency', '2 kHz')
  const d = await get()
  assert.equal(d.sheets.at(-1).circuit.parts[0].params.freq, 2000)
  await btn('Oscilloscope')
  await p.waitForSelector('.scope polyline')
  await step()
  await p.getByLabel('Compare with', { exact: true }).selectOption('V2')
  assert.equal(await p.locator('.waveRow').count(), 2)
  await p
    .locator('.waveRow svg')
    .first()
    .click({ position: { x: 40, y: 15 } })
  assert.match(await p.locator('.cursorValue').innerText(), /Ⅱ/)
  await btn('Inspect traces')
  await p.waitForSelector('.measurePlot .measureRow')
  assert.equal(await p.locator('.measureRow').count(), 2)
  await p.keyboard.press('Escape')
  const [transient] = await Promise.all([
    p.waitForEvent('download'),
    p.locator('.scopeBar .secondary').click(),
  ])
  const samples = (await fs.readFile(await transient.path(), 'utf8')).trim().split(/\r?\n/)
  assert.equal(samples[0], 'time_s,CH1_V,CH2_V')
  assert.ok(samples.length >= 9)
  assert.notEqual(samples.at(-1).split(',')[1], samples.at(-1).split(',')[2])
  await p.getByLabel("Time span", { exact: true }).first().selectOption("10")
  assert.ok(await p.locator(".scopeBar [type=range]").isVisible())
  console.log("AC settings, transient inspection, CSV export and zoom passed")
  await p.locator('.tablist .btn').click()
  const board = p.locator('.canvas')
  for (const [type, x, y] of [
    ['high', 150, 180],
    ['output', 620, 180],
    ['output', 465, 410],
  ]) {
    // Start a real drag before checking the target under the floating menu.
    const tile = await openTile(p, type)
    await tile.scrollIntoViewIfNeeded()
    const [cx, cy] = await center(tile)
    const bounds = await board.boundingBox()
    await p.mouse.move(cx, cy)
    await p.mouse.down()
    await p.mouse.move(cx + 12, cy + 1, { steps: 4 })
    await p.mouse.move(bounds.x + x, bounds.y + y, { steps: 10 })
    await p.mouse.move(bounds.x + x, bounds.y + y)
    await p.mouse.up()
  }
  const pin = async (i) => center(p.locator('.part .pin').nth(i))
  const [x0, y0] = await pin(0),
    [x1, y1] = await pin(1)
  await p.mouse.move(x0, y0)
  await p.mouse.down()
  await p.mouse.move(x1 - 7, y1 + 4, { steps: 8 })
  await p.mouse.up()
  assert.equal(await p.locator('.wire').count(), 1)
  await p.mouse.move(...(await pin(2)))
  await p.mouse.down()
  await p.mouse.move((x0 + x1) / 2, y1 + 6, { steps: 10 })
  await p.mouse.up()
  assert.equal(await p.locator('.wire').count(), 3)
  assert.equal(await p.locator('.part').count(), 4)
  await p.locator('.part').nth(2).click()
  await p.keyboard.press('Delete')
  assert.equal(await p.locator('.wire').count(), 1)
  assert.equal(await p.locator('.part').count(), 2)
  console.log('continuous pin and branch drags plus automatic cleanup passed')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors)
  await p.screenshot({ path: '../failed.png' })
  throw e
} finally {
  await browser.close()
}
