import { type Lib, type Part, partSchema } from './model'
import { params, specs, validParams, widthOf, type Spec } from './devices'
import { validBindings } from './variants'
import type { Key, Translate } from '../locales/catalog'

export type Parameter = Spec & {
  key: string
  label: string
  name?: string
  value: number
  choices?: number[]
  topology?: boolean
}
export const fieldName = (t: Translate, k: string) =>
  k.startsWith('word') ? 'ROM [' + k.slice(4) + ']' : t(k as Key)
export const parameterName = (t: Translate, p: Parameter) => p.name || fieldName(t, p.label)
// File validation accepts these saved parameters, but they are never
// offered for editing, binding, filtering, or electrical sweeps.
const retired = new Set([
  'feedback',
  'byVolume',
  'density',
  'specificHeat',
  'convection',
  'hotLimit',
  'thermalMass',
  'resAmbient',
  'conductivity',
  'airflow',
])
export const activeField = (key: string) => !retired.has(key)
export function enabled(p: Part, k: string) {
  const n = (key: string) => params(p, key)
  if (p.domain === 'analog' && (p.type === 'input' || p.type === 'output'))
    return ['vHigh', 'vLow', 'driverR', 'initialValue', 'vil', 'vih'].includes(k)
  return !(
    p.impl ||
    (p.type === 'buzzer' &&
      (n('activeBuzzer')
        ? ['series', 'inductance'].includes(k)
        : ['turnOnV', 'activeR', 'toneHz'].includes(k))) ||
    !activeField(k) ||
    (k === 'batteryInitialCharge' && n('batteryCapacity') === 0) ||
    ((k === 'value' || k === 'radix') && widthOf(p) === 1) ||
    (k === 'duty' && ![1, 5].includes(n('wave'))) ||
    (['rise', 'fall'].includes(k) && n('wave') !== 5) ||
    (p.rules && ['inverted', 'inputs', 'flipOut'].includes(k))
  )
}
export function parameters(p: Part, l: Lib): Parameter[] {
  const result: Parameter[] = []
  if (!p.impl)
    for (const [key, value] of Object.entries(specs(p.type))) {
      if (enabled(p, key))
        result.push({
          ...value,
          key,
          label: key,
          value: params(p, key),
          topology: ['inputs', 'bits'].includes(key),
        })
    }
  const d = l.get(p.impl ?? p.type)
  if (d && !d.useTable)
    for (const b of d.bindings ?? []) {
      if (!activeField(b.field)) continue
      if (b.visible) {
        const z = d.bindings![b.visible.index]
        if ((p.overrides?.[z.target + '_' + z.field] ?? z.value) !== b.visible.equals) continue
      }
      const key = b.target + '_' + b.field
      const part = d.circuit.parts.find((o) => o.id === b.target)
      if (!part) continue
      const spec = specs(part.type)[b.field]
      result.push({
        ...spec,
        key: 'bind.' + key,
        label: b.field,
        name: b.name,
        min: b.min,
        max: b.max,
        default: b.value,
        value: p.overrides?.[key] ?? b.value,
        choices: b.allowed,
      })
    }
  const add = (
    key: string,
    label: Key,
    value: number,
    unit: string,
    min: number,
    max: number,
    integer = false,
    topology = false,
  ) => result.push({ key, label, value, default: value, unit, min, max, integer, topology })
  if (d?.family) add('count', 'inputs', p.count ?? d.family.size, '', 1, 32, true, true)
  if ((p.type === 'input' && widthOf(p) === 1) || (!p.impl && ['dff', 'tff', 'latch'].includes(p.type)))
    add('level', 'initial', p.level, '', 0, 1, true)
  if (p.type === 'clock') add('period', 'period', p.period, '', 1, 100000, true)
  return result
}
export function admits(k: Parameter, n: number) {
  return (
    Number.isFinite(n) &&
    n >= k.min &&
    n <= k.max &&
    (!k.integer || Number.isInteger(n)) &&
    (!k.choices || k.choices.includes(n))
  )
}
export function assignParameter(p: Part, l: Lib, key: string, value: number): Part {
  const info = parameters(p, l).find((o) => o.key === key)
  if (!info || info.topology || !admits(info, value)) throw Error('badRange')
  const [group, field] = key.split('.')
  let next: Part
  if (group === 'bind') next = { ...p, overrides: { ...p.overrides, [field]: value } }
  else if (group === 'level' || group === 'period') next = { ...p, [group]: value }
  else next = { ...p, params: { ...p.params, [key]: value } }
  const d = l.get(p.impl ?? p.type)
  if (!validParams(next) || (d && !validBindings(d, next)) || !partSchema.safeParse(next).success)
    throw Error('badRange')
  return next
}
