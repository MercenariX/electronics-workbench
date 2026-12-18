import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
const { browser, page: p, errors } = await launch()
p.setDefaultTimeout(5000)
const shot = async (name) => {
  if (process.env.SHOTS) await p.screenshot({ path: '../checks03/' + name + '.png' })
}
const tab = (name) => p.locator('.tab').getByTitle(name, { exact: true }).click()
const audio = p.locator('dialog .audioMonitor')
const enabled = p.locator('[data-audio-enable]')
const play = p.locator('[data-play-sample]')
try {
  // Observe the real Web Audio output immediately before scheduling the buffer.
  await p.evaluate(() => {
    const original = AudioBufferSourceNode.prototype.start
    window.clips = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      const a = this.buffer.getChannelData(0)
      const edges = []
      for (let i = 1000; i < a.length - 1000; i++) if (a[i - 1] < 0 && a[i] >= 0) edges.push(i)
      window.clips.push({
        size: a.length,
        hz: (this.buffer.sampleRate * (edges.length - 1)) / (edges.at(-1) - edges[0]),
        peak: Math.max(...a.map(Math.abs)),
        state: this.context.state,
      })
      return original.apply(this, args)
    }
  })
  await p.locator('input[type=file]').setInputFiles('examples/Displays-and-Sound.ewb')
  await p.locator('dialog .primary').click()
  await p.locator('[data-digit=A]').waitFor()
  assert.equal(await p.locator('[data-lit="1"]').count(), 6)
  await p.locator('.part[data-id=B0]').click()
  await p.locator('[data-digit=B]').waitFor()
  await p.locator('[data-digit=B]').click()
  const brightness = p.getByLabel('Brightness', { exact: true })
  await brightness.fill('43')
  await brightness.press('Enter')
  assert.equal(await p.locator('[data-lit="1"]').first().getAttribute('opacity'), '0.43')
  await shot('display')
  console.log('Digital pin changes drive the visible seven-segment digit')
  for (const [i, [name, hz]] of [
    ['Speaker 440 Hz', 440],
    ['Passive buzzer', 973],
    ['Active buzzer', 2200],
  ].entries()) {
    await tab(name)
    await p.locator('[data-monitor]').click()
    if (!i) {
      assert.equal(await enabled.isChecked(), false)
      assert.ok(await play.isDisabled())
      await enabled.check()
      await audio.locator('input[type=range]').fill('35')
      assert.equal(await audio.locator('output').innerText(), '35%')
      const mute = audio.getByRole('button', { name: /Mute/ })
      await mute.click()
      assert.ok(await play.isDisabled())
      await mute.click()
      await play.click()
      await play.click()
      assert.equal(await p.evaluate(() => window.clips.length), 0)
    }
    if (!(await enabled.isChecked())) await enabled.check()
    await play.click()
    await p.waitForFunction(
      () =>
        ['playingAudio', 'soundLimit', 'soundProblem', 'noSound'].includes(
          document.querySelector('[data-audio-state]')?.dataset.audioState,
        ),
      null,
      { timeout: 18000 },
    )
    const output = (await p.evaluate(() => window.clips)).at(-1)
    assert.ok(output && Math.abs(output.hz - hz) < 0.5, JSON.stringify(output))
    assert.equal(output.state, 'running')
    assert.equal(output.size, 24000)
    assert.ok(output.peak > 0.001 && output.peak <= 0.120001)
    if (!i) {
      await shot('audio')
      await enabled.uncheck()
      assert.ok(await play.isDisabled())
    }
    await p.locator('[data-audio-state=playingAudio]').waitFor({ state: 'hidden' })
    await audio.getByRole('button', { name: 'Done' }).click()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Browser audio worker, cancel, volume, mute, Web Audio buffers and real-time completion passed',
    await p.evaluate(() => window.clips),
  )
} catch (e) {
  console.error(errors, await audio.allTextContents())
  await shot('audioError')
  throw e
} finally {
  await browser.close()
}
