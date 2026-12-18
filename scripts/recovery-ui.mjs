import { launch } from '../tests/foundation.mjs'
import assert from 'node:assert/strict'
import { autosaved } from '../tests/files.mjs'
const { page, browser, errors } = await launch(process.argv[2])
try {
  await page.locator('input[type=file]').setInputFiles('.cache/chain.ewb')
  await page.locator('dialog .primary').click()
  await page.locator('.canvas [data-id=U0]').waitFor()
  await page.waitForFunction(() => (localStorage.getItem('ewb.current')?.length ?? 0) > 1e6)
  const sample = async (i) =>
    page.evaluate(async (i) => {
      const old = localStorage.getItem('ewb.current'),
        canvas = document.querySelector('.canvas')
      const b = canvas.getBoundingClientRect()
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          clientX: b.x + b.width / 2,
          clientY: b.y + b.height / 2,
          deltaY: i % 2 ? -120 : 120,
        }),
      )
      const start = performance.now()
      let previous = start,
        max = 0
      while (true) {
        await new Promise(requestAnimationFrame)
        const now = performance.now()
        if (now - start > 200) max = Math.max(max, now - previous)
        previous = now
        if (localStorage.getItem('ewb.current') !== old) return +max.toFixed(2)
        if (now - start > 12000) throw Error('no valid auto-recovery file')
      }
    }, i)
  const frames = []
  for (let i = 0; i < 5; i++) frames.push(await sample(i))
  const state = await autosaved(page)
  assert.equal(state.sheets[0].circuit.wires.length, 20000)
  assert.equal(state.defs.length, 3)
  assert.ok(await page.evaluate(() => localStorage.getItem('ewb.backup')?.length > 1e6))
  console.log(
    JSON.stringify({ largestFrameGapMs: frames, median: [...frames].sort((a, b) => a - b)[2] }),
  )
  // End a navigation before the debounce expires, then verify the last view
  // and the prior recovery copy remain independently readable.
  const previousView = state.sheets[0].view
  await page.locator('.canvas').evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect()
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        clientX: rect.x + 50,
        clientY: rect.y + 50,
        deltaY: 180,
      }),
    )
  })
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
  )
  await page.reload()
  await page.waitForFunction(
    () =>
      document.querySelector('.canvas [data-id]') && localStorage.getItem('ewb.current')?.length > 1e6,
  )
  const reloaded = await autosaved(page)
  assert.notDeepEqual(reloaded.sheets[0].view, previousView)
  assert.equal(reloaded.sheets[0].circuit.parts.length, 10400)
  assert.equal(reloaded.sheets[0].circuit.wires.length, 20000)
  console.log('Page exit during debounce restored the latest view with all wires and components')
  if (!process.argv[2]) {
    const openMarks = async (name) => {
      await page.locator('header nav button').first().click()
      await page.locator('[data-action=checkpoints]').click()
      await page.locator('.checkpointAdd input').fill(name)
      await page.locator('.checkpointAdd button').click()
    }
    await openMarks('Cancel this')
    await page.locator('dialog progress').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.checkpointAdd').waitFor({ state: 'detached' })
    await openMarks('Keep this')
    await page.locator('.diffGrid').waitFor()
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => localStorage.getItem('ewb.current')?.includes('Keep this'))
    const stored = await autosaved(page)
    assert.equal(stored.checkpoints.length, 1)
    assert.equal(stored.checkpoints[0].name, 'Keep this')
    assert.equal(stored.checkpoints[0].state.sheets[0].circuit.wires.length, 20000)
    console.log(
      'Closed a pending checkpoint without committing it, then saved and reopened one full-size snapshot',
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
