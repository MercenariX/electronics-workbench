import type { Bit } from '../simulation/digital'
export type Reading = number | Bit | undefined
export type Channel = { name: string; unit: string; data: Reading[]; digital?: boolean }
export type PlotData = { axis: number[]; name: string; unit: string; channels: Channel[]; log?: boolean }
export const colors = [
  'var(--blue)',
  'var(--green)',
  '#cf7022',
  '#9965e2',
  '#e94766',
  '#058993',
  '#b39c26',
  '#8d70ae',
]
export function lowerBound(axis: number[], target: number) {
  let a = 0,
    b = axis.length
  while (a < b) {
    const i = Math.floor((a + b) / 2)
    if (axis[i] < target) a = i + 1
    else b = i
  }
  return a
}
export function nearest(axis: number[], target: number) {
  const i = lowerBound(axis, target)
  return !i ? 0 : i === axis.length || target - axis[i - 1] <= axis[i] - target ? i - 1 : i
}
export function coordinates(axis: number[], log = false) {
  if (axis.every((x, i) => Number.isFinite(x) && (!i || axis[i - 1] < x) && (!log || x > 0)))
    return log ? axis.map(Math.log10) : axis
  // Non-monotonic value lists retain exact acquisition order. Cursor labels
  // use the original values and the UI identifies the horizontal scale as index.
  return axis.map((_, i) => i)
}
export function ordinate(v: Reading): number {
  return v === 'X' ? 0.66 : v === 'Z' ? 0.33 : v === undefined ? NaN : Number(v)
}
export function domain(data: Reading[], digital = false) {
  if (digital) return { min: 0, max: 1 }
  let min = Infinity,
    max = -Infinity
  for (const v of data) {
    const n = ordinate(v)
    if (Number.isFinite(n)) {
      min = Math.min(n, min)
      max = Math.max(n, max)
    }
  }
  return { min, max }
}
/** Keep the first and last sample and both extrema in each pixel column.
 * Preserve X, Z and breaks as distinct events. Keep one neighbor on both
 * sides so a transition entering a zoomed window remains visible. */
export function envelope(axis: number[], data: Reading[], start: number, end: number, width: number) {
  const left = Math.max(0, lowerBound(axis, start) - 1)
  const right = Math.min(data.length - 1, lowerBound(axis, end) + 1)
  if (right < left) return []
  if (right - left < width * 2 || end <= start)
    return Array.from({ length: right - left + 1 }, (_, k) => left + k)
  const keep: number[] = []
  let i = left
  const col = (n: number) => Math.floor(((axis[n] - start) * width) / (end - start))
  while (i <= right) {
    const bin = col(i),
      first = i
    let min = -1,
      max = -1,
      gap = -1,
      x = -1,
      z = -1
    do {
      const v = data[i],
        y = ordinate(v)
      if (!Number.isFinite(y)) gap = i
      else if (v === 'X') x = i
      else if (v === 'Z') z = i
      else {
        if (min < 0 || y < ordinate(data[min])) min = i
        if (max < 0 || y > ordinate(data[max])) max = i
      }
      i++
    } while (i <= right && col(i) === bin)
    const indices = [first, min, max, x, z, gap, i - 1].sort((a, b) => a - b)
    for (const j of indices) if (j >= 0 && keep.at(-1) !== j) keep.push(j)
  }
  return keep
}
export function lines(
  data: Reading[],
  indices: number[],
  x: (i: number) => number,
  y: (v: number) => number,
  step = false,
) {
  const paths: string[][] = []
  let path: string[] = []
  const fmt = (n: number) => Math.round(n * 1000) / 1000
  let previous = NaN
  for (const i of indices) {
    const n = ordinate(data[i])
    if (!Number.isFinite(n)) {
      path = []
      continue
    }
    const px = fmt(x(i)),
      py = fmt(y(n))
    if (!path.length) paths.push(path)
    else if (step && previous !== py) path.push(px + ',' + previous)
    path.push(px + ',' + py)
    previous = py
  }
  return paths.map((p) => (p.length > 1 ? p.join(' ') : p[0] + ' ' + p[0]))
}
// Text columns may be derived from imported names. Prevent spreadsheet formulas.
export function csvCell(v: Reading | string | null) {
  if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return ''
  if (typeof v === 'number') return String(v)
  const text = /^[\s\uFEFF]*[=+@\-]/.test(v) ? "'" + v : v
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}
export function csvText(headers: string[], rows: (Reading | string | null)[][]) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
}
