import { chipTypes, chipPins } from './logicChips'
import type { Part } from './model'
import { contactPins, contactPositions, contactSwitches } from './contactSwitch'
export const categories = {
  advancedLogic: [
    ...chipTypes,
    'schmitt',
    'demux',
    'decode2',
    'encode4',
    'compare',
    'reg4',
    'count4',
    'rom4',
    'analyzer',
    'sevenSegment',
  ],
  passive: [
    'resistor',
    'rheostat',
    'pot',
    'ntc',
    'ldr',
    'capacitor',
    'polar',
    'varcap',
    'inductor',
    'varind',
    'coupled',
    'transformer',
  ],
  semiconductor: [
    'diode',
    'zener',
    'schottky',
    'led',
    'photodiode',
    'npn',
    'pnp',
    'nmos',
    'pmos',
    'jfet',
    'scr',
    'triac',
  ],
  analogParts: [
    'opamp',
    'comparator',
    'vcvs',
    'vccs',
    'aswitch',
    'regulator',
    'currentLimit',
    'sampleHold',
    'timer555',
  ],
  sources: [
    'analogPort',
    'logicDrive',
    'logicSense',
    'dcv',
    'voltageRail',
    'acRail',
    'squareRail',
    'battery',
    'acv',
    'dci',
    'aci',
    'pulse',
    'functionGen',
    'amSource',
    'fmSource',
    'noiseSource',
    'ground',
  ],
  mechanical: [
    'switcher',
    'button',
    ...contactSwitches,
    'relay',
    'solenoid',
    'speaker',
    'motor',
    'buzzer',
  ],
  meters: ['ohmmeter', 'voltmeter', 'ammeter', 'scope', 'probe', 'frequencyMeter', 'wattmeter'],
  objects: [
    'sink',
    'fan',
    'pad',
    'tim',
    'heatLink',
    'insulator',
    'thermalR',
    'thermalC',
    'copper',
    'surface',
    'dielectric',
    'shield',
    'substrate',
    'temperature',
    'heater',
  ],
} as const
export const extra = Object.values(categories).flat()
export type Extended = (typeof extra)[number]
const categoryByType = new Map<string, string>()
for (const [name, types] of Object.entries(categories))
  for (const type of types) if (!categoryByType.has(type)) categoryByType.set(type, name)
export const groupOf = (s: string) => categoryByType.get(s)
export function domain(type: string) {
  const g = groupOf(type)
  return g === 'objects' ? 'thermal' : !g || g === 'advancedLogic' ? 'digital' : 'analog'
}
export const multi = ['and', 'or', 'xor', 'nand', 'nor', 'xnor']
export const gates = [...multi, 'not', 'buf', 'tri', 'schmitt']
export const waves = [
  'sine',
  'square',
  'triangle',
  'saw',
  'reverse',
  'pulses',
  'constant',
  'noise',
  'arbitrary',
] as const
export const ac = [
  'acv',
  'aci',
  'pulse',
  'functionGen',
  'acRail',
  'squareRail',
  'amSource',
  'fmSource',
  'noiseSource',
]
export const diodes = ['diode', 'zener', 'schottky', 'led', 'photodiode']
export const caps = ['capacitor', 'varcap', 'polar']
export const coils = ['inductor', 'varind', 'solenoid', 'speaker', 'motor', 'buzzer']
export const groundedVoltage = (type: string) => ['voltageRail', 'acRail', 'squareRail'].includes(type)
export const sourceV = [
  'dcv',
  'acv',
  'pulse',
  'functionGen',
  'battery',
  'voltageRail',
  'acRail',
  'squareRail',
  'amSource',
  'fmSource',
  'noiseSource',
]
export const sourceI = ['aci', 'dci']
export const bipolar = ['npn', 'pnp'],
  fet = ['nmos', 'pmos', 'jfet']
