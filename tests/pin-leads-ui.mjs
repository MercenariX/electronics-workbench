import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { tsImport } from 'tsx/esm/api'
import { launch } from './foundation.mjs'
import { decodeProject } from './files.mjs'

const { part, project, sheet, wire } = await tsImport('../src/core/model.ts', import.meta.url)
const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const { browser, page, errors } = await launch('dist/index.html', true)
page.setDefaultTimeout(6000)
const canvas = page.locator('.canvas')
const item = (id) => canvas.locator('.part[data-id="' + id + '"]')
const pin = (id, port) => item(id).locator('[data-pin="' + port + '"]')
const view = canvas.locator(':scope > g[transform]').first()
const closeSelection = async () => {
  if (await page.locator('dialog[open]').isVisible()) return page.keyboard.press('Escape')
  const board = await canvas.boundingBox()
  await page.mouse.click(board.x + 18, board.y + 18)
  await canvas.locator('[data-corner]').first().waitFor({ state: 'hidden' })
}
const selectPart = (id) =>
  item(id)
    .locator('[data-pin] circle.hit')
    .first()
    .click({ modifiers: ['Shift'] })
const local = (el) =>
  el.evaluate((node) => {
    const world = node.closest('.canvas').querySelector('g[transform]').getScreenCTM().inverse()
    const pt = new DOMPoint().matrixTransform(node.getScreenCTM()).matrixTransform(world)
    return [Math.round(pt.x * 1000) / 1000, Math.round(pt.y * 1000) / 1000]
  })
const probe = (id, port) => item(id).locator('[data-pin-lead="' + port + '"]')
const point = (x, y) =>
  view.evaluate(
    (g, pt) => {
      const pixel = new DOMPoint(...pt).matrixTransform(g.getScreenCTM())
      return [pixel.x, pixel.y]
    },
    [x, y],
  )
