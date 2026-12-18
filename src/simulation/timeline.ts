import { waveformRate } from './wave'
import type { Lib, Sheet } from '../core/model'
import { ac, params } from '../core/devices'
import { electricalGraph, type Network } from './netlist'
import { solveNetwork, type AnalogState } from './analog'
export type Sample = { time: number; elec: AnalogState }
export type Schedule = { network: Network; interval: number; undersampled: boolean }
// The electrical integration step is independent of zoom and animation speed.
export function prepare(tab: Sheet, l: Lib): Schedule {
  const dt = tab.timestep ?? 1e-5
  const network = electricalGraph(tab.circuit, l)
  let maximum = dt
  for (const p of network.parts) {
    if (!ac.includes(p.type) || params(p, 'wave') === 6) continue
    const wave = params(p, 'wave'),
      freq = params(p, 'freq')
    maximum = Math.min(maximum, 1 / (32 * waveformRate(p)))
    if ([1, 5].includes(wave)) {
      const duty = params(p, 'duty') / 100
      maximum = Math.min(maximum, Math.min(duty, 1 - duty) / (4 * freq))
    }
    if (wave === 5)
      for (const key of ['rise', 'fall'])
        if (params(p, key) > 0) maximum = Math.min(maximum, params(p, key) / 4)
  }
  return { network, interval: dt, undersampled: dt > maximum * 1.6 }
}

export function advance(s: Schedule, step: number, previous?: Sample): Sample {
  const { network, interval } = s
  const time = step * interval
  const chargeDt = Math.max(0, time - Math.max(0, previous?.time ?? time))
  return {
    time,
    elec: solveNetwork(
      network,
      time,
      step ? interval : Math.min(interval, 1e-12),
      previous?.elec,
      undefined,
      chargeDt,
    ),
  }
}
