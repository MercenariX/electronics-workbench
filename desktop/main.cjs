const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const page = path.join(__dirname, '../dist/index.html')
const filters = [{ name: 'Electronic Workbench', extensions: ['ewb', 'ewbs', 'json'] }]
app.setName('Electronic Workbench')
app.setPath('userData', path.join(app.getPath('appData'), 'Electronic Workbench'))
app.commandLine.appendSwitch('disable-background-networking')
app.whenReady().then(async () => {
  const { restrictedHost, notice } = require('./region.cjs')
  if (restrictedHost(app.getLocaleCountryCode(), require('node:os').networkInterfaces())) {
    await dialog.showMessageBox({
      type: 'info',
      title: 'Electronic Workbench',
      message: notice(app.getLocale()),
      detail: 'IP Geolocation by DB-IP · https://db-ip.com',
    })
    app.quit()
    return
  }
  Menu.setApplicationMenu(null)
  const win = new BrowserWindow({
    width: 1510,
    height: 960,
    minWidth: 900,
    minHeight: 610,
    show: false,
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.session.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_, done) => done({ cancel: true }),
  )
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false))
  const valid = (e) =>
    e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === pathToFileURL(page).href
  ipcMain.handle('load-project', async (e) => {
    if (!valid(e)) return
    const { filePaths, canceled } = await dialog.showOpenDialog(win, {
      filters,
      properties: ['openFile'],
    })
    if (canceled) return
    if ((await fs.stat(filePaths[0])).size > 10000000) throw Error('size')
    return fs.readFile(filePaths[0], 'utf8')
  })
  ipcMain.handle('save-project', async (e, name, data) => {
    if (
      !valid(e) ||
      typeof data !== 'string' ||
      data.length > 10000000 ||
      typeof name !== 'string' ||
      !/^[-\p{L}\p{N} _()]{1,90}\.ewbs?$/u.test(name)
    )
      throw Error('format')
    const ext = name.split('.').pop()
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: name,
      filters: [{ ...filters[0], extensions: [ext] }],
    })
    if (canceled) return false
    const dest = filePath.toLowerCase().endsWith('.' + ext) ? filePath : filePath + '.' + ext
    const tmp = dest + '.' + require('node:crypto').randomUUID() + '.tmp'
    await fs.writeFile(tmp, data, { flag: 'wx', flush: true })
    await fs.rename(tmp, dest)
    return true
  })
  win.once('ready-to-show', () => win.show())
  win.loadFile(page)
})
app.on('window-all-closed', () => app.quit())
