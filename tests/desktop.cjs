// Noninteractive integration check. Use Electron's headless switches in CI only.
const { app, dialog } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const folder = path.resolve('.cache/desktop-test')
require('node:fs').mkdirSync(folder, { recursive: true })
app.setPath('appData', require('node:fs').mkdtempSync(path.join(folder, 'profile-')))
const project = path.join(folder, 'Схема 日本語 été.ewb')
app.on('browser-window-created', (_, window) => {
  window.webContents.once('did-finish-load', async () => {
    try {
      const evaluate = (script) => window.webContents.executeJavaScript(script)
      await new Promise((r) => setTimeout(r, 450))
      assert.equal(await evaluate('document.querySelectorAll(".part").length'), 14)
      assert.equal(await evaluate('typeof require'), 'undefined')
      assert.equal(await evaluate('typeof window.workbenchFiles.open'), 'function')
      await evaluate('document.querySelector(".tourCard button")?.click()')
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: project })
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [project] })
      await evaluate('document.querySelector("button[title^=Save]").click()')
      await new Promise((r) => setTimeout(r, 400))
      const data = await evaluate('workbenchFiles.open()')
      assert.equal(JSON.parse(data).sheets[0].circuit.parts.length, 14)
      assert.equal(await fs.readFile(project, 'utf8'), data)
      console.log('Electron window, isolated renderer, native file bridge and round trip passed')
      assert.equal(new URL(window.webContents.getURL()).protocol, 'file:')
      const waitFor = async (selector) => {
        for (let i = 0; i < 100; i++) {
          if (await evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')')) return
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
        throw Error(
          'Missing ' + selector + '\n' + (await evaluate('document.body.innerText.slice(-700)')),
        )
      }
      const click = async (selector) => {
        await waitFor(selector)
        await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()')
      }
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path.resolve('examples/Engineering-Tests.ewb')],
      })
      await click('header button[title^=Open]')
      await click('dialog .primary')
      await click('.tab button[title="RC filter"]')
      await click('header nav button:nth-child(4)')
      await click('[data-action=experiments]')
      await click('.expRun .primary')
      await waitFor('.expVerdict .testPass')
      assert.match(await evaluate('document.querySelector(".expVerdict").innerText'), /42/)
      console.log(
        'Local HTML opened Engineering-Tests.ewb and ran the embedded worker with 42 AC checks',
      )
      await click('dialog button[aria-label=Close]')
      await click('[data-native-examples]')
      await click('[data-gallery=basicsGroup]')
      await click('[data-native-example=resistorBank]')
      await click('.toolbar button[title^="Run simulation"]')
      await waitFor('[data-animation=running] [data-flow]')
      assert.equal(await evaluate('document.querySelector("[data-supply-current]").textContent'), '17.9 mA')
      assert.equal(await evaluate('document.querySelectorAll("iframe").length'), 0)
      const markers = 'document.querySelector("[data-flow]").style.strokeDashoffset'
      const before = await evaluate(markers)
      await new Promise((resolve) => setTimeout(resolve, 150))
      assert.notEqual(await evaluate(markers),before)
      assert.equal(await evaluate('document.querySelector(".labbar select").options.length'),2)
      console.log('Built-in resistor network ran offline with signed current and moving dots')
      await window.webContents.session.clearStorageData()
      app.quit()
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
require('../desktop/main.cjs')
setTimeout(() => app.exit(2), 25000).unref()
