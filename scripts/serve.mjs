import http from 'node:http'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import geo from '../desktop/region.cjs'
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
const proxy = process.argv.includes('--proxy')
const downloads = {
  complete: [
    'Complete project',
    'Electronic-Workbench-Complete.zip',
    'Windows x64, standalone HTML, examples and source code.',
  ],
  html: [
    'Standalone HTML',
    'index.html',
    'Download this file and open it locally in Chrome or Edge. All application assets are embedded.',
  ],
  windows: [
    'Windows 11 · x64',
    'Electronic-Workbench-Windows-x64.zip',
    'Extract the entire ZIP and launch Electronic Workbench.exe. The portable build is unsigned and has not been run on Windows.',
  ],
  offline: [
    'Offline browser edition',
    'Electronic-Workbench-Offline.zip',
    'Extract the ZIP and open index.html in a modern desktop browser. Everything runs locally.',
  ],
  source: [
    'Source and verification',
    'Electronic-Workbench-Source.zip',
    'TypeScript, Electron shell, automated tests, lockfile, examples and build instructions.',
  ],
}
for (const [name, entry] of Object.entries(downloads)) {
  if (!fs.existsSync('dist/' + entry[1])) {
    delete downloads[name]
    continue
  }
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream('dist/' + entry[1])) hash.update(chunk)
  entry.push(hash.digest('hex'))
}
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Downloads · Electronic Workbench</title>
<style>
*{box-sizing:border-box}body{font:15px/1.55 system-ui, sans-serif;background:#f5f8fc;color:#1b2b43;margin:0}main{max-width:880px;padding:40px 24px;margin:auto}header{display:flex;align-items:center;gap:12px}h1{font-size:24px;letter-spacing:-.8px;margin:0}header span{margin-left:auto;border-radius:6px;background:#e3edff;color:#2461d2;padding:4px 8px;font:600 13px monospace}h2{margin:0 0 5px;font-size:17px}p{margin:0;color:#556883}article{margin:16px 0;padding:23px;background:white;border:1px solid #dbe3f0;border-radius:13px;box-shadow:0 2px 4px #10255505;display:grid;grid-template-columns:1fr 170px;gap:10px 28px}a{font-weight:600;color:#205ecf;text-decoration:none}a:hover{text-decoration:underline}.button{border-radius:8px;text-align:center;padding:11px;color:white;background:#2464e6;align-self:center;font-size:14px}.button:hover{background:#1554bc;text-decoration:none}.button span{display:block;font-size:12px;font-weight:450}summary{color:#63738b;font-size:12px;cursor:pointer}details{grid-column:1/-1}code{word-break:break-all;font-size:12px}nav{margin:20px 0 28px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}small{font-size:13px;color:#62728a}svg{flex:none} @media(max-width:560px){article{grid-template-columns:1fr}h1{font-size:18px}main{padding:22px 14px}}
</style></head><body><main>
<header><svg width="34" height="34" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8" fill="#2563eb"/><path d="M5 17h5l3-10 6 18 3-10h5" stroke="white" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg><h1>Electronic Workbench</h1><span>v${version}</span></header>
<nav><p>Digital logic and analog circuits · 42 editable examples</p><a href="/">Open the workbench ↗</a></nav>
${Object.entries(downloads)
  .map(
    ([id, [title, file, desc, digest]]) =>
      `<article><div><h2>${title}</h2><p>${desc}</p></div><a class="button" download="${file}" href="/download/${id}">Download ${id === 'html' ? 'HTML' : 'ZIP'}<span>${(fs.statSync('dist/' + file).size / 1000000).toFixed(2)} MB</span></a><details><summary>SHA-256</summary><code>${digest}</code></details></article>`,
  )
  .join('')}
<nav><a href="/download/Analog-Validation.ewb" download>Analog-Validation.ewb</a><a href="/orbita">Explore the Orbita-8 computer</a><a href="/download/Orbita-8.ewb" download>Orbita-8.ewb</a><a href="/download/Engineering-Tests.ewb" download>Engineering-Tests.ewb</a><a href="/download/Gate-Variants.ewbs" download>Gate-Variants.ewbs</a><a href="/download/Workbench-Labs.ewb" download>Workbench-Labs.ewb</a><a href="/report">Read the update report</a><a href="/checksums">SHA-256 checksums</a></nav>
<small>This private download page is available while the workspace server is running. Save your copies locally. Use File → Save project to move work from the preview to the desktop app.</small> <small><a href="https://db-ip.com" rel="noreferrer">IP Geolocation by DB-IP</a></small>
</main></body></html>`
http
  .createServer((req, res) => {
    let path
    try {
      path = new URL(req.url, 'http://localhost').pathname
    } catch {
      res.writeHead(400)
      return res.end()
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (geo.restrictedRequest(req, proxy)) {
      const message = geo.notice(req.headers['accept-language'])
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(
        `<!doctype html><meta charset="utf-8"><title>Electronic Workbench</title><main style="max-width:460px;margin:15vh auto;font:17px/1.6 system-ui"><p>${message}</p><a href="https://db-ip.com" rel="noreferrer">IP Geolocation by DB-IP</a></main>`,
      )
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405)
      return res.end()
    }
    if (path === '/downloads' || path === '/downloads/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(page)
    }
    const example = [
      'Analog-Validation.ewb',
      'Workbench-Labs.ewb',
      'Engineering-Tests.ewb',
      'Gate-Variants.ewbs',
    ].find((file) => path === '/download/' + file)
    if (example) {
      const data = fs.readFileSync('examples/' + example)
      res.writeHead(200, {
        'Content-Disposition': 'attachment; filename="' + example + '"',
        'Content-Type': 'application/octet-stream',
        'Content-Length': data.length,
      })
      return res.end(data)
    }
    if (path === '/checksums' && fs.existsSync('dist/SHA256SUMS.txt')) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(fs.readFileSync('dist/SHA256SUMS.txt'))
    }
    if (path === '/report') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(fs.readFileSync('docs/RELEASE-' + version + '.md'))
    }
    if (path === '/download/Orbita-8.ewb' || path === '/orbita') {
      const source = fs.readFileSync('examples/Orbita-8.ewb', 'utf8')
      if (path === '/download/Orbita-8.ewb') {
        res.writeHead(200, {
          'Content-Disposition': 'attachment; filename="Orbita-8.ewb"',
          'Content-Type': 'application/octet-stream',
          'Content-Length': Buffer.byteLength(source),
        })
        return res.end(source)
      }
      const init =
        '<script>if(!localStorage.getItem("orbita8.current"))localStorage.setItem("orbita8.current",' +
        JSON.stringify(source) +
        ');if(!localStorage.getItem("orbita8.preferences"))localStorage.setItem("orbita8.preferences",JSON.stringify({lang:1,grid:true,dark:false,snap:true,sensitivity:1,step:10}));</script>'
      const html = fs
        .readFileSync('dist/index.html', 'utf8')
        .replaceAll('ewb.current', 'orbita8.current')
        .replaceAll('ewb.backup', 'orbita8.backup')
        .replaceAll('ewb.size', 'orbita8.size')
        .replaceAll('ewb.preferences', 'orbita8.preferences')
        .replace('<body>', () => '<body>' + init)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(html)
    }
    let file = 'index.html'
    if (path !== '/') {
      const id = path.match(/^\/download\/(windows|offline|source|html|complete)$/)?.[1]
      if (!id || !downloads[id]) {
        res.writeHead(404)
        return res.end()
      }
      file = downloads[id][1]
      res.setHeader('Content-Disposition', 'attachment; filename="' + file + '"')
      res.setHeader('Content-Type', id === 'html' ? 'text/html; charset=utf-8' : 'application/zip')
    } else res.setHeader('Content-Type', 'text/html; charset=utf-8')
    const size = fs.statSync('dist/' + file).size
    let start = 0,
      end = size - 1
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if (range) {
      start = Number(range[1])
      end = range[2] ? Math.min(end, Number(range[2])) : end
      if (start > end) {
        res.writeHead(416)
        return res.end()
      }
      res.statusCode = 206
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    }
    res.setHeader('Content-Length', end - start + 1)
    res.setHeader('Accept-Ranges', 'bytes')
    if (req.method === 'HEAD') return res.end()
    const f = fs.createReadStream('dist/' + file, { start, end })
    res.on('close', () => f.destroy())
    f.on('error', () => res.destroy())
    f.pipe(res)
  })
  .listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () =>
    console.log('Serving private preview and release page'),
  )
