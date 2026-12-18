import { decodeProject } from './files.mjs'
import { launch, openTile } from './foundation.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(3800)
const click = async (s) => p.locator(s).first().click()
const cmd = async (k) => click('button[title^="' + k + '"]')
const press = async (k) => p.keyboard.press(k)
const part = (id) => p.locator('.part[data-id="' + id + '"]')
const mouse = p.mouse
const count = async (s) => p.locator(s).count()
const delay = () => p.waitForTimeout(100)
async function at(el) {
  const b = await el.boundingBox()
  return [b.x + b.width / 2, b.y + b.height / 2]
}
async function download(trigger) {
  const [d] = await Promise.all([p.waitForEvent('download'), trigger()])
  return decodeProject(await fs.readFile(await d.path(), 'utf8'))
}
async function load(doc) {
  await p.locator('input[type=file]').setInputFiles({
    name: 'demo.' + doc.format,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  })
}
try {
  await p.waitForSelector('.part')
  assert.equal(await count('.part'), 14)
  assert.equal(await count('.wire'), 16)
  assert.equal(await p.locator('.highlight').innerText(), '1\t0\t1')
  await part('B').click()
  assert.match(await part('Sum').textContent(), /0$/)
  assert.match(await part('Cout').textContent(), /1$/)
  await press('Control+z')
  await cmd('Run simulation')
  await p.waitForFunction(() => document.querySelector('.state').innerText.includes('Tick 2'))
  await cmd('Pause')
  await cmd('Step')
  await cmd('Timing')
  await p.waitForSelector('.trace')
  await cmd('Inspect traces')
  await p.waitForSelector('.measurePlot .digitalPlot')
  assert.equal(await count('.measurePlot .digitalPlot'), await count('.trace'))
  await press('Escape')
  await cmd('Stop')
  await cmd('Timing')
  console.log('toggle, undo, clock, step, history and stop passed')
  await cmd('New schematic')
  assert.equal(await count('.part'), 0)
  const rect = await p.locator('.canvas').boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  async function place(type, dx, dy) {
    await (await openTile(p, type)).click()
    await mouse.click(x + dx, y + dy)
    await delay()
  }
  await place('input', -200, 0)
  await place('not', 0, 0)
  await place('output', 200, 0)
  assert.equal(await count('.part'), 3)
  async function join(i, j) {
    await p.locator('.pin').nth(i).click()
    await p.locator('.pin').nth(j).click()
  }
  await join(0, 1)
  await join(2, 3)
  assert.equal(await count('.wire'), 2)
  assert.match(await p.locator('.part').last().textContent(), /1$/)
  await p.locator('.part').nth(1).click()
  const label = p.getByLabel('Label', { exact: true })
  await label.fill('INV')
  await label.press('Enter')
  await click('.swatch[title="#8954db"]')
  assert.match(await p.locator('.part').nth(1).textContent(), /INV/)
  await mouse.click(x - 105, y)
  await click('.swatch[title="#e05059"]')
  assert.equal(await p.locator('.wire').first().locator('path').nth(1).getAttribute('stroke'), '#e05059')
  console.log('placement, wiring, property and color edits passed')
  await mouse.move(x - 300, y - 110)
  await mouse.down()
  await mouse.move(x + 300, y + 120, { steps: 6 })
  await mouse.up()
  assert.match(await p.locator('.itemname').innerText(), /5 elements/)
  await press('Control+g')
  await mouse.move(x, y)
  await mouse.down()
  await mouse.move(x + 30, y + 90, { steps: 10 })
  await mouse.up()
  await press('Control+d')
  assert.equal(await count('.part'), 6)
  await press('Delete')
  assert.equal(await count('.part'), 3)
  await mouse.click(x + 30, y + 90)
  assert.match(await p.locator('.itemname').innerText(), /5 elements/)
  await press('Control+Shift+g')
  const pkg = await download(() => press('Control+e'))
  assert.equal(pkg.circuit.parts[1].color, '#8954db')
  assert.equal(pkg.circuit.wires[0].color, '#e05059')
  assert.equal(pkg.circuit.parts[1].x, 30)
  await press('Control+Shift+k')
  await p.locator('dialog input').first().fill('My Inverter')
  await p.locator('dialog input[type=file]').setInputFiles({
    name: 'symbol.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg"><circle cx="20" cy="20" r="15" fill="blue"/></svg>',
    ),
  })
  await p.waitForSelector('dialog .defInfo .row svg image')
  await click('dialog .primary')
  await press('Control+t')
  const kind = await p.locator('.mine [data-kind]').getAttribute('data-kind')
  await place(kind, 0, 0)
  assert.equal(await count('.part'), 1)
  await p.locator('.part').dblclick()
  await p.waitForSelector('.publish')
  assert.equal(await count('.part'), 3)
  console.log('selection, group move, duplication, deletion, export and hierarchical editing passed')
  await click('.publish')
  await click('dialog .primary')
  await p.locator('.tab').nth(2).locator('button').first().click()
  await p.locator('.part').first().click()
  await p.getByText('Update instance').click()
  const doc = await download(() => press('Control+s'))
  assert.equal(doc.defs.length, 2)
  assert.match(doc.defs[1].image, /^data:image\/png/)
  assert.equal(doc.sheets[2].circuit.parts[0].type, doc.defs[1].id)
  await press('Control+t')
  await load(pkg)
  await p.waitForSelector('.hint')
  await mouse.click(x, y)
  assert.equal(await count('.part'), 3)
  assert.equal(await count('.wire'), 2)
  await load(doc)
  await click('dialog .primary')
  assert.equal(await count('.part'), 1)
  await p.waitForTimeout(550)
  await p.reload()
  await p.waitForSelector('.part')
  assert.equal(await count('.tab'), 4)
  await load({ version: -1, format: 'ewb' })
  await p.waitForSelector('.toast')
  assert.match(await p.locator('.toast').innerText(), /Cannot read/)
  assert.deepEqual(errors, [])
  console.log(
    'published version, upgrade, package import, save, reopen, autosave and invalid file passed',
  )
} catch (e) {
  console.log(errors)
  await p.screenshot({ path: '../failure.png' })
  throw e
} finally {
  await browser.close()
}