export const metering = ['voltmeter', 'scope', 'probe', 'frequencyMeter']
export const logicPins: Record<string, [string[], string[]]> = {
  ...chipPins,
  schmitt: [['A'], ['Y']],
  demux: [
    ['D', 'S'],
    ['Y0', 'Y1'],
  ],
  decode2: [
    ['A', 'B'],
    ['Y0', 'Y1', 'Y2', 'Y3'],
  ],
  encode4: [
    ['D0', 'D1', 'D2', 'D3'],
    ['B0', 'B1', 'V'],
  ],
  compare: [
    ['A', 'B'],
    ['LT', 'EQ', 'GT'],
  ],
  reg4: [
    ['D0', 'D1', 'D2', 'D3', 'CLK'],
    ['Q0', 'Q1', 'Q2', 'Q3'],
  ],
  count4: [
    ['EN', 'RST', 'CLK'],
    ['Q0', 'Q1', 'Q2', 'Q3'],
  ],
  rom4: [
    ['A', 'B'],
    ['Q0', 'Q1', 'Q2', 'Q3'],
  ],
  analyzer: [['A', 'B', 'C', 'D'], []],
  sevenSegment: [['D0', 'D1', 'D2', 'D3'], []],
}
export function analogPins(type: string): [string[], string[]] {
  if (type === 'analogPort') return [['J'], []]
  if (groundedVoltage(type)) return [[], ['P']]
  if (type === 'ground') return [['G'], []]
  if (contactSwitches.includes(type)) return contactPins(type)
  if (type === 'sampleHold') return [['IN', 'CLK', 'G'], ['OUT']]
  if (type === 'timer555')
    return [
      ['TRIG', 'THRES', 'RESET', 'CONT'],
      ['VCC', 'OUT', 'DISCH', 'GND'],
    ]
  if (type === 'scr' || type === 'triac') return [['G'], ['P', 'N']]
  if (type === 'pot') return [['P', 'N'], ['W']]
  if (['transformer', 'coupled'].includes(type))
    return [
      ['P', 'N'],
      ['S', 'T'],
    ]
  if (['opamp', 'comparator', 'vcvs', 'vccs', 'aswitch', 'wattmeter', 'relay'].includes(type))
    return [
      ['CP', 'CN'],
      ['P', 'N'],
    ]
  if (type === 'regulator') return [['IN', 'G'], ['OUT']]
  if (bipolar.includes(type)) return [['B'], ['C', 'E']]
  if (fet.includes(type)) return [['G'], ['D', 'S']]
  return [['P'], ['N']]
}
export type Spec = { unit: string; default: number; min: number; max: number; integer?: boolean }
const spec = (unit: string, initial: number, min = 0, max = 1e12, integer = false): Spec => ({
  unit,
  default: initial,
  min,
  max,
  integer,
})
const positive = (unit: string, n: number) => spec(unit, n, 1e-15)
const integer = (v: number, max: number, min = 0) => spec('', v, min, max, true)
const flag = integer(0, 1)
const V = (n: number) => spec('V', n, -1e6, 1e6)
const v = (key: string, def: number) => positive(key, def)
const body = (type: string) => ({
  byVolume: flag,
  density: v('kg/m³', type === 'sink' ? 2700 : type === 'copper' ? 8960 : 2000),
  specificHeat: v('J/(kg·K)', type === 'sink' ? 897 : type === 'copper' ? 385 : 850),
  convection: spec('W/(m²·K)', 0),
  hotLimit: spec('°C', type === 'sink' ? 150 : 125, -273.15, 5000),
})
function describe(type: string): Record<string, Spec> {
  const r: Record<string, Spec> = {}
  if (multi.includes(type)) r.inputs = integer(2, 8, 2)
  if (type === 'analogPort') return {}
  if (type === 'ohmmeter') return { testCurrent: positive('A', 0.001) }
  if (type === 'sampleHold') return { threshold: V(2), initialV: V(0), impedance: v('Ω', 1) }
  if (type === 'currentLimit') return { setCurrent: v('A', 0.01), onR: v('Ω', 10) }
  if (type === 'scr' || type === 'triac')
    return { threshold: v('V', 0.8), holdA: v('A', 0.005), onR: v('Ω', 0.5) }
  if (type === 'logicDrive') return { vHigh: V(5), vLow: V(0), impedance: v('Ω', 1) }
  if (type === 'logicSense') return { vil: V(0.8), vih: V(2) }
  if (gates.includes(type)) {
    r.loadC = spec('F', 0)
    r.inverted = integer(0, 255)
    r.flipOut = flag
  }
  if (gates.includes(type) || type === 'input') {
    r.driverR = spec('Ω', 0)
    r.propDelay = spec('s', 0, 0, 1)
    r.riseDelay = spec('s', 0, 0, 1)
    r.fallDelay = spec('s', 0, 0, 1)
  }
  if (['input', 'output'].includes(type)) {
    r.bits = integer(1, 16, 1)
    r.radix = integer(0, 2)
    r.logicLetters = flag
  }
  if (type === 'input') {
    r.value = integer(0, 65535)
    r.initialValue = integer(0, 65535)
  }
  if (type === 'sevenSegment') r.brightness = spec('%', 90, 0, 100)
  if (type === 'buzzer') {
    r.activeBuzzer = flag
    r.turnOnV = spec('V', 3, 0.001, 1e6)
    r.activeR = spec('Ω', 250, 0.01, 1e10)
    r.toneHz = spec('Hz', 2200, 20, 16000)
  }
  if (type === 'buzzer' || type === 'speaker') r.muted = flag
  if (type === 'varind' || type === 'varcap') r.tuning = spec('%', 100, 1, 100)
  if (type === 'program16') for (let i = 0; i < 16; i++) r['word' + i] = integer(0, 255)
  if (type === 'sequence16') {
    r.bitPattern = integer(0x55, 65535)
    r.sequenceLength = integer(8, 16, 1)
  }
  if (['segLED', 'digit10', 'ledArray'].includes(type)) r.brightness = spec('%', 90, 0, 100)
  if (['count9316', 'count74177', 'count74193', 'countDir', 'shift4', 'johnson4'].includes(type))
    r.initialValue = integer(0, 15)
  if (['countDec', 'count74192'].includes(type)) r.initialValue = integer(0, 9)
  if (type === 'rom4') for (let i = 0; i < 4; i++) r['word' + i] = integer(i, 15)
  if (['reg4', 'count4'].includes(type)) r.initialValue = integer(0, 15)
  if (gates.includes(type) || ['input', 'clock', 'high', 'low'].includes(type)) {
    r.vHigh = V(5)
    r.vLow = V(0)
  }
  if (gates.includes(type) || type === 'output') {
    r.vil = V(0.8)
    r.vih = V(2)
    r.hysteresis = integer(type === 'schmitt' ? 1 : 0, 1)
  }
  if (domain(type) === 'thermal')
    return {
      ...body(type),
      ...(['dielectric', 'substrate'].includes(type)
        ? { epsilon: spec('', type === 'substrate' ? 4.2 : 2.5, 1, 10000) }
        : {}),
      conductivity: v(
        'W/(m·K)',
        (
          {
            sink: 205,
            copper: 398,
            surface: 398,
            dielectric: 0.3,
            shield: 205,
            substrate: 0.35,
            pad: 3,
            tim: 5,
            insulator: 0.04,
            heatLink: 150,
          } as Record<string, number>
        )[type] ?? 1,
      ),
      thermalMass: v('J/K', type === 'sink' ? 12 : 1),
      resAmbient: v('K/W', type === 'sink' ? 3 : type === 'insulator' ? 1000 : 40),
      power: spec('W', type === 'heater' ? 2 : 0),
      ...(type === 'fan' ? { airflow: v('W/(m²·K)', 80) } : {}),
    }
  if (domain(type) !== 'analog') return r
  if (!['ground', ...metering].includes(type)) {
    Object.assign(r, body(type))
    r.thermalMass = v('J/K', 0.1)
    r.resAmbient = v('K/W', 40)
    r.conductivity = v('W/(m·K)', 1)
  }
  if (['resistor', 'rheostat', 'pot', 'ntc', 'ldr'].includes(type)) {
    r.resistance = positive('Ω', type === 'resistor' ? 1000 : 10000)
    if (['rheostat', 'pot'].includes(type)) r.wiper = spec('%', 50, 0.01, 99.99)
    if (type === 'ntc') {
      r.beta = positive('K', 3950)
      r.temp = spec('°C', 25, -200, 500)
    }
    if (type === 'ldr') {
      r.lux = positive('lx', 10)
      r.gamma = spec('', 0.7, 0.1, 2)
    }
    if (type === 'resistor') {
      r.tolerance = spec('%', 5, 0, 99)
      r.corner = spec('%', 0, -100, 100)
      r.maxPower = positive('W', 0.25)
      r.tempco = spec('ppm/K', 0, -5000, 5000)
      r.temp = spec('°C', 25, -50, 200)
    }
  }
  if (type === 'resistor' || type === 'ntc' || caps.includes(type)) r.feedback = flag
  if (caps.includes(type)) {
    r.tempco = spec('ppm/K', 0, -5000, 5000)
    r.temp = spec('°C', 25, -50, 200)
    r.capacitance = positive('F', 1e-6)
    r.initialV = V(0)
    r.esr = spec('Ω', 0.01)
    r.leakage = positive('Ω', 1e9)
    r.rating = positive('V', 25)
  }
  if (coils.includes(type) || ['coupled', 'transformer'].includes(type)) {
    r.inductance = positive('H', 0.01)
    r.series = spec('Ω', coils.includes(type) ? (type === 'speaker' ? 8 : 1) : 0.1, 0.00001)
    if (!coils.includes(type)) {
      r.secondary = positive('H', 0.04)
      r.coupling = spec('', 0.98, 0, 0.999999)
    }
    if (type === 'motor') {
      r.motorConstant = spec('N·m/A', 0.05, 0, 1e4)
      r.rotorInertia = spec('kg·m²', 1e-4, 1e-12, 1e6)
      r.rotorDrag = spec('N·m·s/rad', 0.0002, 1e-12, 1e6)
      r.loadTorque = spec('N·m', 0, -1e4, 1e4)
      r.backEmf = V(0)
    }
    if (type === 'solenoid') {
      r.forceConstant = spec('N/A²', 0.5, 0, 1e6)
      r.plungerMass = spec('kg', 0.01, 1e-9, 1e6)
      r.plungerSpring = spec('N/m', 100, 1e-9, 1e9)
      r.plungerDamping = spec('N·s/m', 0.5, 0, 1e9)
      r.plungerTravel = spec('m', 0.01, 1e-9, 100)
    }
  }
  if (diodes.includes(type) || bipolar.includes(type)) {
    r.forward = positive('V', type === 'led' ? 1.9 : type === 'schottky' ? 0.3 : 0.65)
    r.onR = positive('Ω', type === 'led' ? 12 : 2)
  }
  if (type === 'zener') r.breakdown = positive('V', 5.1)
  if (type === 'photodiode') r.photo = spec('A', 0.00001)
  if (bipolar.includes(type)) r.gain = positive('', 100)
  if (fet.includes(type) || bipolar.includes(type)) {
    r.offR = v('Ω', 1e10)
    r.ctrlCap = spec('F', 0)
    r.reverseCap = spec('F', 0)
    r.temp = spec('°C', 25, -100, 200)
    r.junctionSlope = spec('V/K', 0, -0.02, 0.02)
    r.feedback = flag
  }
  if (fet.includes(type) || ['aswitch', 'relay'].includes(type)) {
    r.threshold = type === 'jfet' ? spec('V', -2, -50, 0) : positive('V', 2)
    r.onR = positive('Ω', 0.1)
  }
  if (type === 'relay') r.coilR = positive('Ω', 400)
  if (['vcvs', 'vccs', 'opamp', 'comparator'].includes(type))
    r.gain = spec(
      type === 'vccs' ? 'S' : '',
      type === 'opamp' ? 1e4 : type === 'comparator' ? 1e5 : 2,
      -1e8,
      1e8,
    )
  if (['opamp', 'comparator', 'regulator'].includes(type))
    r.limit = positive('V', type === 'opamp' ? 12 : 5)
  if (type === 'regulator') r.dropout = spec('V', 1)
  if (contactSwitches.includes(type))
    return {
      switchPosition: integer(0, contactPositions(type) - 1),
      onR: positive('Ω', 0.01),
      offR: positive('Ω', 1e10),
    }
  if (['switcher', 'button'].includes(type)) {
    r.closed = flag
    r.onR = positive('Ω', 0.01)
  }
  if (type === 'ammeter' || type === 'wattmeter') r.shunt = positive('Ω', 0.001)
  if (sourceV.includes(type) || sourceI.includes(type)) {
    const current = sourceI.includes(type),
      unit = current ? 'A' : 'V'
    r.impedance = positive('Ω', current ? 1e9 : 0.01)
    if (ac.includes(type)) {
      const fixed = ['acRail', 'amSource', 'fmSource'].includes(type)
        ? 0
        : type === 'squareRail'
          ? 1
          : type === 'noiseSource'
            ? 7
            : undefined
      r.wave =
        fixed === undefined ? integer(type === 'pulse' ? 5 : 0, 8) : spec('', fixed, fixed, fixed, true)
      r.freq = positive('Hz', 1000)
      r.amplitude = spec(unit, current ? 0.001 : 5)
      r.offset = spec(unit, 0, -1e9, 1e9)
      if (type !== 'noiseSource') r.phase = spec('°', 0, -360, 360)
      if (['amSource', 'fmSource'].includes(type)) r.modulationHz = spec('Hz', 100, 1e-9, 1e9)
      if (type === 'amSource') r.modulationDepth = spec('%', 75, 0, 100)
      if (type === 'fmSource') r.frequencyDeviation = spec('Hz', 250, 0, 1e9)
      if (type === 'noiseSource') r.noiseSeed = integer(1, 4294967295)
      if (fixed === undefined || fixed === 1) r.duty = spec('%', 50, 0.001, 99.999)
      if (fixed === undefined) {
        r.rise = spec('s', 0)
        r.fall = spec('s', 0)
      }
      r.delay = spec('s', 0)
    } else r.dc = spec(unit, current ? 0.001 : type === 'battery' ? 9 : 5, -1e9, 1e9)
  }
  if (type === 'battery') {
    r.batteryCapacity = spec('mAh', 0, 0, 1e9)
    r.batteryInitialCharge = spec('%', 100, 0, 100)
  }
  return r
}
const cache = new Map<string, Record<string, Spec>>()
const emptySpecs: Record<string, Spec> = Object.freeze({})
// These schemas describe built-ins only. Avoid retaining arbitrary imported definition IDs.
export function specs(type: string) {
  const known = cache.get(type)
  if (known) return known
  const fields = describe(type)
  if (!Object.keys(fields).length) return emptySpecs
  for (const item of Object.values(fields)) Object.freeze(item)
  cache.set(type, Object.freeze(fields))
  return fields
}
export function params(p: Part, key: string) {
  if (p.housing && ['thermalMass', 'power', 'resAmbient', 'conductivity'].includes(key))
    return p.housing[key as keyof typeof p.housing]
  return p.params?.[key] ?? (cache.get(p.type) ?? specs(p.type))[key]?.default ?? 0
}
export const tuned = (p: Part, key: 'capacitance' | 'inductance') =>
  (params(p, key) * (params(p, 'tuning') || 100)) / 100
