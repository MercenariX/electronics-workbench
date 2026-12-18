import { Diagram } from './kit'
import { lanes, chipPins, type LogicChip } from '../logicChips'
import { logicPins } from '../devices'
import type { Translate } from '../../locales/catalog'
export const counterExamples = [
  'ripple4Ex',
  'ripple8Ex',
  'syncEx',
  'upDownEx',
  'decadeEx',
  'grayEx',
  'johnsonEx',
  'ringEx',
] as const
export const shiftExamples = ['sipoEx', 'pisoEx', 'universalEx'] as const
export const cpuExamples = ['strobeEx', 'tdCountEx', 'tdDownEx', 'tdUpDownEx', 'tdAddEx'] as const
export const combExamples = [
  'xorEx',
  'halfEx',
  'decodeEx',
  'encodeEx',
  'muxEx',
  'majorityEx',
  'segmentEx',
] as const
export const moreExamples = [
  ...counterExamples,
  ...shiftExamples,
  ...cpuExamples,
  ...combExamples,
  'trafficEx',
  'sramEx',
  'dramEx',
] as const
export type MoreExample = (typeof moreExamples)[number]
const programs: Record<(typeof cpuExamples)[number], number[]> = {
  strobeEx: [0xbf, 0xb0, 0xf0],
  tdCountEx: [0x90, 0x51, 0xf0],
  tdDownEx: [0x7f, 0x90, 0x5f, 0xf1],
  tdUpDownEx: [
    0xb0, 0xb1, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb7, 0xb6, 0xb5, 0xb4, 0xb3, 0xb2, 0xb1,
  ],
  tdAddEx: [0x90, 0x52, 0xf0],
}
export function logicExample(id: MoreExample, t: Translate) {
  const d = new Diagram(id, t)
  const inputs = (pins: string[], block: string, high: string[] = [], x = -290, spacing = 70) => {
    pins.forEach((pin, j) => {
      const y = (j - (pins.length - 1) / 2) * spacing
      const source = pin === 'CLK' ? d.clock(pin, x, y) : d.input(pin, x, y, high.includes(pin) ? 1 : 0)
      d.viaX(source, block + '.' + pin, x + 125 + Math.abs(j - (pins.length - 1) / 2) * 12)
    })
  }
  const outputs = (pins: string[], block: string, x = 300) => {
    pins.forEach((pin, j) => {
      const y = (j - (pins.length - 1) / 2) * 70
      d.place('output', pin, x, y)
      d.viaX(block + '.' + pin, pin + '.A', x - 120 - Math.abs(j - (pins.length - 1) / 2) * 14)
    })
  }
  if (id === 'dramEx') {
    // One access transistor, storage capacitor and leakage. The word line
    // periodically connects the data rail; between pulses the cell discharges.
    d.device('pulse', 'WL', -220, 0, { freq: 2, amplitude: 8, duty: 25, wave: 5 }, 0, true)
    d.device('nmos', 'M', 0, 0, { onR: 10 })
    d.device('voltageRail', 'DATA', 300, -115, { dc: 5 }, 0, true)
    d.device('capacitor', 'C', 200, 150, { capacitance: 1e-6 }, 1)
    d.device('resistor', 'LEAK', 400, 150, { resistance: 330000 }, 1)
    d.place('ground', 'GND', 0, 300, { turn: 1 })
    d.connect('WL.P', 'M.G')
    d.connect('WL.N', 'GND.G', [-320, 0], [-320, 240])
    d.connect('DATA.P', 'M.D', [125, -115], [125, -15])
    d.connect('M.S', 'C.P', [200, 15])
    d.connect('C.P', 'LEAK.P', [200, 15], [400, 15])
    d.connect('C.N', 'GND.G', [200, 240])
    d.connect('LEAK.N', 'C.N', [400, 240], [200, 240])
    return d.analog(1 / 128)
  }
  if (id === 'ripple4Ex' || id === 'ripple8Ex') {
    const n = id === 'ripple4Ex' ? 4 : 8
    let prev = d.clock('CLK', -230, 30, n)
    for (let i = 0; i < n; i++) {
      const x = i * 335
      d.place('tff', 'T' + i, x, 0)
      d.place('high', 'H' + i, x - 135, -125)
      d.connect('H' + i + '.Y', 'T' + i + '.T', [x - 85, -30])
      d.connect(prev, 'T' + i + '.CLK')
      const q = 'T' + i + '.Q'
      d.place('output', 'Q' + i, x + 105, -115, { turn: 3 })
      d.connect(q, 'Q' + i + '.A', [x + 105, 0])
      if (i < n - 1) {
        d.place('not', 'N' + i, x + 174, 30)
        d.connect(q, 'N' + i + '.A', [x + 105, 0], [x + 105, 30])
        prev = 'N' + i + '.Y'
      }
    }
  } else if (id === 'ringEx') {
    const en = d.input('EN', -300, -100, 1),
      reset = d.input('RST', -300, 190),
      clk = d.clock('CLK', -300, 270)
    for (const [i, x] of [0, 420].entries()) {
      const k = 'CTR' + i
      d.device('ring4', k, x, 0)
      d.viaX(i ? 'CTR0.TC' : en, k + '.EN', x - 155)
      d.viaX(reset, k + '.RST', x - 135)
      d.viaX(clk, k + '.CLK', x - 110)
      d.place('output', 'Q' + i, x + 175, -20, { params: { bits: 4 } })
      lanes('Q').forEach((pin, j) => d.viaX(k + '.' + pin, 'Q' + i + '.A' + (j || ''), x + 75 + j * 9))
    }
  } else if (id === 'trafficEx') {
    const clk = d.clock('CLK', -350, 270)
    const reset = d.input('RST', -350, 0),
      en = d.input('EN', -350, -270, 1)
    for (const [i, pattern] of [0b00001111, 0b10000000, 0b01110000].entries()) {
      const y = (i - 1) * 185,
        k = 'SEQ' + i,
        out = ['RED', 'AMBER', 'GREEN'][i]
      d.device('sequence16', k, 0, y, { bitPattern: pattern, sequenceLength: 8 })
      d.viaX(en, k + '.EN', -215)
      d.viaX(reset, k + '.RST', -165)
      d.viaX(clk, k + '.CLK', -115)
      const led = d.place('output', out, 230, y - 15, {
        label: t((['redLamp', 'amberLamp', 'greenLamp'] as const)[i]),
        color: ['#ef4545', '#d79100', '#16ae58'][i],
      })
      d.connect(k + '.Y', led.id + '.A')
    }
  } else if (id in programs) {
    const program = programs[id as keyof typeof programs]
    d.device('program16', 'ROM', -330, -90, Object.fromEntries(program.map((v, i) => ['word' + i, v])))
    d.place('td4', 'CPU', 120, 0)
    d.bus('ROM.D', 'CPU.D', 8)
    d.place('instruction', 'OP', -80, -435)
    d.bus('ROM.D', 'OP.D', 8)
    for (let i = 0; i < 4; i++) {
      const p = 'CPU.PC' + i,
        a = 'ROM.A' + i
      const x = 305 - i * 16,
        y = -640 + i * 16,
        left = -500 + i * 16
      d.connect(p, a, [x, d.point(p).y], [x, y], [left, y], [left, d.point(a).y])
      d.viaX(d.input('IN' + i, -330, 90 + i * 75), 'CPU.IN' + i, -135 + i * 11)
    }
    d.viaX(d.input('RST', -330, 400), 'CPU.RST', -86)
    d.viaX(d.clock('CLK', -330, 475), 'CPU.CLK', -65)
    for (const k of ['O', 'A', 'B']) {
      const y = d.point('CPU.' + k + '0').y + 45
      d.place('sevenSegment', k, 480, y)
      d.bus('CPU.' + k, k + '.D')
      d.place('text', 'label' + k, 620, y, { label: k === 'O' ? 'OUT' : k })
    }
    d.output('CY', 480, 300, 'CPU.CY')
  } else if (id === 'sramEx') {
    d.place('sram16', 'RAM', 0, 0)
    inputs(chipPins.sram16[0], 'RAM', ['D0', 'D3', 'WE', 'OE'], -355, 60)
    outputs(lanes('Q'), 'RAM')
  } else if (id === 'sipoEx' || id === 'pisoEx' || id === 'universalEx') {
    d.place('shift4', 'REG', 0, 0)
    const pins = chipPins.shift4[0]
    if (id === 'sipoEx') {
      d.device('sequence16', 'SEQ', -420, -150, { bitPattern: 11, sequenceLength: 5 })
      d.connect(d.input('EN', -660, -180, 1), 'SEQ.EN')
      const rst = d.input('RST', -660, 175)
      const clk = d.clock('CLK', -660, 250)
      d.viaX(rst, 'SEQ.RST', -560)
      d.viaX(clk, 'SEQ.CLK', -535)
      d.viaX('SEQ.Y', 'REG.SI0', -220)
      d.viaX(rst, 'REG.RST', -165)
      d.viaX(clk, 'REG.CLK', -130)
      d.place('high', 'H', -220, 45)
      d.connect('H.Y', 'REG.S0')
      d.place('low', 'L', -220, -270)
      for (const k of ['D0', 'D1', 'D2', 'D3', 'SI3', 'S1']) d.viaX('L.Y', 'REG.' + k, -95)
    } else if (id === 'pisoEx') {
      inputs(pins.slice(0, 6), 'REG', ['D0', 'D2', 'D3'], -330, 65)
      d.viaX(d.input('LOAD', -330, 230, 1), 'REG.S1', -129)
      d.viaX(d.input('RST', -330, 300), 'REG.RST', -110)
      d.viaX(d.clock('CLK', -330, 370), 'REG.CLK', -90)
      d.place('high', 'H', -180, 45)
      d.connect('H.Y', 'REG.S0')
    } else inputs(pins, 'REG', ['D0', 'D2', 'D3', 'S0', 'S1'], -315, 65)
    outputs(id === 'pisoEx' ? ['Q3'] : lanes('Q'), 'REG')
  } else if (id === 'xorEx' || id === 'halfEx' || id === 'majorityEx') {
    const a = d.input('A', -370, -150, 1),
      b = d.input('B', -370, 0, 1)
    if (id === 'majorityEx') {
      const c = d.input('C', -370, 150, 0)
      d.device('or', 'SUM', 155, 0, { inputs: 3 })
      for (const [i, [j, k]] of [
        [a, b],
        [a, c],
        [b, c],
      ].entries()) {
        const y = (i - 1) * 155,
          key = 'G' + i
        d.place('and', key, -80, y)
        d.viaX(j, key + '.A', j === a ? -280 : -245)
        d.viaX(k, key + '.B', k === c ? -205 : -245)
        d.viaX(key + '.Y', 'SUM.' + 'ABC'[i], 45)
      }
      d.output('Y', 350, 0, 'SUM.Y')
    } else {
      for (const [j, k] of (id === 'xorEx' ? ['xor'] : ['xor', 'and']).entries()) {
        const key = 'G' + j,
          y = j * 180 - 90
        d.place(k, key, -55, y)
        d.viaX(a, key + '.A', -260)
        d.viaX(b, key + '.B', -200)
        d.output(j ? 'Carry' : 'Sum', 180, y, key + '.Y')
      }
    }
  } else if (id === 'decodeEx' || id === 'encodeEx' || id === 'muxEx' || id === 'segmentEx') {
    const type = { decodeEx: 'decode2', encodeEx: 'encode4', muxEx: 'mux', segmentEx: 'hexDecoder' }[id]
    const [ins, outs] = logicPins[type] ?? [['A', 'B', 'S'], ['Y']]
    d.place(type, 'U', 0, 0)
    inputs(ins, 'U', [ins[0], ins[2]])
    if (id === 'segmentEx') {
      d.place('segLED', 'LED', 260, 0)
      outs.forEach((k) => d.connect('U.' + k, 'LED.' + k))
    } else outputs(outs, 'U')
  } else {
    const kind: Record<string, LogicChip | 'count4'> = {
      syncEx: 'count4',
      upDownEx: 'countDir',
      decadeEx: 'countDec',
      johnsonEx: 'johnson4',
      grayEx: 'count4',
    }
    const type = kind[id]
    if (!type) throw Error('Unknown example ' + id)
    d.place(type, 'CTR', 0, 0)
    inputs(logicPins[type][0], 'CTR', ['EN'])
    if (id === 'grayEx') {
      for (let i = 0; i < 3; i++) {
        const y = (i - 1) * 125 - 60
        d.place('xor', 'X' + i, 280, y)
        d.viaX('CTR.Q' + i, 'X' + i + '.A', 100 + 25 * i)
        d.viaX('CTR.Q' + (i + 1), 'X' + i + '.B', 125 + 25 * i)
        d.output('G' + i, 500, y, 'X' + i + '.Y')
      }
      d.place('output', 'G3', 500, 185)
      d.viaX('CTR.Q3', 'G3.A', 175)
    } else outputs(lanes('Q'), 'CTR')
  }
  return d.digital()
}
