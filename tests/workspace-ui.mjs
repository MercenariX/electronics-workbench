import { launch, openTile } from './foundation.mjs'
import { readFile } from '../src/core/packages.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5500)
const el = (s) => p.locator(s),
  press = (k) => p.keyboard.press(k),
  btn = (s) => p.getByRole('button', { name: s, exact: true })
const part = (id) => el('.part[data-id="' + id + '"]')
const menu = async (k, number = 0) => {
  await el('header nav button').nth(number).click()
  await el('[data-action=' + k + ']').click()
}
const dialog = el('dialog')
const download = async (fn) => {
  const [d] = await Promise.all([p.waitForEvent('download'), fn()])
  return readFile(await fs.readFile(await d.path(), 'utf8'))
}
const current = async () => {
  await p.evaluate(() => document.activeElement?.blur())
  return download(() => press('Control+s'))
}
const tools = async () => {
  const root = el('[data-model-tools]')
  if ((await root.getAttribute('open')) == null) await root.locator('summary').first().click()
  return root
}
const enter = async (name) => {
  await dialog.locator('input').first().fill(name)
  await dialog.locator('.primary').click()
}
const hostPart = (d, id) => d.sheets[0].circuit.parts.find((o) => o.id === id)
try {
  await part('U1').click()
  const initial = await current()
  await (await tools()).getByText('Design on this canvas').click()
  await el('.focusedRegion').waitFor()
  assert.equal(await el('.part').count(), 4)
  assert.equal(await el('.tab').count(), 1)
  assert.equal(await el('.wire').count(), 3)
  await el('.publish').click()
  assert.equal(await el('[data-port-map]').count(), 3)
  await enter('XOR pair')
  await dialog.waitFor({ state: 'detached' })
  await press('Alt+ArrowLeft')
  await part('U1').waitFor()
  const first = await current(),
    source = first.defs[0].id
  assert.equal(hostPart(first, 'U1').impl, source)
  assert.equal(hostPart(first, 'U2').impl, undefined)
  assert.deepEqual(first.sheets[0].view, initial.sheets[0].view)
  assert.deepEqual(first.sheets[0].circuit.wires, initial.sheets[0].circuit.wires)
  assert.match(await el('[data-proof]').innerText(), /All rows match.*4/)
  await part('U1').dblclick()
  await el('.focusedRegion').waitFor()
  await el('.regionList [title="Rename schematic"]').click()
  await enter('XOR detail')
  await press('Alt+ArrowLeft')
  await menu('regionFit', 2)
  const region = el('[data-region="' + first.sheets[1].id + '"] .regionTitle')
  const b = await region.boundingBox()
  await p.mouse.move(b.x + 30, b.y + b.height / 2)
  await p.mouse.down()
  await p.mouse.move(b.x + 80, b.y + 68, { steps: 8 })
  await p.mouse.up()
  const moved = await current()
  assert.notEqual(moved.sheets[1].placement.x, first.sheets[1].placement.x)
  assert.deepEqual(moved.sheets[1].circuit, first.sheets[1].circuit)
  assert.equal(moved.sheets[1].name, 'XOR detail')
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/regions.png' })
  await part('U1').dblclick()
  await el('.focusedRegion').waitFor()
  assert.equal((await current()).active, first.sheets[1].id)
  await press('Alt+ArrowLeft')
  assert.deepEqual((await current()).sheets[0].view, moved.sheets[0].view)
  console.log(
    'Created, linked, tested and navigated a moved and renamed canvas region with unchanged host wires, view and selection',
  )
  await part('U2').click()
  await (await tools()).locator('[data-link]').click()
  await enter('Another XOR')
  await dialog.waitFor({ state: 'detached' })
  const alt = await current()
  assert.notEqual(hostPart(alt, 'U2').impl, source)
  await (await tools()).locator('[data-fork]').click()
  const independent = await current()
  assert.equal(independent.defs.length, 3)
  assert.notEqual(hostPart(independent, 'U2').impl, hostPart(alt, 'U2').impl)
  await el('[data-model]').selectOption(source)
  await (await tools()).locator('[data-default]').click()
  const defaulted = await current()
  assert.equal(defaulted.defaults[0].implementation, source)
  await (await openTile(p, 'xor')).click()
  await el('.canvas').click({ position: { x: 65, y: 80 } })
  assert.equal((await current()).sheets[0].circuit.parts.at(-1).impl, source)
  await press('Control+z')
  await part('U2').dblclick()
  await el('.publish').click()
  await el('[data-migrate]').selectOption('selected')
  await dialog.locator('.primary').click()
  await press('Alt+ArrowLeft')
  const rev = await current()
  assert.equal(hostPart(rev, 'U1').impl, source)
  assert.notEqual(hostPart(rev, 'U2').impl, source)
  assert.equal(rev.defs.at(-1).version, 2)
  console.log(
    'Existing schematic link, private fork, default for placement and selected revision passed',
  )
  await part('U1').click()
  await part('U2').click({ modifiers: ['Shift'] })
  await (await tools()).locator('[data-model-bulk]').selectOption(source)
  assert.equal(hostPart(await current(), 'U2').impl, source)
  await press('Control+z')
  assert.deepEqual(hostPart(await current(), 'U2'), hostPart(rev, 'U2'))
  await press('Control+y')
  const pkg = async (all) => {
    await menu('exportSheet')
    assert.equal(await el('.exportAll input').isChecked(), false)
    if (all) await el('.exportAll input').check()
    return download(() => dialog.locator('.primary').click())
  }
  const active = await pkg(false),
    full = await pkg(true)
  assert.equal(active.defs.length, 1)
  assert.equal(full.defs.length, 4)
  assert.equal(hostPart({ sheets: [full] }, 'U2').impl, source)
  assert.deepEqual(active.circuit, full.circuit)
  console.log(
    'Bulk model selection, undo/redo and configuration-preserving active versus complete packages passed',
  )
  await menu('checkpoints')
  await el('.checkpointAdd input').fill('Stable')
  await el('.checkpointAdd button').click()
  await el('.diffGrid').waitFor()
  await press('Escape')
  await part('U1').click()
  await press('Delete')
  assert.equal(await part('U1').count(), 0)
  await menu('checkpoints')
  await btn('Restore with safety copy').click()
  await part('U1').waitFor()
  const restored = await current()
  assert.equal(restored.checkpoints.length, 2)
  assert.equal(hostPart(restored.checkpoints[1].state, 'U1'), undefined)
  await press('Control+z')
  assert.equal(await part('U1').count(), 0)
  await press('Control+y')
  await part('U1').waitFor()
  await p.waitForTimeout(550)
  await p.reload()
  await part('U1').waitFor()
  assert.equal((await current()).checkpoints.length, 2)
  console.log('Checkpoint comparison, recovery with a safety snapshot, undo/redo and restart passed')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(errors, await el('.dialog,.toast').allInnerTexts())
  await p.screenshot({ path: '../checks03/workspace-error.png' })
  throw e
} finally {
  await browser.close()
}
