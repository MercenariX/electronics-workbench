import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
const createWorker = (file) =>
  build({
    entryPoints: ['src/simulation/' + file + '.ts'],
    bundle: true,
    minify: true,
    write: false,
    target: 'chrome115',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
const [audioWorker, experimentWorker] = await Promise.all(
  ['audioWorker', 'experimentWorker'].map(createWorker),
)
const manuals = await Promise.all(
  [
    'docs/GUIDE.md',
    'README.md',
    'docs/LIBRARY-AUDIT.md',
    'docs/PHYSICS.md',
    'docs/FORMAT.md',
    'docs/ACCESS.md',
  ].map((file) => readFile(file, 'utf8')),
)
const bundle = await build({
  entryPoints: ['src/index.tsx'],
  bundle: true,
  write: false,
  minify: true,
  legalComments: 'inline',
  outfile: 'dist/app.js',
  loader: { '.woff2': 'dataurl' },
  target: 'chrome115',
  define: {
    'process.env.NODE_ENV': '"production"',
    __GUIDE__: JSON.stringify(manuals),
    __EXPERIMENT_WORKER__: JSON.stringify(experimentWorker.outputFiles[0].text),
    __AUDIO_WORKER__: JSON.stringify(audioWorker.outputFiles[0].text),
  },
})
const readSegment = (ext) => bundle.outputFiles.find((f) => f.path.endsWith(ext)).text
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; worker-src blob:; frame-src 'none'"><title>Electronic Workbench</title><style>${readSegment('.css')}</style></head><body><div id="root"></div><script>${readSegment('.js').replace(/<\/script/gi, '<\\/script')}</script></body></html>`
await writeFile('dist/index.html', html)
let notices =
  'IP Geolocation by DB-IP · https://db-ip.com/db/download/ip-to-country-lite\nCountry Lite 2026-12, RU intervals selected and converted to hexadecimal.\nCC BY 4.0 · https://creativecommons.org/licenses/by/4.0/\n'
for (const mod of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'zod',
  '@fontsource-variable/inter',
]) {
  notices += '\n' + mod + '\n' + (await readFile('node_modules/' + mod + '/LICENSE', 'utf8'))
}
await writeFile('dist/NOTICES.txt', notices)
console.log('Offline renderer', Buffer.byteLength(html), 'bytes')
