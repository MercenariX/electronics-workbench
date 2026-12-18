import { launch, chooseCircuit } from './foundation.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { decodeProject } from './files.mjs'
const { page: p, browser, errors } = await launch(undefined, false, { freshTour: true })
const find = (s) => p.locator(s)
p.setDefaultTimeout(5000)
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: '.cache/' + name + '.png' })
}
try {
  assert.equal(await find('.branchFlyout:visible').count(), 0)
  assert.equal(await find('.canvas [data-terminal=input]').count(), 3)
  assert.equal(await find('.canvas [data-terminal=output]').count(), 2)
  assert.equal(await find('.canvas [data-id=A] rect:not([data-terminal-hit])').count(), 0)
  const terminals = await find('.canvas [data-terminal] path').evaluateAll((els) =>
    els.map((el) => el.getAttribute('d')),
  )
  assert.equal(terminals.filter((d) => d === 'M50 0H0').length, 3)
  assert.equal(terminals.filter((d) => d === 'M-50 0H0').length, 2)
  assert.equal(await find('.canvas [data-id=A] [data-pin=Y] circle.hit[r="11"]').count(), 1)
  assert.equal(await find('.canvas [data-id=Sum] [data-pin=A] circle.hit[r="11"]').count(), 1)
  assert.match(await find('.canvas [data-id=A] [data-terminal-value]').textContent(), /^[01]$/)
  const checkEscape = async () => {
    await find('[data-branch=drawDigital]').hover()
    await find('[data-kind=dff]').waitFor()
    await find('[data-branch=drawLogic]').hover()
    await find('[data-kind=and]').waitFor()
    assert.equal(await find('.branchFlyout:visible').count(), 1)
    await p.keyboard.press('Escape')
    assert.equal(await find('.branchFlyout:visible').count(), 0)
  }
  await find('.tourCard').waitFor()
  await checkEscape()
  assert.equal(await find('.tourCard:visible').count(), 1)
  await p.keyboard.press('Escape')
  await find('.tourCard').waitFor({ state: 'hidden' })
  await p.reload()
  assert.equal(await find('.tourCard:visible').count(), 0)
  await find('.canvas [data-id=A] [data-terminal-hit]').click({ position: { x: 22, y: 10 } })
  const selected = find('.canvas [data-id=A] rect[stroke-dasharray="5 4"]')
  await selected.waitFor()
  await checkEscape()
  assert.equal(await selected.count(), 1)
  const value = find('.canvas [data-id=A] [data-terminal-value]')
  const numeric = await value.textContent()
  const letters = p.getByRole('checkbox', { name: 'Show H/L' })
  await letters.check()
  assert.equal(await value.textContent(), numeric === '1' ? 'H' : 'L')
  await letters.uncheck()
  assert.equal(await value.textContent(), numeric)
  // Queue a hover and dismiss it in the same event turn, before the timer expires.
  await find('[data-branch=drawDigital]').evaluate(async (button) => {
    button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    await new Promise((resolve) => setTimeout(resolve, 140))
  })
  assert.equal(await find('.branchFlyout:visible').count(), 0)
  assert.equal(await find('.library [data-library=circuits]').count(), 0)
  assert.equal(
    await find('header nav button')
      .filter({ hasText: /^Components$/ })
      .count(),
    0,
  )
  assert.deepEqual(
    await find('.library [data-branch]').evaluateAll((buttons) => buttons.map((b) => b.dataset.branch)),
    [
      'drawPassive',
      'drawInputs',
      'drawOutputs',
      'drawIndicators',
      'drawActive',
      'drawBlocks',
      'drawLogic',
      'drawDigital',
      'drawHybrid',
      'drawNotes',
    ],
  )
  const circuits = find('[data-native-examples]')
  await circuits.press('ArrowDown')
  await find('[data-gallery=basicsGroup]:focus').waitFor()
  const list = await find('[data-contains]').evaluateAll((nodes) =>
    nodes.flatMap((el) => el.dataset.contains.split(' ')),
  )
  await p.keyboard.press('ArrowRight')
  await find('[data-native-example=dividerExample]:focus').waitFor()
  await p.keyboard.press('ArrowDown')
  await find('[data-native-example=resistorBank]:focus').waitFor()
  await shot('new-picker')
  assert.equal(new Set(list).size, 42)
  await p.keyboard.press('Escape')
  await find('[data-native-examples]:focus').waitFor()
  assert.equal(list.length, 42)
  let count = 1
  for (const id of list) {
    await chooseCircuit(p, id)
    assert.equal(await find('.tab').count(), ++count)
    assert.equal(await find('.branchFlyout:visible').count(), 0)
    await p.keyboard.press('F6')
    await find('.state').filter({ hasText: 'Tick 1' }).waitFor()
    assert.equal(await find('dialog[open]').count(), 0)
    if (id === 'ledExample' || id === 'mosSwitch') {
      // Read the LED glow, not unrelated analysis/current markers. Sample two
      // periods without tying the phase to the runner's initial sample index.
      const glow = find('[data-readings] circle[fill="#ff4526"]')
      const observed = new Set()
      for (let tick = 1; tick <= 8; tick++) {
        if (tick > 1) await p.keyboard.press('F6')
        await find('.state')
          .filter({ hasText: new RegExp('Tick ' + tick + '$') })
          .waitFor()
        observed.add(
          await glow.evaluateAll((xs) => xs.some((x) => Number(x.getAttribute('opacity')) > 0.5)),
        )
      }
      assert.deepEqual(observed, new Set([true, false]), id + ' LED must turn on and off')
    }
    if (
      id === 'jkExample' ||
      id === 'masterExample' ||
      id === 'mosSwitch' ||
      id === 'srExample' ||
      id === 'dividerExample'
    )
      await shot('example-' + id)
  }
  const [download] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')])
  const file = await readFile(await download.path())
  const doc = decodeProject(file.toString('utf8'))
  assert.equal(doc.sheets.length, list.length + 1)
  await find('input[type=file]').setInputFiles({
    name: 'Examples.ewb',
    mimeType: 'application/json',
    buffer: file,
  })
  await find('dialog .primary').click()
  await find('.state').filter({ hasText: 'Ready' }).waitFor()
  await find('.tab button[title="JK flip-flop"]').click()
  await p.keyboard.press('F5')
  await p.waitForFunction(() => document.querySelector('.state').innerText.includes('Tick 4'))
  await p.keyboard.press('F5')
  assert.match(await find('[data-id=Q].part').textContent(), /1$/)
  await shot('jk-reloaded')
  const tabCount = await find('.tab').count()
  await find('.labbar select').first().selectOption('analog')
  await find('.labwarn')
    .getByText(/No analog models in this circuit/)
    .waitFor()
  assert.equal(await find('.labwarn button').count(), 0)
  assert.equal(await find('.tab').count(), tabCount)
  await find('.tab button[title="Voltage divider"]').click()
  await p.keyboard.press('F6')
  await find('[data-readings]').waitFor()
  assert.match(await find('[data-readings]').textContent(), /2\.5 V/)
  assert.deepEqual(errors, [])
  console.log(
    'Component flyout, keyboard navigation, 42 runnable circuits, LED transitions, save and reopen, JK falling edge and retained Analog sheet passed',
  )
} catch (e) {
  await shot('example-failure')
  console.log(
    errors,
    await find('body')
      .innerText()
      .then((t) => t.slice(-550)),
  )
  throw e
} finally {
  await browser.close()
}
