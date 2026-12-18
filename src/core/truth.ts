import type { Rules } from './variants'
// Bit masks let us test pairs of cubes in constant time for up to 32 inputs.
export function ruleError(rows: Rules, n: number, m: number) {
  if (n < 1 || n > 32 || m < 1 || m > 32 || rows.length > 1024) return { kind: 'badRules' } as const
  const previous: { known: number; lo: number; hi: number }[] = []
  let filled = 0
  for (const [index, { when, then }] of rows.entries()) {
    if (when.length !== n || then.length !== m || !/^[01XZ-]+$/.test(when) || !/^[01XZ]+$/.test(then))
      return { kind: 'badRow', index: index + 1 } as const
    let known = 0,
      lo = 0,
      hi = 0,
      count = 1
    for (let k = 0; k < n; k++) {
      const v = when[k]
      if (v === '-') {
        count *= 2
        continue
      }
      known |= 1 << k
      if (v === '1' || v === 'Z') lo |= 1 << k
      if (v === 'X' || v === 'Z') {
        hi |= 1 << k
        count = 0
      }
    }
    for (const [j, p] of previous.entries()) {
      if (!(((p.lo ^ lo) | (p.hi ^ hi)) & p.known & known))
        return { kind: 'rowConflict', index: j + 1, other: index + 1 } as const
    }
    previous.push({ lo, hi, known })
    filled += count
  }
  if (filled !== 2 ** n) return { kind: 'badRules' } as const
}
// Exact, disjoint sibling merges. No Karnaugh or minimum-cover claim.
export function compactRules(rows: Rules) {
  if (!rows.length) return []
  let result = [...rows]
  for (let i = rows[0].when.length - 1; i >= 0; i--) {
    const index = new Map<string, number>()
    const next: Rules = []
    for (const rule of result) {
      const { when, then } = rule
      if (when[i] !== '0' && when[i] !== '1') {
        next.push(rule)
        continue
      }
      const mask = when.slice(0, i) + '-' + when.slice(i + 1)
      const id = mask + '>' + then
      const j = index.get(id)
      if (j === undefined) {
        index.set(id, next.length)
        next.push(rule)
      } else {
        next[j] = { when: mask, then }
        index.delete(id)
      }
    }
    result = next
  }
  return result
}
const header = (n: number, m: number) => [
  ...Array.from({ length: n }, (_, i) => 'I' + (i + 1)),
  ...Array.from({ length: m }, (_, i) => 'O' + (i + 1)),
]
export function rulesCSV(rows: Rules, n: number, m: number) {
  if (ruleError(rows, n, m)) throw Error('badRules')
  return (
    [header(n, m).join(','), ...rows.map((row) => [...row.when, ...row.then].join(','))].join('\r\n') +
    '\r\n'
  )
}
export function parseRules(text: string, n: number, m: number): Rules {
  if (text.length > 262144) throw Error('badRules')
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!lines.length || lines.length > 1025) throw Error('badRules')
  const fields = (s: string) =>
    s
      .toUpperCase()
      .split(/[,;\t]/)
      .map((v) => v.trim().replace(/^"([^"]*)"$/, '$1'))
  const first = fields(lines[0]).join(',')
  if (first === header(n, m).join(',') || first === 'WHEN,THEN') lines.shift()
  const rules = lines.map((line) => {
    const entries = fields(line)
    if (entries.length === 2) return { when: entries[0], then: entries[1] }
    if (entries.length !== n + m || !entries.every((v) => v.length === 1)) throw Error('badRules')
    return { when: entries.slice(0, n).join(''), then: entries.slice(n).join('') }
  })
  if (ruleError(rules, n, m)) throw Error('badRules')
  return rules
}
