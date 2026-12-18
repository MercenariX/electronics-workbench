// DB-IP Country Lite • https://db-ip.com • CC BY 4.0. See docs/ACCESS.md.
const { isIP } = require('node:net')
const table = require('./ru-ranges.json')
const messages = require('./access.json')

const hex4 = (ip) =>
  ip
    .split('.')
    .map((o) => Number(o).toString(16).padStart(2, '0'))
    .join('')
function normalize(value) {
  if (typeof value !== 'string') return ''
  let ip = value.trim().toLowerCase()
  if (ip.length > 128) return ''
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'))
  if (/^[\d.]+:\d+$/.test(ip)) ip = ip.split(':')[0]
  const family = isIP(ip)
  if (family === 4) return hex4(ip)
  if (family !== 6) return ''
  ip = ip.split('%')[0]
  const cut = ip.lastIndexOf(':') + 1
  if (ip.includes('.')) {
    const v4 = hex4(ip.slice(cut))
    ip = ip.slice(0, cut) + v4.slice(0, 4) + ':' + v4.slice(4)
  }
  const [first, last] = ip.split('::')
  const a = first ? first.split(':') : []
  const b = last ? last.split(':') : []
  const hex = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b]
    .map((g) => g.padStart(4, '0'))
    .join('')
  return hex.startsWith('00000000000000000000ffff') ? hex.slice(24) : hex
}
function restrictedAddress(ip) {
  const hex = normalize(ip)
  if (!hex) return false
  const intervals = hex.length === 8 ? table.v4 : table.v6
  let left = 0,
    right = intervals.length - 1
  while (left <= right) {
    const mid = (left + right) >>> 1
    const [lo, hi] = intervals[mid]
    if (hex < lo) right = mid - 1
    else if (hex > hi) left = mid + 1
    else return true
  }
  return false
}
function restrictedHost(country, interfaces) {
  return (
    country?.trim().toUpperCase() === 'RU' ||
    Object.values(interfaces).some((entries) =>
      entries?.some((i) => !i.internal && restrictedAddress(i.address)),
    )
  )
}
function restrictedRequest(req, behindProxy = false) {
  // A header can never override a denied transport peer. Only respect extra
  // addresses on services explicitly configured to receive proxy traffic.
  if (restrictedAddress(req.socket.remoteAddress)) return true
  if (!behindProxy) return false
  return ['x-forwarded-for', 'x-real-ip'].some((header) =>
    String(req.headers[header] || '')
      .split(',')
      .some(restrictedAddress),
  )
}
const notice = (lang) => messages[String(lang).slice(0, 2).toLowerCase()] || messages.en
module.exports = { restrictedAddress, restrictedHost, restrictedRequest, notice }