async function load(data) {
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'leads.ewb', mimeType: 'application/json', buffer: data })
  await page.locator('dialog[open] .primary').click()
}
async function resize(id, port, dx, dy, method = 'grip') {
  await closeSelection()
  await selectPart(id)
  const handle = method === 'grip' ? item(id).locator('[data-pin-grip="' + port + '"]') : pin(id, port)
  const bbox = await handle.boundingBox()
  const a = [bbox.x + bbox.width / 2, bbox.y + bbox.height / 2]
  const zero = await point(0, 0)
  const delta = await point(dx, dy)
  if (method === 'pin') await page.keyboard.down('Shift')
  await page.mouse.move(...a)
  await page.mouse.down()
  await page.mouse.move(a[0] + delta[0] - zero[0], a[1] + delta[1] - zero[1], { steps: 7 })
  await page.mouse.up()
  if (method === 'pin') await page.keyboard.up('Shift')
}
const terminal = (type, id, x, y, params) => ({
  ...part(type, { x, y }, id),
  id,
  ...(params && { params }),
})
const endpoint = (id, pin) => ({ id, pin })
try {
  await pin('A', 'Y').waitFor()
  const oldAY = await local(pin('A', 'Y'))
  const oldInA = await local(pin('U1', 'A'))
  const oldInB = await local(pin('U1', 'B'))
  const oldY = await local(pin('U1', 'Y'))
  const oldBody = await item('U1').getAttribute('transform')
  await resize('A', 'Y', 90, 40)
  assert.deepEqual(await local(pin('A', 'Y')), [oldAY[0] + 90, oldAY[1]])
  await resize('U1', 'A', -80, 53, 'pin')
  assert.deepEqual(await local(pin('U1', 'A')), [oldInA[0] - 80, oldInA[1]])
  assert.deepEqual(await local(pin('U1', 'B')), oldInB)
  assert.deepEqual(await local(pin('U1', 'Y')), oldY)
  assert.equal(await item('U1').getAttribute('transform'), oldBody)
  assert.equal(await probe('U1', 'A').count(), 1)
  assert.equal(await probe('U1', 'B').count(), 0)
  assert.equal(await probe('U1', 'A').getAttribute('stroke'), '#808080')
  assert.equal(await item('A').locator('[data-terminal] path').getAttribute('stroke'), '#808080')
  assert.ok(
    (
      await canvas
        .locator('.wire > path:nth-child(2)')
        .evaluateAll((paths) => paths.map((p) => p.getAttribute('stroke')))
    ).every((stroke) => stroke === '#808080'),
  )
  assert.equal(await canvas.locator('.wire').count(), 16)

  await closeSelection()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')])
  const savedBytes = await readFile(await download.path())
  const saved = decodeProject(savedBytes.toString('utf8'))
  const c = saved.sheets[0].circuit
  assert.deepEqual(c.parts.find((p) => p.id === 'A').pinLeads, { Y: 90 })
  assert.deepEqual(c.parts.find((p) => p.id === 'U1').pinLeads, { A: 80 })
  assert.ok(c.wires.some((w) => w.a.id === 'A' && w.a.pin === 'Y'))
  assert.ok(c.wires.some((w) => w.b.id === 'U1' && w.b.pin === 'A'))
  await load(savedBytes)
  assert.deepEqual(await local(pin('A', 'Y')), [oldAY[0] + 90, oldAY[1]])
  assert.deepEqual(await local(pin('U1', 'A')), [oldInA[0] - 80, oldInA[1]])

  // Verify the actual joined-dot paint, and that crossing wire paths still do
  // not create a dot or change connectivity.
  await page.getByTitle('Settings', { exact: true }).click()
  await page.locator('dialog[open] select').nth(1).selectOption('2')
  await closeSelection()
  const cross = {
    parts: [
      { ...terminal('input', 'A1', -220, 0), level: 1 },
      terminal('output', 'A2', 220, 0),
      { ...terminal('input', 'B1', 0, -180), turn: 1 },
      { ...terminal('output', 'B2', 0, 180), turn: 1 },
      terminal('input', 'D', -200, 215),
      terminal('junction', 'J', -35, 215),
      terminal('output', 'Q', 200, 215),
      { ...terminal('junction', 'Open', 130, 100), looseEnd: true },
    ],
    wires: [
      wire(endpoint('A1', 'Y'), endpoint('A2', 'A')),
      wire(endpoint('B1', 'Y'), endpoint('B2', 'A')),
      wire(endpoint('D', 'Y'), endpoint('J', 'J')),
      wire(endpoint('J', 'J'), endpoint('Q', 'A')),
    ],
  }
  await load(
    Buffer.from(serialize(project('Join versus crossing', sheet('Join versus crossing', cross)))),
  )
  await item('J').waitFor()
  const white = canvas.locator('[data-joined-junction]')
  assert.equal(await white.count(), 1)
  assert.equal(await white.getAttribute('fill'), '#ffffff')
  assert.equal(await item('Open').locator('[data-pin] circle').first().getAttribute('fill'), 'var(--bg)')
  assert.deepEqual(await local(item('J').locator('[data-pin]')), [-35, 215])
  assert.deepEqual(await page.locator('.canvas .wire').count(), 4)
  if (process.env.PIN_JUNCTION_SHOT) await page.screenshot({ path: process.env.PIN_JUNCTION_SHOT })

  const circuit = {
    parts: [
      terminal('voltageRail', 'V', -290, -30, { dc: 5 }),
      terminal('resistor', 'R', 10, -30, { resistance: 1000 }),
      terminal('ground', 'G', 230, 110),
      { ...terminal('junction', 'ReturnJoin', 139, 65), domain: 'analog' },
    ],
    wires: [
      wire(endpoint('V', 'P'), endpoint('R', 'P')),
      wire(endpoint('R', 'N'), endpoint('ReturnJoin', 'J')),
      wire(endpoint('ReturnJoin', 'J'), endpoint('G', 'G')),
    ],
  }
  await load(
    Buffer.from(
      serialize(
        project('Actual lead current', { ...sheet('Actual lead current', circuit), mode: 'analog' }),
      ),
    ),
  )
  await pin('R', 'P').waitFor()
  await resize('R', 'P', -70, 0)
  await resize('V', 'P', 30, 0)
  const color = (id) => probe(id, 'P').getAttribute('stroke')
  assert.equal(await color('R'), '#42ff72')
  assert.equal(await color('V'), '#42ff72')
  await page.getByTitle('Settings', { exact: true }).click()
  await page.locator('dialog[open] select').nth(1).selectOption('0')
  await closeSelection()
  assert.equal(await color('R'), '#007137')
  assert.equal(await color('V'), '#007137', 'single-wire leads match the signed wire at both ends')
  await closeSelection()
  await page.keyboard.press('F6')
  await canvas.locator('[data-readings] + circle[fill="#ffffff"]').waitFor()
  assert.equal(await canvas.locator('[data-joined-junction]').count(), 1)
  if (process.env.PIN_LEADS_SHOT) await page.screenshot({ path: process.env.PIN_LEADS_SHOT })
  await page.keyboard.press('Shift+F5')
  for (const [volts, expect] of [
    ['-5 V', '#c52039'],
    ['0 V', '#808080'],
  ]) {
    await closeSelection()
    await selectPart('V')
    const dc = page.getByLabel('DC level', { exact: true })
    await dc.fill(volts)
    await dc.press('Enter')
    await page.waitForFunction(
      (expect) =>
        document.querySelector('[data-id=R] [data-pin-lead=P]')?.getAttribute('stroke') === expect,
      expect,
    )
    assert.equal(await color('R'), expect)
    assert.equal(await color('V'), expect)
  }

  assert.deepEqual(errors, [])
  console.log(
    'Per-lead drag, unchanged other pins and connectivity, save/reopen, white joined dots, no crossing dots, and signed analog lead tint',
  )
} finally {
  await browser.close()
}
