import { decodeProject } from './files.mjs'
import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { browser, page: p, errors } = await launch('dist/index.html', true)
p.setDefaultTimeout(5000)
const find = (s) => p.locator(s)
const item = (id) => find('.part[data-id="' + id + '"]')
const u = item('ADD1')
const press = (key) => p.keyboard.press(key)
const D = find('dialog[open]')
try {
  if (process.env.DEMO_BLACK) {
    await p.getByTitle('Settings', { exact: true }).click()
    await D.locator('select').nth(1).selectOption('2')
    await press('Escape')
    await p.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  }
  // Start with a real selection and the owner's file picker path, without
  // relying on the PNG already serialized in the companion example.
  await press('Control+a')
  await press('Control+Shift+k')
  await D.locator('input').first().fill('Imported PNG adder')
  await D.locator('input[type=file]').setInputFiles('examples/Png-Component-Icon.png')
  const preview = D.locator('.symbolStage [data-artwork-body] image[width="326"][height="188"]')
  await preview.waitFor()
  const picked = await preview.getAttribute('href')
  assert.ok(picked.startsWith('data:image/png;base64,'))
  await D.locator('.primary').click()
  await press('Control+t')
  await find('[data-branch=drawBlocks]').click()
  await find('.mine [data-kind]').first().click()
  await find('.canvas').click({ position: { x: 330, y: 260 } })
  const placed = find('.part [data-artwork-body] image')
  await placed.waitFor()
  assert.equal(await placed.getAttribute('href'), picked)
  const [directFile] = await Promise.all([p.waitForEvent('download'), press('Control+s')])
  const pngFile = await readFile(await directFile.path())
  const direct = decodeProject(pngFile.toString())
  const custom = direct.defs.find((d) => d.name === 'Imported PNG adder')
  assert.equal(custom.image, picked)
  assert.deepEqual(custom.symbol.artwork, { w: 326, h: 188 })
  assert.deepEqual(
    custom.ports.map((port) => port.dir),
    ['in', 'in', 'in', 'out', 'out'],
  )
  assert.equal(custom.circuit.parts.length, 14)
  assert.equal(custom.circuit.wires.length, 16)
  await press('Control+t')
  assert.equal(await placed.count(), 0)
  await find('input[type=file]').setInputFiles({
    name: 'png-selection.ewb',
    mimeType: 'application/json',
    buffer: pngFile,
  })
  await D.locator('.primary').click()
  await placed.waitFor()
  assert.equal(await placed.getAttribute('href'), picked)
  assert.equal(await find('.part [data-artwork-lead]').count(), 5)
  console.log(
    'Selected Full Adder, picked PNG from disk, placed and reopened .ewb with its exact artwork and five leads',
  )
  await find('input[type=file]').setInputFiles('examples/Png-Component-Demo.ewb')
  await D.locator('.primary').click()
  const art = u.locator('[data-artwork-body] image')
  await art.waitFor()
  const pixels = await art.evaluate(async (e) => {
    const img = new Image()
    img.src = e.getAttribute('href')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    return [c.width, c.height, g.getImageData(0, 0, 1, 1).data[3], g.getImageData(163, 94, 1, 1).data[3]]
  })
  assert.deepEqual(pixels, [326, 188, 0, 255])
  assert.equal(await u.locator('[data-artwork-body] rect').count(), 0)
  assert.deepEqual(await u.locator('[data-port-label]').allTextContents(), [
    'A',
    'B',
    'Cin',
    'Sum',
    'Cout',
  ])
  for (const id of ['port-A', 'port-B', 'port-Cin', 'port-Sum', 'port-Cout']) {
    const input = ['port-A', 'port-B', 'port-Cin'].includes(id)
    const pin = u.locator('[data-pin="' + id + '"]')
    const lead = u.locator('[data-artwork-lead="' + id + '"]')
    const [x, y] = (await pin.getAttribute('transform'))
      .match(/^translate\(([^ ]+) ([^ )]+)\)/)
      .slice(1)
      .map(Number)
    assert.equal(x, input ? 181 : -181)
    assert.equal(await lead.getAttribute('d'), `M${x} ${y}h${input ? -18 : 18}`)
  }
  await press('1')
  await press('F6')
  assert.match(await item('Sum').textContent(), /0$/)
  assert.match(await item('Cout').textContent(), /1$/)
  if (process.env.DEMO_SHOT) await p.screenshot({ path: process.env.DEMO_SHOT })
  await u.click()
  const delay = p.getByLabel('Sum propagation delay', { exact: true })
  await delay.fill('4 ns')
  await delay.press('Enter')
  await u.dblclick()
  await find('.publish').waitFor()
  assert.equal(await find('.part').count(), 14)
  assert.equal(await find('.wire[data-id]').count(), 16)
  if (process.env.DEMO_INTERNAL_SHOT) await p.screenshot({ path: process.env.DEMO_INTERNAL_SHOT })
  const [download] = await Promise.all([p.waitForEvent('download'), press('Control+s')])
  const saved = decodeProject(await readFile(await download.path(), 'utf8'))
  const def = saved.defs.find((d) => d.id === 'custom-full-adder-demo')
  assert.deepEqual(
    def.ports.map((x) => x.dir),
    ['in', 'in', 'in', 'out', 'out'],
  )
  assert.equal(saved.sheets[0].circuit.parts.find((p) => p.id === 'ADD1').overrides.U2_propDelay, 4e-9)
  assert.ok(def.image.startsWith('data:image/png;base64,'))
  await find('input[type=file]').setInputFiles({
    name: 'reopen.ewb',
    mimeType: 'application/json',
    buffer: await readFile(await download.path()),
  })
  await D.locator('.primary').click()
  await p.getByRole('button', { name: 'Try the full adder', exact: true }).click()
  await art.waitFor()
  await u.click()
  assert.match(await delay.inputValue(), /4.*ns/)
  await u.dblclick()
  await find('.publish').waitFor()
  const baseIds = await find('.part').evaluateAll((parts) => parts.map((part) => part.dataset.id))
  const canvas = find('.canvas')
  const bounds = await canvas.boundingBox()
  await press('i')
  await canvas.click({ position: { x: 115, y: bounds.height - 85 } })
  await press('o')
  await canvas.click({ position: { x: bounds.width - 130, y: bounds.height - 85 } })
  const extraIds = (
    await find('.part').evaluateAll((parts) => parts.map((part) => part.dataset.id))
  ).filter((id) => !baseIds.includes(id))
  assert.equal(extraIds.length, 2)
  await item(extraIds[0]).locator('[data-pin=Y]').click()
  await item(extraIds[1]).locator('[data-pin=A]').click()
  await find('.publish').click()
  await D.locator('.port').first().waitFor()
  assert.equal(await D.locator('.port').count(), 7)
  await D.getByLabel('P4', { exact: true }).fill('Aux in')
  await D.getByLabel('P7', { exact: true }).fill('Aux out')
  const oldImage = await D.locator('.imageField + .row img')
    .getAttribute('src')
    .catch(() => null)
  await D.locator('.imageField input[type=file]').setInputFiles('examples/Png-Component-Icon.png')
  const image = D.locator('.symbolStage [data-artwork-body] image')
  await p.waitForFunction((prev) => {
    const next = document.querySelector('dialog .symbolStage image')?.getAttribute('href')
    return next && next !== prev
  }, oldImage || def.image)
  assert.equal(await image.getAttribute('width'), '326')
  assert.equal(await image.getAttribute('height'), '188')
  assert.equal(await D.locator('.symbolStage [data-artwork-body] rect').count(), 0)
  const editedPorts = await D.locator('.symbolStage [data-pin-demo]').evaluateAll((pins) =>
    pins.map((pin) => Number(pin.getAttribute('cx'))),
  )
  assert.deepEqual(editedPorts, [181, 181, 181, 181, -181, -181, -181])
  console.log('Padded PNG auto-cropped from 456 × 286 to 326 × 188; ports: 3/2 → 4/3')
  if (process.env.DEMO_RESIZED_SHOT) await p.screenshot({ path: process.env.DEMO_RESIZED_SHOT })
  await D.locator('.primary').click()
  const [editedDownload] = await Promise.all([p.waitForEvent('download'), press('Control+s')])
  const edited = decodeProject(await readFile(await editedDownload.path(), 'utf8'))
  const revision = edited.defs.find((d) => d.id !== def.id && d.ports.length === 7)
  assert.equal(revision.ports.filter((p) => p.dir === 'in').length, 4)
  assert.equal(revision.ports.filter((p) => p.dir === 'out').length, 3)
  assert.deepEqual(revision.symbol.artwork, { w: 326, h: 188 })
  assert.ok(revision.image.startsWith('data:image/png;base64,'))
  assert.equal(edited.sheets[0].circuit.parts.find((p) => p.id === 'ADD1').type, def.id)
  assert.deepEqual(errors, [])
  console.log(
    'Demo transparency, 3 inputs/2 outputs, Sum=0/Carry=1, editable delay, internal wiring, revision and save/reopen passed',
  )
} finally {
  await browser.close()
}
