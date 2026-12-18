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
const pending = async (label) => {
  await label.waitFor({ state: 'visible' })
  assert.equal(await label.getAttribute('data-readout-pending'), 'true')
  assert.equal(await label.getAttribute('data-readout-current'), null)
  assert.equal(await label.getAttribute('data-readout-voltage'), null)
}
try {
  // A resolved digital level carries a modeled threshold voltage, never amperes.
  await p.waitForFunction(() => localStorage.getItem('ewb.current'))
  const starter = await autosaved(p)
  const starterCircuit = starter.sheets.find((s) => s.id === starter.active).circuit
  const drive = starterCircuit.parts.find((part) => part.id === 'A')
  drive.params = { ...drive.params, vHigh: 3.3 }
  const drivenWire = starterCircuit.wires.find((w) => w.a.id === drive.id)
  await p.evaluate((data) => localStorage.setItem('ewb.current', data), serialize(starter))
  await p.reload()
  const inputA = p.locator('.canvas .part[data-id=A]')
  await inputA.waitFor()
  const digitalReading = async (label) => {
    await label.waitFor({ state: 'visible' })
    assert.equal(await label.getAttribute('data-readout-voltage'), '3.3')
    assert.equal(await label.getAttribute('data-readout-current'), null)
    assert.match(await label.textContent(), /3\.3 V/)
    assert.match(await label.textContent(), /I: — A/)
  }
  const hit = await wire(drivenWire.id).evaluateAll((wires) => {
    for (const w of wires) {
      const path = w.querySelector('path')
      const matrix = path.getScreenCTM()
      for (const fraction of [.5, .35, .65]) {
        const q = path.getPointAtLength(path.getTotalLength() * fraction).matrixTransform(matrix)
        if (document.elementFromPoint(q.x, q.y)?.closest('.wire') === w)
          return { x: q.x, y: q.y, id: w.dataset.id, worldX: path.getPointAtLength(path.getTotalLength() * fraction).x, worldY: path.getPointAtLength(path.getTotalLength() * fraction).y }
      }
    }
  })
  assert.ok(hit, 'an unobstructed digital wire exists on the starter sheet')
  await p.mouse.click(hit.x, hit.y, { button: 'right' })
  await menu.waitFor()
  await current.click()
  await voltage.click()
  await flags(true, true)
  const digitalLabel = p.locator('[data-wire-readout="' + hit.id + '"]')
  await digitalReading(digitalLabel)
  await p.keyboard.press('Escape')
  await p.keyboard.press('F6')
  await state.filter({ hasText: /Tick/ }).waitFor()
  await digitalReading(digitalLabel)
  await p.keyboard.press('F5')
  await state.filter({ hasText: /Running/ }).waitFor()
  await inputA.click()
  await digitalLabel.locator('xpath=self::*[@data-readout-voltage="0"]').waitFor()
  assert.match(await digitalLabel.textContent(), /0 V/)
  assert.equal(await digitalLabel.getAttribute('data-readout-current'), null)
  await inputA.click()
  await digitalLabel.locator('xpath=self::*[@data-readout-voltage="3.3"]').waitFor()
  await digitalReading(digitalLabel)
  await p.keyboard.press('Shift+F5')
  await p.waitForFunction((id) => {
    const raw = JSON.parse(localStorage.getItem('ewb.current'))
    const project = raw?.payload ?? raw
    const wire = project?.sheets.find((s) => s.id === project.active).circuit.wires.find((w) => w.id === id)
    return Object.values(wire?.readouts ?? {}).some((opts) => opts.current && opts.voltage)
  }, hit.id)
  await p.reload()
  await digitalReading(digitalLabel)
  // The restored camera can use a different screen transform.
  await context(hit.id, hit.worldX, hit.worldY)
  await flags(true, true)
  await p.keyboard.press('Escape')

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

  await context(main.id, -350, -125)
  await flags(false, false)
  await current.click()
  await voltage.click()
  await flags(true, true)
  const stopped = readout(main.id, seg1)
  await pending(stopped)
  assert.equal(await tick(), 0, 'enabling wire labels must not start the simulation')
  await current.click()
  await voltage.click()
  await flags(false, false)
  assert.equal(await stopped.count(), 0)
  await p.keyboard.press('Escape')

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
  const live = readout(main.id, seg1)
  await live.waitFor({ state: 'visible' })
  await p.waitForFunction(({ id, segment }) => {
    const label = document.querySelector('[data-wire-readout="' + id + '"][data-readout-segment="' + segment + '"]')
    return label?.hasAttribute('data-readout-current') && label.hasAttribute('data-readout-voltage')
  }, { id: main.id, segment: seg1 })
  assert.equal(await live.getAttribute('data-readout-pending'), null)
  assert.ok(Math.abs(Number(await live.getAttribute('data-readout-current')) - 0.01785543) < 0.000005)
  assert.ok(Math.abs(Number(await live.getAttribute('data-readout-voltage')) - 4.99982145) < 0.0005)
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
  await pending(readout(main.id, seg1))
  await pending(readout(main.id, seg2))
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
