import { launch, chooseCircuit } from './foundation.mjs'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { tsImport } from 'tsx/esm/api'
const { page: p, browser, errors } = await launch()
p.setDefaultTimeout(5000)
const find = (s) => p.locator(s)
const menu = p.locator('header nav button').filter({ hasText: 'Options' })
const setOption = async (name) => {
  await menu.click()
  await find('[data-option=' + name + ']').click()
  await p.keyboard.press('Escape')
}
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: '.cache/' + name + '.png' })
}
const load = async (id) => {

  await chooseCircuit(p, id)
}
try {
  await menu.click()
  assert.equal(await find('[data-option]').count(), 17)
  await shot('options-menu')
  if ((await find('[data-option=whitePaper]').getAttribute('aria-checked')) === 'true')
    await find('[data-option=whitePaper]').click()
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'black')
  await find('[data-option=euroRes]').click()
  await p.keyboard.press('Escape')
  await load('resistorBank')
  assert.equal(await find('[data-flow]').count(), 0)
  assert.equal(await find('.wire path:nth-child(2)').first().getAttribute('stroke'), '#808080')
  await p.keyboard.press('F5')
  await find('[data-animation=running]').waitFor()
  const current = find('[data-supply-current=V1]')
  assert.equal(await current.innerText().catch(() => current.textContent()), '17.9 mA')
  const marker = find('[data-trace] path[data-flow]').first()
  const offset = () => marker.evaluate((el) => el.style.strokeDashoffset)
  const x = await offset()
  await p.waitForTimeout(120)
  assert.notEqual(await offset(), x)
  const traceSummary = await find('[data-trace]').evaluateAll((traces) =>
    traces.map((trace) => ({
      volts: Number(trace.dataset.volts),
      current: Number(trace.dataset.wireCurrent),
      stroke: trace.firstElementChild.getAttribute('stroke'),
      marker: trace.querySelector('[data-flow]')?.getAttribute('stroke'),
    })),
  )
  assert.ok(
    traceSummary.some(
      ({ volts, current, stroke, marker }) =>
        Math.abs(volts) < 1e-8 &&
        Math.abs(current) > 1e-5 &&
        stroke !== '#808080' &&
        marker === '#ffdf43',
    ),
  )
  assert.ok(
    traceSummary.some(
      ({ volts, current, stroke, marker }) =>
        Math.abs(volts) > 1 &&
        (!Number.isFinite(current) || Math.abs(current) < 1e-9) &&
        stroke === '#808080' &&
        marker == null,
    ),
  )
  const rgb = (stroke) => stroke.match(/\d+/g).map(Number)
  assert.ok(
    traceSummary.some(({ current, stroke }) => {
      return current > 1e-5 && stroke === '#42ff72'
    }),
  )
  assert.equal(await marker.getAttribute('stroke'), '#ffdf43')
  assert.equal(await marker.getAttribute('stroke-linecap'), 'round')
  const flowRates = await p.evaluate(async () => {
    const waitFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const live = ['R1', 'R2'].map((id) => document.querySelector('[data-flow="part:' + id + '"]'))
    const measure = () => live.map((x) => Number(x.style.strokeDashoffset.replace(/px$/, '')))
    const increments = [0, 0]
    let last = measure()
    for (let i = 0; i < 7; i++) {
      await waitFrame()
      const now = measure()
      now.forEach((pos, j) => {
        const step = ((((pos - last[j] + 13) % 26) + 26) % 26) - 13
        increments[j] += step
      })
      last = now
    }
    return { amps: live.map((x) => Number(x.dataset.amps)), movement: increments }
  })
  assert.ok(Math.abs(flowRates.amps[0]) > Math.abs(flowRates.amps[1]))
  assert.ok(Math.abs(flowRates.movement[0]) > Math.abs(flowRates.movement[1]))
  assert.deepEqual(
    flowRates.movement.map(Math.sign),
    flowRates.amps.map((amp) => -Math.sign(amp)),
  )
  assert.equal(await find('[data-flow="part:S3"]').count(), 0)
  assert.equal(await find('[data-flow="part:S1"]').count(), 1)
  await shot('network')
  await p.keyboard.press('F5')
  await find('[data-animation=paused]').waitFor()
  const y = await offset()
  await p.waitForTimeout(100)
  assert.equal(await offset(), y)
  await setOption('conventional')
  assert.equal(await find('[data-animation]').getAttribute('data-motion'), '-1')
  await setOption('showCurrent')
  assert.equal(await find('[data-flow]').count(), 0)
  await setOption('showPower')
  await find('[data-power]').first().waitFor()
  await setOption('showVoltage')
  await setOption('showCurrent')
  await setOption('conventional')
  await setOption('editingLocked')
  assert.equal(await find('.workspace').evaluate((el) => el.inert), true)
  await setOption('editingLocked')
  await find('.part[data-id=S3]').click()
  await find('[data-flow="part:S3"]').waitFor({ state: 'attached' })
  assert.notEqual(await current.textContent(), '17.9 mA')
  await p.keyboard.press('Shift+F5')
  assert.equal(await find('[data-animation]').count(), 0)
  await load('rcExample')
  let red = false,
    green = false
  const colors = new Set(),
    signs = new Set()
  for (let i = 0; i < 16; i++) {
    await p.keyboard.press('F6')
    const line = find('[data-trace]').first()
    const stroke = await line.locator('path').first().getAttribute('stroke')
    colors.add(stroke)
    const v = Number(await line.getAttribute('data-volts'))
    const [r, g] = rgb(stroke)
    red ||= v < -0.1 && r - g > 55
    green ||= v > 0.1 && g - r > 55
    const a = Number(await line.locator('path[data-amps]').getAttribute('data-amps'))
    signs.add(Math.sign(v) + ',' + Math.sign(a))
  }
  assert.ok(
    colors.size > 1 &&
      red &&
      green &&
      signs.has('1,1') &&
      signs.has('-1,-1') &&
      (signs.has('1,-1') || signs.has('-1,1')),
    [...signs],
  )
  await p.keyboard.press('F5')
  const speed = p.getByLabel('Current Speed', { exact: true })
  await speed.fill('0')
  await p.waitForTimeout(80)
  assert.equal(await find('[data-animation]').getAttribute('data-motion'), '0')
  await speed.fill('2')
  await p.getByLabel('Simulation Speed', { exact: true }).fill('1')
  await shot('ac-flow')
  await setOption('showVoltage')
  // Follow the same AC wire across reversals. Measure the actual SVG motion
  // independently of data-rate, and unwrap the 26 px repeating marker pattern.
  const ac = await p.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const wire = document.querySelector('[data-trace]').dataset.trace
    const seen = { forward: 0, reverse: 0, reversals: 0 }
    let last = null
    const until = performance.now() + 6500
    while (performance.now() < until) {
      await frame()
      const g = document.querySelector('[data-trace="' + wire + '"]')
      const marker = g?.querySelector('[data-flow]')
      if (!marker) {
        last = null
        continue
      }
      const sign = Math.sign(Number(g.dataset.wireCurrent))
      const pos = parseFloat(marker.style.strokeDashoffset)
      const color = g.querySelector('[data-wire-color=current]')?.getAttribute('stroke')
      if (color !== (sign > 0 ? '#42ff72' : '#ff354b') || marker.getAttribute('stroke') !== '#ffdf43')
        throw Error('Incorrect AC wire or dot color ' + color + ' for sign ' + sign)
      if (last && last.sign !== sign) ++seen.reversals
      if (last && last.sign === sign) {
        const dx = ((((pos - last.pos + 13) % 26) + 26) % 26) - 13
        if (Math.abs(dx) > 1e-5) {
          if (Math.sign(dx) !== -sign) throw Error('Markers travel against the measured current')
          ++seen[sign > 0 ? 'forward' : 'reverse']
        }
      }
      last = { sign, pos }
      if (seen.forward >= 3 && seen.reverse >= 3 && seen.reversals >= 2) break
    }
    return seen
  })
  assert.ok(ac.forward >= 3 && ac.reverse >= 3 && ac.reversals >= 2, JSON.stringify(ac))
  console.log('Live AC wire color and motion', ac)
  await p.keyboard.press('Shift+F5')

  await chooseCircuit(p, 'dExample')
  await p.keyboard.press('F6')
  assert.equal(await find('[data-flow]').count(), 0)
  assert.equal(await find('[data-trace]').count(), 0)
  const { geometry, part, project, sheet, wire, wireSegmentKey } = await tsImport(
    '../src/core/model.ts',
    import.meta.url,
  )
  const { serialize } = await tsImport('../src/core/packages.ts', import.meta.url)
  const p1 = (type, id, x, y, params) => ({ ...part(type, { x, y }, id), id, params })
  const parts = [
    p1('voltageRail', 'PLUS5', -290, -85, { dc: 5 }),
    p1('voltageRail', 'MINUS5', -290, 85, { dc: -5 }),
    p1('resistor', 'Rplus', 0, -85, { resistance: 1000 }),
    p1('resistor', 'Rminus', 0, 85, { resistance: 2000 }),
    p1('resistor', 'OPEN', 0, 220, { resistance: 1000 }),
    { ...p1('junction', 'REF', 135, 0), domain: 'analog' },
    p1('ground', 'GND', 270, 0),
  ]
  const link = (id, a, ap, b, bp, via) => ({
    ...wire({ id: a, pin: ap }, { id: b, pin: bp }, via),
    id,
  })
  const wires = [
    link('P5', 'Rplus', 'P', 'PLUS5', 'P'),
    // Deliberately reverse stored wire endpoints and use a segmented path.
    link('N5', 'Rminus', 'P', 'MINUS5', 'P', [
      { x: -125, y: 85 },
      { x: -125, y: 135 },
      { x: -230, y: 135 },
    ]),
    link('RPG', 'Rplus', 'N', 'REF', 'J'),
    link('RNG', 'Rminus', 'N', 'REF', 'J'),
    link('REFG', 'REF', 'J', 'GND', 'G'),
    link('OPEN5', 'Rplus', 'P', 'OPEN', 'P', [
      { x: -100, y: -85 },
      { x: -100, y: 220 },
    ]),
  ]
  const demo = { ...sheet('Ground-reference polarity', { parts, wires }), mode: 'analog' }
  const n5route = geometry(demo.circuit, new Map()).routes.get('N5')
  wires[1].readouts = {
    [wireSegmentKey(n5route[0], n5route[1])]: { voltage: true },
    [wireSegmentKey(n5route[1], n5route[2])]: { current: true },
  }
  const fixture = serialize(project('Ground-reference polarity', demo))
  if (process.env.FLOW_PROJECT) await writeFile(process.env.FLOW_PROJECT, fixture)
  await find('input[type=file]').setInputFiles({
    name: 'ground-reference.ewb',
    mimeType: 'application/json',
    buffer: Buffer.from(fixture),
  })
  await find('dialog .primary').click()
  const annotations = find('[data-wire-readout=N5]')
  assert.deepEqual(await annotations.allTextContents(), ['V: —', 'I: —'])
  await p.keyboard.press('1')
  await p.keyboard.press('F6')
  assert.deepEqual(await annotations.allTextContents(), ['V: -5 V', 'I: 2.5 mA'])
  await p.waitForTimeout(50)
  assert.deepEqual(await annotations.allTextContents(), ['V: -5 V', 'I: 2.5 mA'])
  const trace = (id) => find('[data-trace="' + id + '"]')
  const P5 = trace('P5'),
    N5 = trace('N5'),
    neutral = trace('REFG')
  assert.ok(Number(await P5.getAttribute('data-volts')) > 4.99)
  assert.ok(Number(await N5.getAttribute('data-volts')) < -4.99)
  assert.equal(Number(await neutral.getAttribute('data-volts')), 0)
  assert.ok(Math.abs(Number(await neutral.getAttribute('data-wire-current'))) > 0.001)
  assert.notEqual(await neutral.locator('path').first().getAttribute('stroke'), '#808080')
  assert.equal(await P5.locator('path').first().getAttribute('stroke'), '#ff354b')
  assert.equal(await N5.locator('path').first().getAttribute('stroke'), '#42ff72')
  assert.equal(await P5.locator('path').first().getAttribute('data-wire-color'), 'current')
  const open = trace('OPEN5')
  assert.ok(Number(await open.getAttribute('data-volts')) > 4.99)
  assert.equal(await open.locator('path').first().getAttribute('stroke'), '#808080')
  assert.equal(await open.locator('[data-flow]').count(), 0)
  const reversed = N5.locator('[data-flow]')
  assert.ok(Number(await reversed.getAttribute('data-amps')) > 0)
  assert.match(await reversed.getAttribute('d'), /^M-60,? 85|^M-60 85/)
  if (process.env.FLOW_SCREENSHOT) await p.screenshot({ path: process.env.FLOW_SCREENSHOT })
  await p.keyboard.press('Shift+F5')
  assert.deepEqual(await annotations.allTextContents(), ['V: —', 'I: —'])
  assert.deepEqual(errors, [])
  console.log(
    '17.9 mA, open branch, switch, motion, pause, stop, separate speeds, signed-current colors, independent voltage overlay, RC phase and display options passed',
  )
} finally {
  await browser.close()
}
