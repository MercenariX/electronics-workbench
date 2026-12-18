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
const loose = () => el('[data-loose-end]').count()
const contacts = () => el('[data-placement-contact]').count()
const edges = (c, id) => c.wires.filter((w) => w.a.id === id || w.b.id === id)
const byType = (c, t) => c.parts.find((p) => p.type === t)
try {
  await fresh()
  await wire([-290, 0], [-140, 0])
  await wire([130, 0], [270, 0])
  assert.equal(await loose(), 4)
  await choose('resistor')
  let seen
  await drag([-137, 3], [133, -3], async () => {
    seen = await contacts()
  })
  const { c, bytes } = await save()
  const r = byType(c, 'resistor')
  assert.equal(edges(c, r.id).length, 2, 'both resistor pins must be wired on first placement')
  assert.equal(seen, 2)
  assert.equal(await loose(), 2)
  assert.equal(r.leadSpan, 270)
  assert.ok(c.parts.filter((p) => p.type === 'junction').every((p) => p.domain === 'analog'))
  await press('Control+z')
  assert.equal(await loose(), 4)
  await press('Control+y')
  assert.equal(await loose(), 2)
  await el('input[type=file]').setInputFiles({
    name: 'connections.ewb',
    mimeType: 'application/json',
    buffer: bytes,
  })
  await el('dialog .primary').click()
  await el('.canvas [data-id="' + r.id + '"]').waitFor()
  assert.deepEqual((await save()).c.wires, c.wires)
  console.log('W + first placement connects both ends, preview, undo, redo and reload passed')
  const add = async (type, x, y) => {
    await choose(type)
    await click(x, y)
  }
  const idle = async () => {
    await move(90, 160)
    assert.equal(await el('.wire-preview').count(), 0)
  }

  await fresh()
  await add('input', -240, 0)
  await add('resistor', 0, 0)
  await add('ground', 200, 0)
  await drag([-190, 0], [-60, 0])
  await idle()
  assert.equal(await el('.canvas .wire').count(), 1)
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await click(60, 0)
  await click(200, 0)
  await idle()
  const io = await save()
  assert.equal(byType(io.c, 'input').domain, 'analog')
  assert.equal(io.c.wires.length, 2)
  await click(-240, 0)
  await press('F5')
  await el('[data-animation=running]').waitFor()
  const actual = await el('[data-trace]').evaluateAll((xs) =>
    xs.map((e) => Number(e.dataset.wireCurrent)),
  )
  assert.equal(actual.length, 2)
  assert.ok(
    actual.every((i) => Math.abs(i - 0.005) < 1e-6),
    JSON.stringify(actual),
  )
  await press('Shift+F5')
  await press('Control+z')
  await click(-240, 0)
  const re = await save()
  await el('input[type=file]').setInputFiles({
    name: 'input.ewb',
    mimeType: 'application/json',
    buffer: re.bytes,
  })
  await el('dialog .primary').click()
  await el('[data-id="' + byType(re.c, 'input').id + '"]').waitFor()
  await press('F6')
  await el('[data-trace]').first().waitFor({ state: 'attached' })
  await press('Shift+F5')
  console.log(
    'Input to resistor, click-to-ground, analog mode, switched current and save/reload passed',
    actual,
  )
  await fresh()
  await wire([-240, 20], [240, 20])
  await add('resistor', 0, 20)
  const s = (await save()).c
  assert.equal(s.wires.length, 2)
  assert.equal(edges(s, byType(s, 'resistor').id).length, 2)
  await add('input', -240, 20)
  await add('ground', 240, 20)
  assert.equal(await loose(), 0)
  await press('F6')
  await el('[data-trace]').first().waitFor({ state: 'attached' })
  await press('Shift+F5')
  await click(-290, 20)
  await press('F6')
  await el('[data-trace]').first().waitFor({ state: 'attached' })
  const flow = await el('[data-trace]').evaluateAll((xs) => xs.map((e) => Number(e.dataset.wireCurrent)))
  assert.ok(flow.length === 2 && flow.every((i) => Math.abs(i - 0.005) < 1e-6), JSON.stringify(flow))
  await press('Shift+F5')
  console.log('Wire first, click to insert resistor in series and add Input and Ground directly passed')
  await fresh()
  await add('input', -240, 10)
  await add('resistor', 0, 10)
  await wire([-190, 10], [-135, 10])
  await drag([-135, 10], [-60, 10])
  await idle()
  assert.equal(await loose(), 0)
  assert.equal((await save()).c.wires.length, 1)
  await click(60, 10)
  await click(145, 100)
  await idle()
  assert.equal(await loose(), 1)
  await add('ground', 235, 150)
  await click(145, 100)
  await click(235, 150)
  await idle()
  assert.equal(await loose(), 0)
  console.log('Unselected hollow endpoint drag and click connections passed')
  await fresh()
  await add('and', -180, 0)
  await add('resistor', 120, 0)
  await drag([-120, 0], [60, 0])
  await idle()
  assert.equal(await el('.canvas .wire').count(), 0)
  assert.match(await el('.toast').innerText(), /Cannot join/)
  await click(-120, 0)
  await press('Escape')
  await idle()
  console.log('Incompatible terminals stop immediately and Escape cancels')
  await fresh()
  await add('input', -230, -130)
  await add('output', 210, -130)
  await drag([-180, -130], [160, -130])
  await add('input', -230, 0)
  await add('resistor', 0, 0)
  await press('w')
  await click(-180, 0)
  await p.keyboard.down('Shift')
  await click(-120, 40)
  await p.keyboard.up('Shift')
  await click(-60, 0)
  await idle()
  await press('Escape')
  const together = (await save()).c
  assert.equal(together.wires.length, 2)
  assert.equal(together.wires[1].via.length, 1)
  assert.equal(together.parts.filter(part => part.type === 'input' && part.domain === 'analog').length, 1)
  assert.equal(await el('.labbar select').first().inputValue(), 'analog')
  await click(60, 0)
  await move(170, 95)
  await p.mouse.click(...(await xy(170, 95)), { button: 'right' })
  await idle()
  assert.equal((await save()).c.wires.length, 2)
  console.log('Mixed worksheet: W and Shift-click, single-bit adaptation, right-click cancel passed')
  await fresh()
  await p.getByTitle('Settings', { exact: true }).click()
  await el('dialog select').first().selectOption('1')
  await press('Escape')
  assert.match(await el('.library [data-branch=drawInputs]').innerText(), /Входи, виходи та джерела/i)
  assert.match(await el('.library [data-branch=drawOutputs]').innerText(), /Вимірювальні прилади/i)
  await add('input', -230, 0)
  await add('resistor', 0, 0)
  await wire([60, 0], [200, 0])
  assert.equal(await loose(), 1)
  await click(-180, 0)
  await click(-60, 0)
  await idle()
  await add('ground', 200, 0)
  await click(-230, 0)
  await press('F6')
  await el('[data-trace]').first().waitFor({ state: 'attached' })
  const out = await el('[data-trace]').evaluateAll((xs) => xs.map((e) => Number(e.dataset.wireCurrent)))
  assert.ok(out.length === 2 && out.every((i) => Math.abs(i - 0.005) < 1e-6), JSON.stringify(out))
  await press('Shift+F5')
  assert.equal(await loose(), 0)
  console.log('Ukrainian Input → R with existing loose right side → Ground passed', out)
  await fresh()
  await wire([0, -170], [0, 180])
  const resistor = await openTile(p, 'resistor')
  const [x, y] = await xy(0, 0)
  const box = await el('.canvas').boundingBox()
  await resistor.dragTo(el('.canvas'), { targetPosition: { x: x - box.x, y: y - box.y } })
  const vertical = (await save()).c
  assert.equal(byType(vertical, 'resistor').turn % 2, 1)
  assert.equal(edges(vertical, byType(vertical, 'resistor').id).length, 2)
  await add('output', 220, 120)
  await drag([0, 120], [170, 120])
  await idle()
  const tap = (await save()).c
  assert.equal(byType(tap, 'output').domain, 'analog')
  assert.equal(tap.wires.length, 4)
  console.log('Library drop in vertical conductor and drag a branch to Output passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
