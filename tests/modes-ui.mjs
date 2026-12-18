import { autosaved } from './files.mjs'
import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5000)
const state = async (layout = false) => {
  const expected = await p.locator('.labbar select').first().inputValue()
  await p.waitForFunction(
    ({ expected, layout }) => {
      const raw = JSON.parse(localStorage.getItem('ewb.current') || 'null')
      const project = raw?.payload ?? raw
      const current = project?.sheets.find((s) => s.id === project.active)
      return (
        current &&
        project.active === 'main' &&
        (current.mode ?? 'digital') === expected &&
        !!current.layoutOpen === layout &&
        (!layout || current.layoutView?.z > 0)
      )
    },
    { expected, layout },
  )
  const d = await autosaved(p)
  return d.sheets.find((s) => s.id === d.active)
}
const mode = async (m) => p.locator('.labbar select').first().selectOption(m)
try {
  await p.locator('input[type=file]').setInputFiles('examples/Orbita-8.ewb')
  await p.locator('dialog .primary').click()
  await p.locator('[data-id=cpu]').click()
  const base = await state()
  assert.equal(await p.locator('.labbar select').count(), 2)
  assert.equal(await p.locator('.labbar option:disabled').count(), 0)
  assert.doesNotMatch(await p.locator('.labbar').innerText(), /EM fields|missing bodies|missing traces/i)
  for (const m of ['digital', 'analog', 'digital']) {
    await mode(m)
    const s = await state()
    assert.deepEqual(s.circuit, base.circuit)
    assert.deepEqual(s.view, base.view)
    assert.equal(s.id, base.id)
    assert.equal(await p.locator('.part').count(), base.circuit.parts.length)
    assert.equal(await p.locator('.wire').count(), base.circuit.wires.length)
    assert.equal(
      await p.locator('.inspector input[aria-label=Reference]').inputValue(),
      base.circuit.parts.find((q) => q.id === 'cpu').ref,
    )
    if (m === 'analog') {
      assert.match(await p.locator('.labwarn').innerText(), /No analog models/)
      assert.ok((await p.locator('.modelMarkers circle').count()) > 0)
    }
  }
  console.log(
    'Orbita-8 mode transitions preserve schematic, saved attributes, selection, connectivity and camera',
  )
  assert.equal(await p.locator("[data-layout]").count(),0)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
