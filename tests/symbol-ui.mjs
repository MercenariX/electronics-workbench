import { decodeProject } from './files.mjs'
import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5500)
const key = (k) => p.keyboard.press('Control+' + k)
const D = p.locator('dialog')
const stage = D.locator('.symbolStage')
const primary = () => D.locator('.primary').click()
const download = async (k) => {
  const [d] = await Promise.all([
    p.waitForEvent('download'),
    key(k).then(() => (k === 'e' ? primary() : undefined)),
  ])
  return decodeProject(await readFile(await d.path(), 'utf8'))
}
const upload = async (data) =>
  p.locator('input[type=file]').setInputFiles({
    name: 'test.' + data.format,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/' + name + '.png' })
}
try {
  await p.waitForSelector('.part')
  await key('a')
  await key('Shift+k')
  await D.locator('input').first().fill('Full adder IC')
  const image = D.locator('input[type=file]')
  const png = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 120
    c.height = 60
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#336be1'
    ctx.fillRect(20, 10, 80, 40)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 22px sans-serif'
    ctx.fillText('A + B', 32, 36)
    return c.toDataURL().split(',')[1]
  })
  await image.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await D.locator('.defInfo .warn').waitFor()
  const tiny = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 13
    c.height = 8
    c.getContext('2d').fillRect(4, 2, 3, 2)
    return c.toDataURL().split(',')[1]
  })
  await image.setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: Buffer.from(tiny, 'base64') })
  await stage.locator('[data-artwork-body] image[width="3"][height="2"]').waitFor()
  assert.equal(await stage.locator('[data-artwork-body] rect').count(), 0)
  await image.setInputFiles({
    name: 'add.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await stage.locator('[data-artwork-body] image[width="80"][height="40"]').waitFor()
  const alpha = await D.locator('.imageField + .row svg image, .defInfo .row svg image').first().evaluate(async (el) => {
    const img = new Image()
    img.src = el.getAttribute('href')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 120
    c.height = 60
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    return [
      img.naturalWidth,
      img.naturalHeight,
      g.getImageData(0, 0, 1, 1).data[3],
      g.getImageData(40, 25, 1, 1).data[3],
    ]
  })
  assert.deepEqual(alpha, [80, 40, 255, 255])
  const storedShade = await D.locator('svg image').first().evaluate(async (element) => {
    const img = new Image()
    img.src = element.getAttribute('href')
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    return [...ctx.getImageData(1, 1, 1, 1).data]
  })
  // The uploaded source pixel is #336be1, so equal output channels prove a real
  // stored conversion, independently of any visual filter or selected color.
  assert.deepEqual(storedShade, [104, 104, 104, 255])
  const positions = await stage.locator('[data-pin-demo]').evaluateAll((nodes) =>
    nodes.map((node) => [node.getAttribute('data-pin-demo'), +node.getAttribute('cx'), +node.getAttribute('cy')]),
  )
  assert.equal(positions.length, 5)
  const ys = (side) => positions.filter(([, x]) => x === side).map(([, , y]) => y)
  assert.deepEqual(ys(58), [-10, 0, 10])
  assert.deepEqual(ys(-58).map((y) => Math.round(y * 1000) / 1000), [-6.667, 6.667])
  const body = stage.locator('[data-artwork-body]')
  assert.equal(await body.locator('rect').count(), 0)
  assert.deepEqual(await body.locator('image').evaluate((e) =>
    ['x', 'y', 'width', 'height'].map((k) => +e.getAttribute(k))
  ), [-40, -20, 80, 40])
  await shot('symbol')
  await primary()
  await key('t')
  await p.locator('[data-branch=drawBlocks]').click()
  const tile = p.locator('.mine [data-kind]').first()
  await tile.click()
  await p.locator('.canvas').click({ position: { x: 330, y: 260 } })
  const view = p.locator('.part [data-custom-symbol]')
  await view.locator('image').waitFor()
  await p.locator('.part').first().click()
  const data = await download('e')
  assert.equal(data.defs.length, 1)
  const def = data.defs[0]
  assert.deepEqual(def.symbol.artwork, { w: 80, h: 40 })
  assert.equal(await view.locator('rect').count(), 0)
  const part = view.locator('..')
  for (const [id, x, y] of positions) {
    const port = def.ports.find((port) => port.id === id)
    assert.equal(x, port.dir === 'in' ? 58 : -58)
    assert.equal(await part.locator('[data-pin="' + id + '"]').getAttribute('transform'), 'translate(' + x + ' ' + y + ') scale(1 1)')
    assert.equal(await view.locator('[data-port-label="' + id + '"]').textContent(), port.name)
    assert.equal(await view.locator('[data-artwork-lead="' + id + '"]').getAttribute('d'), 'M' + x + ' ' + y + 'h' + (x > 0 ? -18 : 18))
  }
  assert.ok(def.image.startsWith('data:image/png;base64,'))
  const project = await download('s')
  await p.reload()
  await view.locator('image').waitFor()
  assert.equal(await view.locator('image').getAttribute('href'), def.image)
  assert.deepEqual(await view.locator('image').evaluate((e) =>
    ['x', 'y', 'width', 'height'].map((k) => +e.getAttribute(k))
  ), [-40, -20, 80, 40])
  assert.equal(await view.locator('rect').count(), 0)
  await key('t')
  await upload(data)
  await p.locator('.hint').waitFor()
  await p.locator('.canvas').click({ position: { x: 400, y: 270 } })
  await view.locator('image').waitFor()
  const restored = await download('s')
  assert.deepEqual(restored.defs[0].symbol, project.defs[0].symbol)
  assert.equal(restored.defs[0].image, def.image)
  assert.equal(restored.sheets.at(-1).circuit.parts[0].type, def.id)
  assert.deepEqual(errors, [])
  console.log(
    'Invalid image rejection, alpha-cropped non-square PNG, matching preview/canvas pins, placement, export and re-import passed',
  )
} catch (e) {
  console.error(errors, await D.locator('.warn').allTextContents())
  await shot('symbolErr')
  throw e
} finally {
  await browser.close()
}