export const widthOf = (p: Part) => params(p, 'bits') || 1
export function parasitics(p: Part) {
  const b = bipolar.includes(p.type),
    control = b ? 'B' : 'G'
  return [
    { a: control, b: b ? 'E' : 'S', cap: params(p, 'ctrlCap') },
    { a: control, b: b ? 'C' : 'D', cap: params(p, 'reverseCap') },
  ].filter((v) => v.cap > 0)
}
export function validParams(p: Part) {
  const fields = specs(p.type)
  for (const [k, n] of Object.entries(p.params ?? {})) {
    const s = fields[k]
    if (!s || n < s.min || n > s.max || (s.integer && !Number.isInteger(n)) || !Number.isFinite(n))
      return false
  }
  const a = (k: string) => params(p, k)
  if (
    fields.junctionSlope &&
    p.type !== 'jfet' &&
    a(bipolar.includes(p.type) ? 'forward' : 'threshold') + a('junctionSlope') * (a('temp') - 25) <= 0
  )
    return false
  if (fields.offR && a('offR') <= a('onR')) return false
  if ((fields.vHigh && a('vHigh') <= a('vLow')) || (fields.vil && a('vih') <= a('vil'))) return false
  if (
    fields.wave &&
    (((a('rise') + a('fall')) * a('freq') > a('duty') / 100 + 1e-12 && a('wave') === 5) ||
      (a('wave') === 8 && (!p.samples || p.samples.length < 2)))
  )
    return false
  if (p.domain === 'analog' && ['input', 'output'].includes(p.type) && widthOf(p) !== 1) return false
  if (p.type === 'input' && (a('value') >= 2 ** widthOf(p) || a('initialValue') >= 2 ** widthOf(p)))
    return false
  return true
}
const prefixes: Record<string, number> = {
  p: -12,
  n: -9,
  µ: -6,
  μ: -6,
  u: -6,
  m: -3,
  c: -2,
  k: 3,
  K: 3,
  M: 6,
  G: 9,
  T: 12,
}
export function parseSI(text: string, unit = '') {
  let s = text.trim().replace(',', '.')
  if (unit && s.endsWith(unit)) s = s.slice(0, -unit.length).trim()
  const m = s.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([pnµμumckKMGT]?)$/i)
  return m ? Number(m[1]) * 10 ** (m[2] ? prefixes[m[2]] : 0) : NaN
}
export function eng(n: number, unit = '', digits = 4) {
  if (!Number.isFinite(n)) return '—'
  const power =
    n &&
    ['V', 'A', 'Ω', 'F', 'H', 's', 'Hz', 'W', 'm', 'S', 'K', 'J', 'N', 'N·m', 'rad/s', 'm/s'].includes(
      unit,
    )
      ? Math.max(-12, Math.min(12, Math.floor(Math.log10(Math.abs(n)) / 3) * 3))
      : 0
  const prefix = ['p', 'n', 'µ', 'm', '', 'k', 'M', 'G', 'T'][power / 3 + 4]
  return +(n / 10 ** power).toPrecision(digits) + (unit ? ' ' + prefix + unit : '')
}
