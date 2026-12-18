// Cross-build the Windows portable archive from official binaries on Linux, macOS or Windows with Python 3.
import { spawnSync } from 'node:child_process'
import { existsSync, createReadStream, createWriteStream } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { createHash } from 'node:crypto'
const release = '45.7.0',
  name = 'electron-v' + release + '-win32-x64.zip'
const expected = '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82'
const path = '.cache/' + name
await mkdir('.cache', { recursive: true })
if (!existsSync(path)) {
  const r = await fetch(
    'https://github.com/electron/electron/releases/download/v' + release + '/' + name,
  )
  if (!r.ok) throw Error(r.statusText)
  await pipeline(r.body, createWriteStream(path))
}
const hash = createHash('sha256')
for await (const chunk of createReadStream(path)) hash.update(chunk)
if (hash.digest('hex') !== expected)
  throw Error('Electron checksum mismatch. Replace the cached archive with the verified release.')
const { status, error } = spawnSync(
  process.platform === 'win32' ? 'python' : 'python3',
  ['scripts/windows.py', path],
  { stdio: 'inherit' },
)
if (status !== 0) throw error || Error('packaging failed')
if (process.argv.includes('--complete')) {
  const result = spawnSync(
    process.platform === 'win32' ? 'python' : 'python3',
    ['scripts/complete.py'],
    { stdio: 'inherit' },
  )
  if (result.status !== 0) throw result.error || Error('Combined distribution failed')
}
