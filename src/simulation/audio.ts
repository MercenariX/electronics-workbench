import { waveformRate } from './wave'
import type { Part } from '../core/model'
import { ac, params } from '../core/devices'
import type { Network } from './netlist'
import { solveNetwork, type AnalogState } from './analog'

export const soundRate = 48000
export const acoustic = (p: Part) => p.type === 'speaker' || p.type === 'buzzer'
export const activeTone = (p: Part) => p.type === 'buzzer' && !!params(p, 'activeBuzzer')
export type Capture = { network: Network; state: AnalogState; time: number }
export type SoundResult = {
  samples: Float32Array
  levels: { id: string; rms: number; active: boolean }[]
  peak: number
}
export type SoundMessage = SoundResult | { error: 'soundProblem' | 'soundLimit' }

// Simulate a detached interval from the live endpoint. The application clock
// and the original reactive state are left untouched. Only the preview is PCM.
export function renderSound({ network, state, time }: Capture, duration = 0.5): SoundResult {
  const voices = network.parts.filter(acoustic)
  const active = voices.filter((p) => !params(p, 'muted'))
  const freq = Math.max(
    0,
    ...network.parts.filter((p) => ac.includes(p.type) && params(p, 'wave') !== 6).map(waveformRate),
  )
  const factor = Math.max(2, Math.ceil((16 * freq) / soundRate))
  const frames = Math.round(soundRate * duration),
    dt = 1 / (factor * soundRate)
  if (
    freq > 16000 ||
    frames > soundRate ||
    frames < 128 ||
    network.n > 32 ||
    active.length > 16 ||
    frames * factor * (network.n ** 3 + network.parts.length * 15 + network.adj.size * 3) > 5e7
  )
    throw Error('soundLimit')
  const channels = active.map((p) => ({
    p,
    tone: activeTone(p),
    omega: 2 * Math.PI * params(p, 'toneHz'),
    data: new Float64Array(frames * factor),
  }))
  const mix = new Float64Array(frames * factor)
  let prev = state
  if (channels.length) {
    for (let n = 0; n < mix.length; n++) {
      const at = time + (n + 1) * dt
      prev = solveNetwork(network, at, dt, prev)
      for (const { p, tone, omega, data } of channels) {
        const reading = prev.readings.get(p.id)!
        data[n] = tone
          ? reading.v >= params(p, 'turnOnV')
            ? reading.i * Math.sin(at * omega)
            : 0
          : reading.i
      }
    }
  }
  const levels = channels.map(({ p, data }) => {
    const mean = data.reduce((s, v) => s + v, 0) / data.length
    let sq = 0
    for (let i = 0; i < data.length; i++) {
      const v = data[i] - mean
      mix[i] += v
      sq += v * v
    }
    const rms = Math.sqrt(sq / data.length)
    if (!Number.isFinite(rms)) throw Error('soundProblem')
    return { id: p.id, rms, active: rms > 1e-7 }
  })
  // Windowed-sinc FIR, centered, before downsampling to a 48 kHz channel.
  const half = 10 * factor,
    cut = 0.43 / factor
  const kernel = Array.from({ length: 2 * half + 1 }, (_, j) => {
    const i = j - half
    const sinc = i === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * i) / (Math.PI * i)
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * i) / half))
  })
  const total = kernel.reduce((a, b) => a + b, 0)
  const samples = new Float32Array(frames)
  let peak = 0
  if (levels.some((o) => o.active))
    for (let i = 0; i < frames; i++) {
      let value = 0
      for (let j = 0; j < kernel.length; j++) value += kernel[j] * (mix[i * factor + j - half] ?? 0)
      const fade = Math.min(1, Math.min(i, frames - i - 1) / (soundRate * 0.012))
      const result = (value / total) * (0.5 - 0.5 * Math.cos(Math.PI * fade))
      if (!Number.isFinite(result) || Math.abs(result) > 1e15) throw Error('soundProblem')
      samples[i] = result
      peak = Math.max(peak, Math.abs(samples[i]))
    }
  // Fixed current sensitivity up to -18.4 dBFS. Apply one gain to the whole
  // clip to avoid clipping-induced harmonics. UI volume only attenuates.
  const gain = peak < 1e-7 ? 0 : Math.min(2.4, 0.12 / peak)
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return { samples, levels, peak: peak * gain }
}
