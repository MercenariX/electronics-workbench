import test from 'node:test'
import assert from 'node:assert/strict'
const { restrictedAddress, restrictedHost, restrictedRequest, notice } = require('../desktop/region.cjs')

test('offline IP lookup has inclusive endpoints and handles IPv4, IPv6 and mapped peers', () => {
  for (const ip of [
    '2.16.20.0',
    '2.16.21.255',
    '2.16.20.100:4321',
    '::FFFF:2.16.21.1',
    '::ffff:210:1500',
    '2A14:E900::',
    '[2a14:e900::42]:9045',
    '2a14:e907:ffff:ffff:ffff:ffff:ffff:ffff',
  ])
    assert.equal(restrictedAddress(ip), true, ip)
  for (const ip of [
    '2.16.19.255',
    '2.16.22.0',
    '127.0.0.1',
    '192.168.0.9',
    '::1',
    'fe80::3%eth0',
    '1.1.1.1',
    '2001:db8::1',
    '2a14:e908::',
    '',
    undefined,
    'bogus',
    '1.1.1.300',
  ])
    assert.equal(restrictedAddress(ip), false, ip)
})
test('desktop country and local addresses are checked independently', () => {
  const nic = (address: string) => ({ en: [{ address, internal: false }] })
  assert.ok(restrictedHost('RU', nic('192.168.0.1')))
  assert.ok(restrictedHost('UA', nic('2.16.21.42')))
  assert.equal(restrictedHost('UA', nic('192.168.0.1')), false)
  assert.equal(restrictedHost('US', nic('1.1.1.1')), false)
  assert.notEqual(notice('uk-UA'), notice('en-US'))
})
test('proxy mode considers forwarded addresses, cannot override direct block', () => {
  const request = (ip: string, forward: string) => ({
    socket: { remoteAddress: ip },
    headers: { 'x-forwarded-for': forward },
  })
  assert.equal(restrictedRequest(request('127.0.0.1', '2.16.20.1')), false)
  assert.equal(restrictedRequest(request('127.0.0.1', '2.16.20.1, 10.0.0.1'), true), true)
  assert.equal(restrictedRequest(request('::FFFF:2.16.21.1', '1.1.1.1'), true), true)
  assert.equal(restrictedRequest(request('127.0.0.1', '1.1.1.1, 10.0.0.1'), true), false)
})
