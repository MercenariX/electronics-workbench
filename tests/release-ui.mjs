import { launch } from './foundation.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const {
  page: p,
  browser,
  errors,
} = await launch(process.env.RELEASE_HTML, process.env.TEST_FILE_URL === '1')
p.setDefaultTimeout(9000)
const el = (s) => p.locator(s)
const press = (k) => p.keyboard.press(k)
const shot = async (n) => {
  if (process.env.SHOTS) {
    await mkdir('.cache/screenshots', { recursive: true })
    await p.screenshot({ path: '.cache/screenshots/' + n + '.png' })
  }
}
try {
  await el('input[type=file]').setInputFiles('examples/Engineering-Tests.ewb')
  await el('dialog .primary').click()
  await el('.tab button[title="NAND models"]').waitFor()
  assert.equal(await el('.tab').count(), 5)
  await el('.part[data-id=U1]').dblclick()
  await el('.focusedRegion').waitFor()
  await el('.part[data-id=Q3]').waitFor()
  await shot('release-region')
  await press('Alt+ArrowLeft')
  await el('.part[data-id=U1]').waitFor()
  let count = 0
  for (const [name, cases] of [
    ['NAND models', [4]],
    ['Full Adder', [16]],
    ['Counter', [624]],
    ['RC filter', [42, 55]],
    ['Divider', [27]],
  ]) {
    await el('.tab button[title="' + name + '"]').click()
    await press('Control+k')
    await el('[role=combobox]').fill('testbench')
    await press('Enter')
    await el('.experimentHead select').waitFor()
    for (const [i, n] of cases.entries()) {
      if (i) await el('.experimentHead select').selectOption({ index: i })
      await p.getByRole('button', { name: 'Run experiment', exact: true }).click()
      await el('.expVerdict .testPass').waitFor()
      const results = await el('.expVerdict span').allInnerTexts()
      assert.equal(+results[1].split('·').at(-1), n)
      count += n
      await shot('release-' + name.split(' ')[0] + i)
    }
    await press('Escape')
  }
  assert.equal(count, 768)
  assert.deepEqual(errors, [])
  console.log('All 768 checks ran from the offline release UI, including navigation to the CMOS region')
} catch (e) {
  console.log(errors, (await el('body').innerText()).slice(-900))
  await shot('release-error')
  throw e
} finally {
  await browser.close()
}
