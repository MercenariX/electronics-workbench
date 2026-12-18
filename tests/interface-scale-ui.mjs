import assert from 'node:assert/strict'
import { launch } from './foundation.mjs'
const { browser, page: p, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
const find = (s) => p.locator(s)
const press = (k) => p.keyboard.press(k)
p.setDefaultTimeout(4000)
const settings = () => find('header .btn').last().click()
async function inside(el, name) {
  await el.waitFor()
  const rect = await el.boundingBox(),
    { width, height } = p.viewportSize()
  assert.ok(
    rect &&
      rect.x >= -1 &&
      rect.y >= -1 &&
      rect.x + rect.width <= width + 1 &&
      rect.y + rect.height <= height + 1,
    name + ' ' + JSON.stringify(rect),
  )
  return rect
}
async function read() {
  return p.evaluate(async () => {
    for (let f = 0; f < 4; f++) await new Promise((resolve) => requestAnimationFrame(resolve))
    const svg = document.querySelector('.canvas')
    const view = svg.querySelector(':scope > g[transform]').transform.baseVal
    const { width, height } = svg.getBoundingClientRect()
    const matrix = view.getItem(2).matrix
    const header = document.querySelector('header').getBoundingClientRect()
    const part = document.querySelector('.part[data-id="U1"]')?.getBoundingClientRect()
    const overflow = [...document.querySelectorAll('header,.toolbar,footer,.tabs,.library,.inspector')]
      .filter((el) => el.scrollWidth > el.clientWidth + 4)
      .map((el) => el.className || el.tagName)
    return {
      scale: Number(getComputedStyle(document.querySelector('header')).zoom),
      overflow,
      width,
      height,
      header: header.height,
      view: [matrix.e, matrix.f, view.getItem(1).matrix.a],
      part: part?.width,
    }
  })
}
async function set(percent) {
  await settings()
  const scale = find('.interfaceScale select')
  assert.equal(await scale.getAttribute('aria-label'), 'Interface scale')
  await scale.selectOption(String(percent))
  await inside(find('dialog[open]'), 'settings')
  await press('Escape')
  const s = await read()
  assert.equal(s.scale, percent / 100)
  return s
}
try {
  await press('1')
  const base = await read()
  for (const percent of [50, 55, 60, 75, 85, 100]) {
    const s = await set(percent)
    assert.deepEqual(s.overflow, [])
    console.log(percent, '%', Math.round(s.width) + '×' + Math.round(s.height), s.overflow)
    assert.deepEqual(s.view, base.view)
    assert.ok(Math.abs(s.part - base.part) < 1)
    assert.ok(Math.abs(s.header - base.header * s.scale) < 2)
    if (percent < 100) assert.ok(s.width > base.width && s.height > base.height)
    const btn = find('header nav button').filter({ hasText: 'Options' })
    const b = await btn.boundingBox()
    await btn.click()
    const m = await inside(find('.displayOptions'), 'Options')
    assert.ok(Math.abs(b.x - m.x) < 2 && Math.abs(b.y + b.height - m.y) < 2, JSON.stringify({ m, b }))
    await press('Escape')
    await find('[data-branch=drawDigital]').hover()
    const fly = await inside(find('.branchFlyout:visible'), 'digital parts')
    const west = await find('.side.west').boundingBox()
    assert.ok(Math.abs(fly.x - west.width) < 5, JSON.stringify({ fly, west }))
    await press('Escape')
    await find('.canvas').click({ button: 'right', position: { x: 105, y: 85 } })
    await inside(find('.menu'), 'context menu')
    await press('Escape')
    await press('Tab')
    await press('Tab')
    assert.deepEqual((await read()).view, base.view)
  }
  await set(50)
  await settings()
  assert.deepEqual(
    await find('.interfaceScale option').allTextContents(),
    Array.from({ length: 11 }, (_, i) => 50 + i * 5 + '%'),
  )
  await press('Control+Alt+0')
  assert.equal(await find('.interfaceScale select').inputValue(), '100')
  await press('Escape')
  assert.deepEqual((await read()).view, base.view)
  await set(50)
  await p.reload()
  await find('.canvas').waitFor()
  assert.equal((await read()).scale, 0.5)
  await press('Control+Alt+0')
  await p.waitForFunction(() => getComputedStyle(document.querySelector('header')).zoom === '1')
  await set(75)
  await p.reload()
  await find('.canvas').waitFor()
  assert.equal((await read()).scale, 0.75)
  await press('Control+t')
  await press('w')
  const b = await find('.canvas').boundingBox()
  const a = [b.x + 230, b.y + 170]
  await p.mouse.move(...a)
  await p.mouse.down()
  await p.mouse.move(a[0] + 300, a[1], { steps: 8 })
  await p.mouse.up()
  await press('Escape')
  await find('.hint').waitFor({ state: 'hidden' })
  const wire = await find('.wire[data-id] path')
    .first()
    .evaluate((path) => {
      const m = path.getScreenCTM()
      return [0, path.getTotalLength()].map((i) => {
        const { x, y } = path.getPointAtLength(i).matrixTransform(m)
        return [x, y]
      })
    })
  for (const [i, [x, y]] of wire.entries())
    assert.ok(Math.abs(x - a[0] - 300 * i) <= 6 && Math.abs(y - a[1]) <= 6, JSON.stringify({ wire, a }))
  await p.setViewportSize({ width: 920, height: 625 })
  for (const percent of [50, 75, 100]) {
    const s = await set(percent)
    console.log('920px', percent, s.overflow)
    await settings()
    await find('dialog select').first().selectOption('1')
    await p.getByLabel('Масштаб інтерфейсу', { exact: true }).waitFor()
    await press('Escape')
    const overlap = await p.evaluate(() => {
      const buttons = [...document.querySelectorAll('.toolbar > *')].filter((n) => n.clientWidth)
      const ranges = buttons.map((e) => e.getBoundingClientRect())
      return buttons
        .filter(
          (e, i) =>
            e.scrollWidth > e.clientWidth + 3 || (i > 0 && ranges[i - 1].right > ranges[i].left + 1),
        )
        .map((e) => [e.title, e.className, e.clientWidth, e.scrollWidth])
    })
    assert.deepEqual(overlap, [])
    if (process.env.SHOTS) await p.screenshot({ path: '.cache/ukscale' + percent + '.png' })
    await find('[data-native-examples]').click()
    await inside(find('.nativeExamplesMenu').first(), 'circuits')
    await press('Escape')
    await settings()
    await find('dialog select').first().selectOption('0')
    await press('Escape')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Interface scale, unchanged schematic geometry, menu anchors, wire placement, persistence and localization passed',
  )
} finally {
  await browser.close()
}
