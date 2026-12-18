import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { page: p, browser, errors } = await launch(undefined, false, { freshTour: true })
p.setDefaultTimeout(5200)
const find = (s) => p.locator(s),
  press = (k) => p.keyboard.press(k)
const shot = async (k) => {
  if (process.env.SHOTS) await p.screenshot({ path: '.cache/' + k + '.png' })
}
try {
  await find('.tourCard').waitFor()
  assert.equal(await find('[data-branch=objects]').count(), 0)
  assert.equal(await find('.labbar select:first-of-type option').count(), 2)
  await shot('intro')
  await find('.tourCard .primary').click()
  assert.equal(await find('.tourCard small').textContent(), '2 / 6')
  assert.match(await find('.tourCard p').innerText(), /Press W.*Shift-click/)
  await find('.tourCard').getByRole('button', { name: 'Back', exact: true }).click()
  assert.equal(await find('.tourCard small').textContent(), '1 / 6')
  for (let i = 1; i <= 6; i++) {
    assert.equal(await find('.tourCard small').textContent(), i + ' / 6')
    if (i === 4) assert.match(await find('.tourCard p').innerText(), /F5.*F6.*slider/)
    if (i === 5) assert.match(await find('.tourCard p').innerText(), /Circuits → Basics → Resistor network/)
    await find('.tourCard .primary').click()
  }
  await find('.tourCard').waitFor({ state: 'hidden' })
  await p.reload()
  await find('header').waitFor()
  assert.equal(await find('.tourCard').count(), 0)
  await p.locator('header nav').getByRole('button', { name: 'Help', exact: true }).click()
  await find('[data-action=tour]').click()
  await find('.tourCard').getByRole('button', { name: 'Skip tour', exact: true }).click()
  assert.equal(await find('.tourCard').count(), 0)
  await press('F1')
  await find('.guideBody article').waitFor()
  assert.ok((await find('.guideTopics button').count()) > 120)
  await find('.guideTools input').fill('17.9 mA')
  await find('.guideTopics button').first().click()
  assert.match(await find('.guideBody article').textContent(), /100 Ω/)
  await shot('guide')
  await find('.guideTools input').fill('Resistor · resistor')
  await find('.guideTopics button').first().click()
  assert.match(await find('.guideBody article').textContent(), /1000 Ω/)
  await find('.guideTools button').click()
  await find('.tourCard button').first().click()
  await p.locator('header nav button').filter({ hasText: 'Options' }).click()
  await find('[data-option=shortcuts]').click()
  const key = find('[data-key-action=addResistor]')
  assert.equal(await key.inputValue(), 'Shift+R')
  await key.press('Control+s')
  assert.equal(await key.inputValue(), 'Shift+R')
  await key.press('Shift+Q')
  assert.equal(await key.inputValue(), 'Shift+Q')
  await press('Escape')
  await p.reload()
  await find('header').waitFor()
  await press('Control+t')
  await find('.canvas .part').waitFor({ state: 'detached' })
  await press('Shift+Q')
  await find('.canvas').click({ position: { x: 320, y: 270 } })
  await find('.part').waitFor()
  assert.match(await find('.part > title').textContent(), /Resistor/)
  assert.equal(await find('[data-model-tools]').count(), 0)
  assert.deepEqual(await find('[data-appearance=local] option').allTextContents(), [
    'Rectangle',
    'Zigzag',
  ])
  await press('c')
  await find('.canvas').click({ position: { x: 520, y: 270 } })
  assert.equal(await find('.part').count(), 2)
  await press('Shift+v')
  await find('.canvas').click({ position: { x: 260, y: 390 } })
  assert.equal(await find('.part').count(), 3)
  assert.equal(await find('[data-appearance=local],[data-model-tools]').count(), 0)
  const selector = find('[data-supply-mode]')
  assert.equal(await selector.inputValue(), 'dcv')
  for (const mode of ['acv', 'aci', 'dci', 'dcv']) {
    await selector.selectOption(mode)
    assert.equal(await selector.inputValue(), mode)
    assert.equal(await find('.part').count(), 3)
  }
  await find('.library input').fill('Power supply')
  assert.equal(await find('.library [data-kind]').count(), 1)
  assert.match(
    await find('.library [data-kind]').getAttribute('title'),
    /Power supply.*Shift\+V/,
  )
  await find('.library input').fill('AC voltage source')
  assert.match(await find('[data-kind=acv]').getAttribute('title'), /2 terminals.*Shift\+A/)
  assert.equal(await find('[data-kind=acRail]').count(), 1)
  assert.equal(
    await p.locator('header nav').getByRole('button', { name: 'Components', exact: true }).count(),
    0,
  )
  const search = find('[data-component-search]')
  await press('Control+Alt+k')
  await find('[data-component-search]:focus').waitFor()
  await search.fill('resistor')
  assert.match(await find('.library [data-kind=resistor]').getAttribute('title'), /Shift\+Q/)
  assert.equal(await find('dialog[open]').count(), 0)
  await search.fill('voltage rail')
  await press('Enter')
  await find('.canvas').click({ position: { x: 420, y: 390 } })
  assert.equal(await find('.part').count(), 4)
  await press('Control+k')
  await p.getByRole('heading', { name: 'Command palette' }).waitFor()
  await press('Escape')
  assert.deepEqual(errors, [])
  console.log(
    'Six-step tour, replay, guide and component search, key conflicts, remapping, placement, relevant styles and primitive controls passed',
  )
} finally {
  if (errors.length) console.log(errors.slice(0, 2))
  await browser.close()
}
