import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { tsImport } from 'tsx/esm/api'
import { launch, openTile } from './foundation.mjs'
import { decodeProject } from './files.mjs'

const { browser, page, errors } = await launch('dist/index.html', true)
const { geometry, library, part, project, sheet, wire } = await tsImport(
  '../src/core/model.ts',
  import.meta.url,
)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
page.setDefaultTimeout(6000)
const canvas = page.locator('.canvas')
const parts = canvas.locator('.part')
const ghost = canvas.locator('.previewPart')
const view = canvas.locator(':scope > g[transform]').first()
const origin = (point) =>
  view.evaluate((g, pt) => {
    const pixel = new DOMPoint(...pt).matrixTransform(g.getScreenCTM())
    return [pixel.x, pixel.y]
  }, point)
const local = (el, state) =>
  el.evaluate((node, state) => {
    const world = node.closest('.canvas').querySelector('g[transform]').getScreenCTM().inverse()
    const position = state === 'end' ? node.getPointAtLength(node.getTotalLength()) : new DOMPoint()
    const actual = new DOMPoint(position.x, position.y)
      .matrixTransform(node.getScreenCTM())
      .matrixTransform(world)
    return [Math.round(actual.x * 1000) / 1000, Math.round(actual.y * 1000) / 1000]
  }, state)
const pin = (el, id) => el.locator('[data-pin="' + id + '"]')
const count = (n) =>
  page.waitForFunction((n) => document.querySelectorAll('.canvas .part').length === n, n)
