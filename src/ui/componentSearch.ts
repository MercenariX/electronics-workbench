import { isDrawBlock } from '../core/drawBlocks'
import { translate, type Translate } from '../locales/catalog'
import { mergedTypes, type Lib } from '../core/model'
import { gates } from '../core/devices'
import { title } from './symbols'

const english = translate(0)
const builtins: Lib = new Map()
const terms: Record<string, string> = {
  dcv: 'power supply 5v dc voltage source джерело живлення',
  acv: 'ac voltage source alternating voltage sine wave generator two terminal 2 terminals ac supply джерело змінної напруги',
  aci: 'ac current source alternating current two terminal 2 terminals джерело змінного струму',
  acRail: 'ac voltage source sine wave single terminal one terminal 1 pin',
  voltageRail: 'dc voltage source single terminal one terminal 1 pin',
  high: 'високий логічна одиниця константа 1 constant 1 logic high',
  low: 'низький логічний нуль константа 0 constant 0 logic low',
  ground: 'gnd earth',
  input: 'logic input digital input',
  output: 'logic output digital output',
  dff: 'd flip-flop d flipflop',
  tff: 't flip-flop t flipflop',
  buf: 'buffer',
  tri: 'tri-state buffer',
  not: 'inverter',
  opamp: 'operational amplifier op amp',
  nmos: 'n mosfet nmosfet',
  pmos: 'p mosfet pmosfet',
  led: 'light emitting diode',
  ldr: 'photoresistor light dependent resistor',
  ntc: 'thermistor',
}
export const normalizeSearch = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[-‐‑–—_()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function componentTerms(k: string, t: Translate, l: Lib) {
  const names = (key: string) => [
    key,
    title(key, t, l),
    title(key, english, isDrawBlock(key) ? builtins : l),
  ]
  return [
    ...names(k),
    terms[k],
    k === 'dcv' ? t('powerSupply') : '',
    gates.includes(k) ? [t('gate'), 'gate'].join(' ') : '',
    ...Object.keys(mergedTypes)
      .filter((alias) => mergedTypes[alias] === k)
      .flatMap(names),
  ].join(' ')
}
export function componentMatches(k: string, t: Translate, l: Lib, query: string) {
  if (!query.trim()) return true
  const text = normalizeSearch(componentTerms(k, t, l))
  const words = normalizeSearch(query).split(' ')
  return words.every((word, i) =>
    words.length === 1 || i === words.length - 1 ? text.includes(word) : text.split(' ').includes(word),
  )
}
