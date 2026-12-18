import { type Circuit, type Lib, type Port, partDomain } from '../core/model'
import { domain, params, ac, caps, coils } from '../core/devices'
import { analog } from './analog'
import type { Bit } from './digital'
export const isBridge = (c: Circuit) =>
  c.parts.some((p) => p.type === 'logicDrive' || p.type === 'logicSense')
export function validInterface(c: Circuit, l: Lib = new Map()) {
  const ps = c.parts.filter((p) => !['junction', 'text', 'region'].includes(p.type))
  if (ps.some((p) => p.type === 'analogPort'))
    return !isBridge(c) && ps.every((p) => partDomain(p, l) === 'analog')
  if (!isBridge(c)) return ps.every((p) => partDomain(p, l) === 'digital')
  return (
    ps.some((p) => p.type === 'ground') &&
    ps.some((p) => p.type === 'logicSense') &&
    ps.every(
      (p) =>
        domain(p.type) === 'analog' &&
        !p.impl &&
        !params(p, 'ctrlCap') &&
        !params(p, 'reverseCap') &&
        ![
          ...ac,
          ...coils,
          ...caps,
          'coupled',
          'transformer',
          'sampleHold',
          'triac',
          'scr',
          'ohmmeter',
        ].includes(p.type),
    )
  )
}
// Only static circuits cross this boundary. Solve the actual electrical network at each distinct input.
export function dcLogic(c: Circuit, l: Lib, ports: Port[]) {
  const ins = ports.filter((q) => q.dir === 'in'),
    outs = ports.filter((q) => q.dir === 'out')
  const cache = new Map<string, Bit[]>()
  return (data: Bit[]): Bit[] => {
    if (data.some((v) => v === 'X' || v === 'Z')) return outs.map(() => 'X')
    const pattern = data.join(''),
      saved = cache.get(pattern)
    if (saved) return saved
    const parts = c.parts.map((p) => {
      const i = ins.findIndex((q) => q.target.id === p.id)
      return i === -1 ? p : { ...p, level: Number(data[i]) as 0 | 1 }
    })
    const state = analog({ ...c, parts }, l, 0, 1)
    const result = outs.map((q) => {
      const o = parts.find((p) => p.id === q.target.id)!,
        value = state.readings.get(o.id)!.v
      return value <= params(o, 'vil') ? '0' : value >= params(o, 'vih') ? '1' : 'X'
    }) as Bit[]
    if (cache.size < 1024) cache.set(pattern, result)
    return result
  }
}
