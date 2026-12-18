import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { tsImport } from 'tsx/esm/api'
import { launch } from './foundation.mjs'
import { decodeProject } from './files.mjs'

const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
const fixture = decodeProject(await readFile('examples/Png-Component-Demo.ewb', 'utf8'))
const schematic = fixture.sheets[0]
const { parts, wires } = schematic.circuit
schematic.circuit = {
  parts: [
    ...parts.map((p) => ({ ...p, y: p.y - 135 })),
    ...parts.map((p) => ({
      ...p,
      id: p.id + '_B',
      ref: p.ref === 'ADD1' ? 'ADD2' : p.ref,
      y: p.y + 135,
    })),
  ],
  wires: [
    ...wires,
    ...wires.map((w) => ({
      ...w,
      id: w.id + '_B',
      a: { ...w.a, id: w.a.id + '_B' },
      b: { ...w.b, id: w.b.id + '_B' },
    })),
  ],
}
fixture.name = 'PNG artwork colors'
schematic.name = 'Independent instance colors'
const { browser, page, errors } = await launch('dist/index.html', true)
page.setDefaultTimeout(7000)
const find = (s) => page.locator(s)
const ids = ['ADD1', 'ADD1_B']
const part = (id) => find('.canvas .part[data-id="' + id + '"]')
const image = (id) => part(id).locator('[data-artwork-body] image')
const geometry = async () =>
  Promise.all(
    ids.map((id) =>
      part(id)
        .locator('[data-pin], [data-artwork-lead]')
        .evaluateAll((elements) =>
          elements.map((e) => [
            e.dataset.pin ?? e.dataset.artworkLead,
            e.getAttribute('transform') ?? e.getAttribute('d'),
          ]),
        ),
    ),
  )
const press = (keys) => page.keyboard.press(keys)
async function openProject(data) {
  await find('input[type=file]').setInputFiles({
    name: 'tint.ewb',
    mimeType: 'application/json',
    buffer: data,
  })
  await find('dialog[open] .primary').click()
  for (const id of ids) await image(id).waitFor()
}
async function readPixels() {
  const body = await Promise.all(ids.map((id) => image(id).boundingBox()))
  const rendered = await page.screenshot({ animations: 'disabled' })
  return page.evaluate(
    async ({ body, png }) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + png
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const px = (b, sx, sy) =>
        Array.from(
          ctx.getImageData(
            Math.floor(b.x + (sx * b.width) / 326),
            Math.floor(b.y + (sy * b.height) / 188),
            1,
            1,
          ).data,
        ).slice(0, 3)
      return body.map((b) => ({ corner: px(b, 2, 2), field: px(b, 80, 80), mark: px(b, 160, 55) }))
    },
    { body, png: rendered.toString('base64') },
  )
}
const channelRange = (value) => Math.max(...value) - Math.min(...value)
const brightness = (value) => value.reduce((s, x) => s + x, 0) / value.length
const proveDetail = (pixel) => {
  assert.ok(brightness(pixel.mark) - brightness(pixel.field) > 22, JSON.stringify(pixel))
  assert.ok(Math.max(...pixel.corner) <= 3, 'original transparent corner still shows the black canvas')
}
const proveColors = (pixels) => {
  for (const pixel of pixels) proveDetail(pixel)
  const [[r1, g1, b1], [r2, g2, b2]] = pixels.map((x) => x.mark)
  assert.ok(r1 - Math.max(g1, b1) > 22, JSON.stringify(pixels[0]))
  assert.ok(g2 - Math.max(r2, b2) > 15, JSON.stringify(pixels[1]))
}

try {
  await page.getByTitle('Settings', { exact: true }).click()
  const dialog = find('dialog[open]')
  await dialog.locator('select').nth(1).selectOption('2')
  await dialog.getByLabel('Grid', { exact: true }).uncheck()
  await press('Escape')
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  await openProject(Buffer.from(serialize(fixture)))
  await press('1')
  const [[originalR, originalG, originalB], originalAlpha] = await image('ADD1').evaluate(async (el) => {
    const src = new Image()
    src.src = el.getAttribute('href')
    await src.decode()
    const c = document.createElement('canvas')
    c.width = src.width
    c.height = src.height
    const ctx = c.getContext('2d')
    ctx.drawImage(src, 0, 0)
    return [Array.from(ctx.getImageData(160, 55, 1, 1).data), ctx.getImageData(2, 2, 1, 1).data[3]]
  })
  assert.ok(originalR > originalG + 20 && originalG > originalB + 20, 'source image is amber, not gray')
  assert.equal(originalAlpha, 0)
  const before = await geometry()
  for (const sample of await readPixels()) {
    proveDetail(sample)
    assert.ok(channelRange(sample.field) <= 1, JSON.stringify(sample))
    assert.ok(channelRange(sample.mark) <= 1, JSON.stringify(sample))
  }

  // Use the same Inspector controls an editor user uses, not a scripted model mutation.
  await part('ADD1').click()
  await find('.inspector .swatch[title="#e05059"]').click()
  await part('ADD1_B').click()
  await find('.inspector button[title="Custom color"]').click()
  const hex = page.getByLabel('HEX', { exact: true })
  await hex.fill('#18b083')
  await hex.press('Enter')
  await press('Escape')
  await press('1')
  assert.deepEqual(await geometry(), before)
  proveColors(await readPixels())
  for (const id of ids) assert.equal(await image(id).getAttribute('href'), fixture.defs[0].image)
  if (process.env.PNG_TINT_SHOT) await page.screenshot({ path: process.env.PNG_TINT_SHOT })
  await press('F6')
  const entire = page.getByRole('button', { name: 'Step entire sheet', exact: true })
  if (await entire.isVisible()) await entire.click()
  for (const suffix of ['', '_B']) {
    assert.match(await part('Sum' + suffix).textContent(), /0$/)
    assert.match(await part('Cout' + suffix).textContent(), /1$/)
  }

  const [download] = await Promise.all([page.waitForEvent('download'), press('Control+s')])
  const savedBytes = await readFile(await download.path())
  if (process.env.PNG_TINT_PROJECT) await writeFile(process.env.PNG_TINT_PROJECT, savedBytes)
  const saved = decodeProject(savedBytes.toString('utf8'))
  const after = saved.sheets[0].circuit
  assert.equal(after.parts.find((p) => p.id === 'ADD1').color, '#e05059')
  assert.equal(after.parts.find((p) => p.id === 'ADD1_B').color, '#18b083')
  assert.deepEqual(
    after.parts.map(({ color: _color, ...p }) => p),
    schematic.circuit.parts,
  )
  assert.deepEqual(after.wires, schematic.circuit.wires)
  assert.equal(saved.defs[0].image, fixture.defs[0].image)
  await openProject(savedBytes)
  assert.deepEqual(await geometry(), before)
  proveColors(await readPixels())
  assert.deepEqual(errors, [])
  console.log(
    'Actual offline PNG pixels: neutral default, two native tint overrides, preserved alpha/detail/pins/logic and save/reopen',
  )
} finally {
  await browser.close()
}