async function begin(type, start, end) {
  await (await openTile(page, type)).click()
  await page.mouse.move(...(await origin(start)))
  await page.mouse.down()
  await page.mouse.move(...(await origin(end)), { steps: 6 })
  await ghost.waitFor()
}
async function joinPins(a, b) {
  await a.click()
  await b.click()
}
try {
  await page.locator('button[title^="New schematic"]').first().click()
  await count(0)
  const cases = [
    { start: [-290, -170], end: [-160, -170], aim: [-160, -164] },
    { start: [90, -160], end: [90, -50], aim: [96, -50] },
    { start: [300, 35], end: [150, 35], aim: [150, 31] },
    { start: [-280, 160], end: [-280, 50], aim: [-284, 50] },
  ]
  // Fast grid is 10; explicit Alt disables only grid/alignment, not cardinal orientation.
  for (const [i, { start, end, aim }] of cases.entries()) {
    await page.keyboard.down('Alt')
    await begin('ground', start, aim)
    assert.deepEqual(await local(pin(ghost, 'G')), start)
    assert.deepEqual(await local(ghost.locator('[data-ground-stem]'), 'end'), end)
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await count(i + 1)
    const placed = parts.last()
    assert.deepEqual(await local(pin(placed, 'G')), start)
    assert.deepEqual(await local(placed.locator('[data-ground-stem]'), 'end'), end)
    assert.match(
      await placed.locator('[data-ground-stem]').getAttribute('d'),
      /^M-\d+(?:\.\d+)? 0H\d+(?:\.\d+)?$/,
    )
    const bars = await placed.locator('[data-ground-bars]').getAttribute('d')
    assert.equal((bars.match(/V/g) ?? []).length, 3)
  }
  await begin('resistor', [40, 160], [200, 160])
  assert.deepEqual(await local(pin(ghost, 'P')), [40, 160])
  assert.deepEqual(await local(pin(ghost, 'N')), [200, 160])
  await page.mouse.up()
  await count(5)
  await joinPins(pin(parts.nth(4), 'N'), pin(parts.nth(2), 'G'))
  await canvas.locator('.wire').waitFor()

  // A source's only jack is on the far side of its icon before orientation.
  await begin('input', [-150, 10], [-150, 140])
  assert.deepEqual(await local(pin(ghost, 'Y')), [-150, 10])
  await page.mouse.up()
  await count(6)
  assert.deepEqual(await local(pin(parts.nth(5), 'Y')), [-150, 10])

  // Multipin bodies anchor their first input and keep all actual jacks.
  await begin('and', [-70, -150], [-70, -30])
  assert.deepEqual(await local(pin(ghost, 'A')), [-70, -150])
  assert.equal(await ghost.locator('[data-pin]').count(), 3)
  await page.mouse.up()
  await count(7)
  assert.deepEqual(await local(pin(parts.nth(6), 'A')), [-70, -150])
  assert.equal((await local(pin(parts.nth(6), 'Y')))[1], -30)

  await (await openTile(page, 'ground')).click()
  await page.mouse.click(...(await origin([-20, 170])))
  await count(8)
  assert.deepEqual(await local(pin(parts.last(), 'G')), [-20, 170])
  assert.deepEqual(await local(parts.last().locator('[data-ground-stem]'), 'end'), [-20, 230])

  await page.keyboard.press('Escape')
  if (process.env.DIRECTIONAL_SHOT) await page.screenshot({ path: process.env.DIRECTIONAL_SHOT })
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const contents = await readFile(await download.path())
  const doc = decodeProject(contents.toString('utf8'))
  const c = doc.sheets.find((s) => s.id === doc.active).circuit
  assert.deepEqual(
    c.parts.slice(0, 4).map((p) => p.turn),
    [0, 1, 2, 3],
  )
  assert.deepEqual(
    c.parts.slice(0, 4).map((p) => p.leadSpan),
    [130, 110, 150, 110],
  )
  assert.equal(c.parts[4].leadSpan, 160)
  assert.ok(c.parts[5].graphic && c.parts[6].graphic)
  assert.deepEqual(c.wires[0].a, { id: c.parts[4].id, pin: 'N' })
  assert.deepEqual(c.wires[0].b, { id: c.parts[2].id, pin: 'G' })
  const routed = geometry(c, library(doc.defs)).routes.get(c.wires[0].id)
  assert.ok(routed.at(-2).x > routed.at(-1).x, 'wire enters left-facing Ground from the open side')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'directional.ewb', mimeType: 'application/json', buffer: contents })
  await page.locator('dialog[open] .primary').click()
  await count(8)
  for (const [i, { start, end }] of cases.entries()) {
    assert.deepEqual(await local(pin(parts.nth(i), 'G')), start)
    assert.deepEqual(await local(parts.nth(i).locator('[data-ground-stem]'), 'end'), end)
  }

  const make = (type, id, x, y) => ({ ...part(type, { x, y }, id), id })
  const enabled = make('input', 'Enable', -180, 32)
  const data = { ...make('input', 'Data', -180, -32), level: 1 }
  const tri = make('tri', 'Tri', 0, 0)
  const attached = make('output', 'Connected', 210, 0)
  const unattached = make('output', 'Unconnected', 210, 110)
  const link = (a, b, which) => wire({ id: a.id, pin: 'Y' }, { id: b.id, pin: which })
  const demo = project(
    'Output diagnostics',
    sheet('Output diagnostics', {
      parts: [data, enabled, tri, attached, unattached],
      wires: [link(data, tri, 'A'), link(enabled, tri, 'EN'), link(tri, attached, 'A')],
    }),
  )
  await page.locator('input[type=file]').setInputFiles({
    name: 'output.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(serialize(demo)),
  })
  await page.locator('dialog[open] .primary').click()
  const value = (id) => canvas.locator(`[data-id="${id}"] [data-terminal-value]`)
  await value('Unconnected').waitFor()
  assert.equal(await value('Unconnected').textContent(), '0')
  await page.keyboard.press('F6')
  const entire = page.getByRole('button', { name: 'Step entire sheet', exact: true })
  if (await entire.isVisible()) await entire.click()
  assert.equal(await value('Unconnected').textContent(), '0')
  assert.equal(await value('Connected').textContent(), 'Z')
  assert.deepEqual(errors, [])
  console.log(
    'Offline directional placement: four Ground directions, wire connection, exact two terminals, single/multi jack support, save/reopen and disconnected 0 versus connected Z',
  )
} finally {
  await browser.close()
}
