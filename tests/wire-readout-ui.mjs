import { launch, chooseCircuit } from './foundation.mjs'
import { autosaved } from './files.mjs'
import { tsImport } from 'tsx/esm/api'
import assert from 'node:assert/strict'

const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { page: p, browser, errors } = await launch()
const wire = (id) => p.locator('.canvas .wire[data-id="' + id + '"]')
const menu = p.getByRole('menu', { name: 'Wire segment', exact: true })
const current = menu.getByRole('menuitemcheckbox', { name: 'Show current', exact: true })
const voltage = menu.getByRole('menuitemcheckbox', { name: 'Show voltage', exact: true })
const state = p.locator('.state')
p.setDefaultTimeout(5500)
const saved = async () => {
  const d = await autosaved(p)
  return d.sheets.find((s) => s.id === d.active)
}
const point = async (id, x, y) => wire(id).evaluate((el, xy) => {
  const p = new DOMPoint(xy[0], xy[1]).matrixTransform(el.getScreenCTM())
  return { x: p.x, y: p.y, hit: document.elementFromPoint(p.x, p.y)?.closest('.wire')?.dataset.id }
}, [x, y])
const context = async (id, x, y, expected = id) => {
  const at = await point(id, x, y)
  assert.equal(at.hit, expected)
  await p.mouse.click(at.x, at.y, { button: 'right' })
  await menu.waitFor()
}
const flags = async (i, v) => {
  assert.equal(await current.getAttribute('aria-checked'), String(i))
  assert.equal(await voltage.getAttribute('aria-checked'), String(v))
}
const readout = (id, segment) => p.locator('[data-wire-readout="' + id + '"][data-readout-segment="' + segment + '"]')
const tick = async () => Number((await state.textContent()).match(/Tick\s+(\d+)/)?.[1] ?? 0)
try {

  await chooseCircuit(p, 'resistorBank')
  await p.waitForFunction(() => { const raw = JSON.parse(localStorage.getItem('ewb.current')); return (raw?.payload ?? raw)?.sheets.length === 2 })
  const project = await autosaved(p)
  const c = project.sheets.find((s) => s.id === project.active).circuit
  const main = c.wires[0]
  const cross = c.wires[6]
  // Move only the first wire's route to cross a different wire without creating
  // a junction or changing electrical connectivity.
  main.via = [{ x: -350, y: -200 }, { x: 0, y: -200 }, { x: 0, y: -390 }, { x: -120, y: -390 }]
  await p.evaluate((data) => localStorage.setItem('ewb.current', data), serialize(project))
  await p.reload()
  await wire(main.id).waitFor()
  const seg1 = '-350,-60>-350,-200'
  const seg2 = '-350,-200>0,-200'
  const crossSeg = '-120,-220>-120,-180'

  await p.keyboard.press('F5')
  await state.filter({ hasText: /Tick/ }).waitFor()
  const before = await tick()
  await context(main.id, -350, -125)
  await flags(false, false)
  await current.click()
  await flags(true, false)
  await voltage.click()
  await flags(true, true)
  assert.ok((await tick()) >= before)
  await readout(main.id, seg1).waitFor()
  await p.keyboard.press('Escape')
  assert.equal(await menu.count(), 0)
  await p.keyboard.press('F5')
  await state.filter({ hasText: /Paused/ }).waitFor()
  const paused = await tick()

  // Far enough to either side of the crossing, right-click picks the precise
  // segment even when another wire is nearby.
  await context(main.id, -140, -200)
  await flags(false, false)
  await p.keyboard.press('ArrowDown')
  assert.equal(await voltage.evaluate((button) => button === document.activeElement), true)
  await p.keyboard.press('Enter')
  await flags(false, true)
  assert.equal(await tick(), paused)
  await readout(main.id, seg2).waitFor()
  assert.equal(await readout(main.id, seg2).getAttribute('data-readout-current'), null)
  await p.keyboard.press('Escape')

  await context(cross.id, -120, -208)
  await flags(false, false)
  await p.keyboard.press('Escape')
  // At the exact crossing, the SVG's top wire wins deterministically, not the
  // previously selected wire or a nearby segment from another wire.
  const crossing = await point(main.id, -120, -200)
  await context(main.id, -120, -200, crossing.hit)
  assert.ok([main.id, cross.id].includes(crossing.hit))
  if (crossing.hit === main.id) await flags(false, true)
  else {
    await flags(false, false)
    await current.click()
    assert.equal(await readout(cross.id, crossSeg).count(), 1)
    await current.click()
  }
  await p.waitForFunction((segment) => localStorage.getItem('ewb.current')?.includes(segment), seg2)
  const savedWire = (await saved()).circuit.wires.find((w) => w.id === main.id)
  assert.deepEqual(savedWire.readouts, {
    [seg1]: { current: true, voltage: true },
    [seg2]: { voltage: true },
  })
  await p.reload()
  await context(main.id, -350, -125)
  await flags(true, true)
  await p.keyboard.press('Escape')
  await context(main.id, -140, -200)
  await flags(false, true)
  assert.deepEqual(errors, [])
  console.log('Exact independent wire segment readouts, routed crossing, running/paused continuity, keyboard and reload passed')
} finally {
  await browser.close()
}
