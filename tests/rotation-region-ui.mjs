import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch, openTile } from './foundation.mjs'
import { decodeProject } from './files.mjs'
const { page: p, browser, errors } = await launch(process.env.TEST_HTML || 'dist/index.html', true)
p.setDefaultTimeout(6000)
const el = (s) => p.locator(s)
const press = (k) => p.keyboard.press(k)
const xy = async (x, y) =>
  el('.canvas > g[transform]')
    .first()
    .evaluate(
      (e, pt) => {
        const v = new DOMPoint(...pt).matrixTransform(e.getScreenCTM())
        return [v.x, v.y]
      },
      [x, y],
    )
const click = async (...pt) => p.mouse.click(...(await xy(...pt)))
const move = async (...pt) => p.mouse.move(...(await xy(...pt)), { steps: 5 })
const drag = async (a, b, check) => {
  await move(...a)
  await p.mouse.down()
  await move(...b)
  if (check) await check()
  await p.mouse.up()
}
const wire = async (a, b) => {
  await press('w')
  await drag(a, b)
  await press('Escape')
}
const choose = async (type) => (await openTile(p, type)).click()
const fresh = async () => {
  await press('Control+t')
  await el('.canvas .part').first().waitFor({ state: 'detached' })
}
const save = async () => {
  const [f] = await Promise.all([p.waitForEvent('download'), press('Control+s')])
  const bytes = await readFile(await f.path())
  const doc = decodeProject(bytes.toString())
  return { bytes, c: doc.sheets.find((s) => s.id === doc.active).circuit }
}
const add = async (type, x, y) => {
  await choose(type)
  await click(x, y)
}
const count = async (selector, n) => assert.equal(await el(selector).count(), n, selector)
const near = (n, want, tol = 0.01) => assert.ok(Math.abs(n - want) < tol, n + ' vs ' + want)
const reload = async (bytes) => {
  await el('input[type=file]').setInputFiles({
    name: 'angle.ewb',
    mimeType: 'application/json',
    buffer: bytes,
  })
  await el('dialog .primary').click()
}
try {
  await fresh()
  await add('input', -230, -100)
  await add('ground', 20, 0)
  await choose('resistor')
  await p.keyboard.down('Control')
  await drag([-180, -100], [20, 0], async () => await count('[data-placement-contact]', 2))
  await p.keyboard.up('Control')
  const { bytes, c } = await save()
  const resistor = c.parts.find((o) => o.type === 'resistor')
  near(resistor.turn * 90, (Math.atan2(100, 200) * 180) / Math.PI)
  near(resistor.leadSpan, Math.sqrt(50000))
  assert.equal(c.wires.length, 2)
  assert.equal(c.parts[0].domain, 'analog')
  await count('[data-pin-contact]', 4)
  await reload(bytes)
  const item = el('[data-id="' + resistor.id + '"].part')
  await item.waitFor()
  near((await save()).c.parts.find((o) => o.id === resistor.id).turn, resistor.turn)
  await click(-230, -100)
  await press('F6')
  await el('[data-trace]').first().waitFor({ state: 'attached' })
  const amps = await el('[data-wire-current]').evaluateAll((xs) =>
    xs.map((e) => Math.abs(Number(e.dataset.wireCurrent))),
  )
  assert.ok(amps.length === 2 && amps.every((i) => Math.abs(i - 0.005) < 1e-6), JSON.stringify(amps))
  await press('Shift+F5')
  console.log('Ctrl + drag between bare pins, angle, save/reload and measured 5 mA passed')
  await click(-80, -50)
  const spin = el('[data-rotate-handle]')
  await spin.waitFor()
  const center = await xy(-80, -50)
  const h = await spin.boundingBox()
  const hx = h.x + h.width / 2,
    hy = h.y + h.height / 2
  await p.mouse.move(hx, hy)
  await p.mouse.down()
  await p.mouse.move(center[0] - (hy - center[1]), center[1] + (hx - center[0]), { steps: 8 })
  await p.mouse.up()
  const turned = (await save()).c
  near(turned.parts.find((o) => o.id === resistor.id).turn * 90, resistor.turn * 90 + 90, 1.1)
  assert.deepEqual(turned.wires, c.wires)
  const angle = el('.inspector input[aria-label=Rotation]')
  await angle.fill('313.75')
  await angle.press('Enter')
  near((await save()).c.parts.find((o) => o.id === resistor.id).turn * 90, 313.75)
  await spin.click()
  near((await save()).c.parts.find((o) => o.id === resistor.id).turn * 90, 43.75)
  await press('Control+z')
  near((await save()).c.parts.find((o) => o.id === resistor.id).turn * 90, 313.75)
  console.log('Rotation handle, degree field, wrap, connection identity and undo passed')
  await fresh()
  await choose('acv')
  await p.keyboard.down('Shift')
  await drag([90, 100], [-90, -80])
  await p.keyboard.up('Shift')
  const source = (await save()).c.parts[0]
  near(source.turn * 90, 225)
  assert.equal(source.type, 'acv')
  await count('.canvas .part [data-pin]', 2)
  await add('aci', 200, 130)
  await count('.canvas .part [data-pin]', 4)
  await add('acRail', -210, 80)
  await count('.canvas .part [data-pin]', 5)
  console.log('Shift free-angle AC voltage, floating AC current and one-terminal AC rail passed')
  await fresh()
  for (const y of [-120, 120]) {
    await add('clock', -170, y)
    await add('output', 150, y)
    await drag([-120, y], [100, y])
  }
  await choose('region')
  await drag([-255, -190], [245, -45])
  const btn = el('[data-run-region]')
  await btn.waitFor()
  const region = (await save()).c.parts.find((o) => o.type === 'region')
  near(region.w, 500, 11)
  await btn.click()
  await el('[data-run-target=region]').waitFor()
  await p.waitForFunction(() => /Tick [1-9]/.test(document.querySelector('.state').innerText))
  await count('.part[data-idle=true]:not([data-id="' + region.id + '"])', 2)
  assert.match(await btn.innerText(), /Stop/)
  await btn.click()
  assert.match(await btn.innerText(), /Run this region/)
  await el('.labbar select').first().selectOption('analog')
  await click(-226, -165)
  await btn.click()
  assert.match(await el('.toast').innerText(), /support the current mode/)
  assert.match(await el('[data-region-info]').innerText(), /support the current mode/)
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await count('[data-animation=running]', 0)
  await press('F5')
  await count('[data-animation=running]', 0)
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await el('.labbar select').first().selectOption('digital')
  await click(-226, -165)
  await press('F6')
  await el('[data-run-target=region]').waitFor()
  await count('.wire[data-idle=true]', 1)
  await press('Shift+F5')
  await p.mouse.click(...(await xy(-220, -155)), { button: 'right' })
  await el('[data-action=runRegion]').click()
  await p.waitForFunction(() => /Tick [1-9]/.test(document.querySelector('.state').innerText))
  await press('Shift+F5')
  console.log(
    'Region selects one clock, isolates the other, supports inspector, context action and step',
  )
  await press('b')
  await drag([-250, 45], [0, 190])
  await btn.click()
  assert.match(await el('.toast').innerText(), /connection leaves/i)
  await count('[data-animation=running]', 0)
  await press('b')
  await drag([-200, -30], [200, 20])
  await btn.click()
  assert.match(await el('.toast').innerText(), /No components/)
  console.log('Boundary and empty-region warnings prevent accidental full-sheet runs')
  await fresh()
  await add('input', -230, 0)
  await add('resistor', -180, 0)
  await add('ground', -60, 0)
  const direct = (await save()).c
  assert.equal(direct.wires.length, 2)
  await click(-230, 0)
  await add('resistor', 240, 160)
  await el('.labbar select').first().selectOption('digital')
  await press('b')
  await drag([-320, -70], [30, 90])
  await btn.click()
  assert.match(await el('.toast').innerText(), /support the current mode/)
  assert.equal(await el('.labbar select').first().inputValue(), 'digital')
  await count('[data-animation=running]', 0)
  await el('.labbar select').first().selectOption('analog')
  await click(-300, -60)
  await press('F5')
  await el('[data-animation=running]').waitFor({ state: 'attached' })
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await count('[data-run-target=region]', 1)
  await count('[data-trace]', 2)
  const measured = await el('[data-trace]').evaluateAll((ns) => ns.map((n) => +n.dataset.wireCurrent))
  assert.ok(
    measured.every((i) => Math.abs(Math.abs(i) - 0.005) < 1e-6),
    JSON.stringify(measured),
  )
  await press('Shift+F5')
  await click(-300, -60)
  await btn.click()
  await p.waitForFunction(() => /Tick [1-9]/.test(document.querySelector('.state').innerText))
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await count('[data-trace]', 2)
  await btn.click()
  console.log(
    'Single-click bare pin connections, explicit mode matching and outside load exclusion passed',
  )
  for (const language of [1, 2, 3, 0]) {
    await p
      .getByTitle(/^(Settings|Налаштування|設定|Paramètres)$/)
      .first()
      .click()
    await el('dialog select').first().selectOption(String(language))
    await press('Escape')
    const search = el('[data-component-search]')
    for (const [query, type] of [
      ['AC voltage source', 'acv'],
      ['current source ac', 'aci'],
      ['operational amplifier', 'opamp'],
      ['Ground', 'ground'],
      ['Resistor', 'resistor'],
      ['AND gate', 'and'],
      ['D flip flop', 'dff'],
    ]) {
      await search.fill(query)
      await count('[data-kind="' + type + '"]', 1)
    }
    await press('Escape')
    assert.equal(await search.inputValue(), '')
    await press('Control+k')
    await el('dialog input').first().fill('AC current source')
    await el('#commands [role=option]').first().waitFor()
    await press('Escape')
  }
  console.log('English searches in all four languages passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
