import type { Part } from '../core/model'
import { params } from '../core/devices'
export function wave(p: Part, time: number) {
  const n = (k: string) => params(p, k)
  const t = time - n('delay'),
    dc = n('offset'),
    amp = n('amplitude')
  if (t < 0) return dc
  if (p.type === 'amSource' || p.type === 'fmSource') {
    const modulation = n('modulationHz'),
      m = 2 * Math.PI * modulation * t,
      carrier = 2 * Math.PI * (t * n('freq') + n('phase') / 360)
    // FM integrates its instantaneous frequency rather than multiplying by time.
    // 2*sin(m/2)^2 is the stable form of 1-cos(m) at small arguments.
    return (
      dc +
      amp *
        (p.type === 'amSource'
          ? (1 + (n('modulationDepth') / 100) * Math.sin(m)) * Math.sin(carrier)
          : Math.sin(carrier + (n('frequencyDeviation') / modulation) * 2 * Math.sin(m / 2) ** 2))
    )
  }
  if (p.type === 'noiseSource') {
    let x = Math.floor(t * n('freq')) ^ Math.imul(n('noiseSeed'), 0x9e3779b1)
    x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
    return dc + amp * (((x ^ (x >>> 15)) >>> 0) / 2147483648 - 1)
  }
  const cycle = t * n('freq') + n('phase') / 360,
    phase = cycle - Math.floor(cycle)
  const duty = n('duty') / 100
  let y = 0
  switch (n('wave')) {
    case 0:
      y = Math.sin(phase * 2 * Math.PI)
      break
    case 1:
      y = phase < duty ? 1 : -1
      break
    case 2:
      y = 1 - 4 * Math.abs(phase - 0.5)
      break
    case 3:
      y = 2 * phase - 1
      break
    case 4:
      y = 1 - 2 * phase
      break
    case 5: {
      const r = n('rise') * n('freq'),
        f = n('fall') * n('freq')
      y = phase >= duty ? 0 : phase < r ? phase / r : phase > duty - f ? (duty - phase) / f : 1
      break
    }
    case 6:
      y = 1
      break
    case 7: {
      let x = Math.floor(cycle * 32) + 17
      for (const ch of p.id) x = Math.imul(x ^ ch.charCodeAt(0), 16777619)
      x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
      y = ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1
      break
    }
    case 8: {
      const a = p.samples ?? [0, 1, 0, -1],
        index = phase * a.length,
        i = Math.floor(index)
      y = a[i] + (a[(i + 1) % a.length] - a[i]) * (index - i)
      break
    }
  }
  return dc + amp * y
}
// Budget time steps against the important sidebands or the noise hold rate.
export function waveformRate(p: Part) {
  const f = params(p, 'freq')
  if (p.type === 'amSource') return f + params(p, 'modulationHz')
  if (p.type === 'fmSource') return f + params(p, 'frequencyDeviation') + params(p, 'modulationHz')
  return f
}
export function waveStats(p: Part) {
  const amp = params(p, 'amplitude'),
    offset = params(p, 'offset'),
    duty = params(p, 'duty') / 100
  let mean = 0,
    m2 = 1 / 3,
    range = 2
  switch (params(p, 'wave')) {
    case 0:
      m2 = 0.5
      break
    case 1:
      mean = 2 * duty - 1
      m2 = 1
      break
    case 5: {
      const edges = (params(p, 'rise') + params(p, 'fall')) * params(p, 'freq')
      mean = duty - edges / 2
      m2 = duty - (edges * 2) / 3
      range = 1
      break
    }
    case 6:
      mean = m2 = 1
      range = 0
      break
    case 8: {
      const a = p.samples ?? [0, 1, 0, -1]
      range = Math.max(...a) - Math.min(...a)
      m2 = 0
      a.forEach((v, i) => {
        const w = a[(i + 1) % a.length]
        mean += v / a.length
        m2 += (v * v + w * w + v * w) / 3 / a.length
      })
      break
    }
  }
  return {
    mean,
    m2,
    range,
    pp: range * amp,
    rms: Math.sqrt(Math.max(0, offset ** 2 + 2 * offset * mean * amp + amp ** 2 * m2)),
    width: duty / params(p, 'freq'),
  }
}
