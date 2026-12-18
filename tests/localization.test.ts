import test from 'node:test'
import assert from 'node:assert/strict'
import { locales, messages, translate, type Key } from '../src/locales/catalog'
test('all four language catalogs contain every resource', () => {
  assert.equal(locales.length, 4)
  for (const [k, v] of Object.entries(messages)) {
    assert.equal(v.length, 4, k)
    for (let i = 0; i < 4; i++) assert.ok(translate(i)(k as Key).trim().length, k)
  }
  assert.match(translate(1)('settings'), /Налаштування/)
  assert.match(translate(2)('settings'), /設定/)
})
