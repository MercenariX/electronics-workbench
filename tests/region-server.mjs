import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const port = process.env.TEST_PORT || '39562'
const child = spawn(process.execPath, ['scripts/serve.mjs', '--proxy'], {
  env: { ...process.env, PORT: port, HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) })
  const get = (path, ip) =>
    fetch('http://127.0.0.1:' + port + path, {
      headers: { 'X-Forwarded-For': ip, 'Accept-Language': 'uk-UA' },
    })
  for (const path of [
    '/',
    '/downloads',
    '/orbita',
    '/report',
    '/checksums',
    '/download/complete',
    '/download/html',
    '/download/Analog-Validation.ewb',
    '/download/Orbita-8.ewb',
    '/download/Engineering-Tests.ewb',
    '/download/Gate-Variants.ewbs',
  ]) {
    const blocked = await get(path, '2a14:e900::12, 10.0.0.1')
    assert.equal(blocked.status, 403)
    assert.ok((await blocked.text()).includes('Доступ обмежено'))
  }
  const r = await get('/', '1.1.1.1')
  assert.equal(r.status, 200)
  assert.ok((await r.text()).includes('id="root"'))
  console.log('HTTP server checks access before all file routes')
} finally {
  child.kill()
}
