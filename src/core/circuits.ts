import { part, wire, sheet, type Part, type Circuit, type Sheet } from './model'
import { moreExamples, logicExample, type MoreExample } from './examples/logic'
import { labSheet } from './labs'
import { example } from './example'
import type { Key, Translate } from '../locales/catalog'

export const circuitGroups = {
  simpleCircuits: ['dividerExample', 'resistorBank', 'rcExample', 'rcHighPass', 'ledExample'],
  transistorCircuits: ['nmos', 'pmos', 'mosSwitch'],
  blocks: ['fullAdderExample'],
  flipFlops: ['srExample', 'clockedSrExample', 'masterExample', 'dExample', 'jkExample'],
  dividers: ['divTwo', 'divThree'],
  nativeExamples: moreExamples,
} as const satisfies Partial<Record<Key, readonly Key[]>>
export type ExampleId = (typeof circuitGroups)[keyof typeof circuitGroups][number]

// All examples use editable components and the normal simulation engines.
export function buildExample(id: ExampleId, t: Translate): Sheet {
  if (moreExamples.some((k) => k === id)) return logicExample(id as MoreExample, t)
  if (id === 'rcExample' || id === 'rcHighPass') {
    const example = labSheet('analog', t, id === 'rcHighPass')
    const drive = example.circuit.parts.find((p) => p.type === 'acv')!
    drive.params = { ...drive.params, wave: 0 }
    return { ...example, name: t(id) }
  }
  if (id === 'fullAdderExample') return { ...example().sheets[0], name: t(id) }
  const c: Circuit = { parts: [], wires: [] }
  function put(type: string, id: string, x: number, y: number, options: Partial<Part> = {}) {
    c.parts.push({ ...part(type, { x, y }, id), id, ...options })
  }
  function connect(a: string, b: string, ...via: [number, number][]) {
    const pin = (v: string) => {
      const [id, pin] = v.split('.')
      return { id, pin: pin ?? 'Y' }
    }
    c.wires.push(
      wire(
        pin(a),
        pin(b),
        via.map(([x, y]) => ({ x, y })),
      ),
    )
  }
  const result = (mode: 'digital' | 'analog' = 'digital', timestep?: number): Sheet => ({
    ...sheet(t(id), c),
    mode,
    timestep,
  })
  switch (id) {
    case 'resistorBank': {
      put('dcv', 'V1', -350, 0, { turn: 1, params: { dc: 5 } })
      put('ground', 'GND', -60, 422)
      put('junction', 'A', -120, -360, { domain: 'analog' })
      put('junction', 'B', 100, -360, { domain: 'analog' })
      put('junction', 'C', 100, -40, { domain: 'analog' })
      put('junction', 'D', 100, 40, { domain: 'analog' })
      put('junction', 'E', -120, 360, { domain: 'analog' })
      put('junction', 'F', 100, 360, { domain: 'analog' })
      connect('V1.P', 'A.J', [-350, -360])
      connect('A.J', 'B.J')
      connect('C.J', 'D.J')
      connect('F.J', 'E.J')
      connect('E.J', 'V1.N', [-350, 360])
      connect('E.J', 'GND.G')
      ;[100, 400, 800, 600, 200, 0].forEach((resistance, j) => {
        const x = [-120, 100, 320][j % 3],
          upper = j < 3
        const s = 'S' + (j + 1),
          r = 'R' + (j + 1)
        put('switcher', s, x, upper ? -280 : 120, { turn: 1, params: { closed: [1, 1, 0, 0, 1, 0][j] } })
        if (resistance) {
          put('resistor', r, x, upper ? -120 : 280, { turn: 1, params: { resistance } })
          connect(s + '.N', r + '.P')
        }
        const left = j % 3 === 0
        const bend = (left && !upper) || j % 3 === 2
        connect(
          upper ? (left ? 'A.J' : 'B.J') : 'D.J',
          s + '.P',
          ...(bend ? [[x, upper ? -360 : 40] as [number, number]] : []),
        )
        const turn = (left && upper) || j % 3 === 2
        connect(
          (resistance ? r : s) + '.N',
          upper ? 'C.J' : left ? 'E.J' : 'F.J',
          ...(turn ? [[x, upper ? -40 : 360] as [number, number]] : []),
        )
      })
      return result('analog', 1e-5)
    }
    case 'dividerExample':
    case 'ledExample': {
      const flashing = id === 'ledExample'
      put(flashing ? 'pulse' : 'dcv', 'V1', -250, 10, {
        params: flashing ? { freq: 1, amplitude: 5, wave: 5, duty: 50 } : { dc: 5 },
      })
      put('resistor', 'R1', 0, -140, { params: { resistance: flashing ? 330 : 1000 } })
      put(flashing ? 'led' : 'resistor', flashing ? 'D1' : 'R2', 235, 10, { turn: 1 })
      put('ground', 'GND', 60, 180)
      const load = flashing ? 'D1' : 'R2'
      connect('V1.P', 'R1.P', [-350, 10], [-350, -140])
      connect('R1.N', load + '.P', [235, -140])
      connect(load + '.N', 'GND.G', [235, 125], [0, 125])
      connect('V1.N', 'GND.G', [0, 10])
      return result('analog', flashing ? 1 / 32 : 1e-5)
    }
    case 'nmos':
    case 'pmos':
    case 'mosSwitch': {
      const p = id === 'pmos',
        flashing = id === 'mosSwitch'
      put('dcv', 'V1', 250, -200, { params: { dc: 5 } })
      put('pulse', 'VG', -220, 0, { flip: true, params: { freq: 1, amplitude: 5, wave: 5, duty: 50 } })
      put(p ? 'pmos' : 'nmos', 'Q1', 0, 0)
      put('resistor', 'R1', 250, 0, { params: { resistance: flashing ? 330 : 1000 } })
      if (flashing) put('led', 'D1', 420, 0)
      put('ground', 'GND', 80, 210)
      connect('VG.P', 'Q1.G')
      connect('VG.N', 'GND.G', [-340, 0], [-340, 210])
      connect('V1.N', 'GND.G', [550, -200], [550, 275], [20, 275])
      connect('Q1.D', 'R1.P', [135, -15], [135, 0])
      if (p) {
        connect('Q1.S', 'V1.P', [100, 15], [100, -200])
        connect('R1.N', 'GND.G', [355, 0], [355, 155], [20, 155])
      } else {
        connect('Q1.S', 'GND.G', [100, 15], [100, 145], [20, 145])
        if (flashing) {
          connect('V1.P', 'D1.P', [145, -200], [145, -110], [340, -110], [340, 0])
          connect('D1.N', 'R1.N', [510, 0], [510, 95], [330, 95], [330, 0])
        } else connect('V1.P', 'R1.N', [140, -200], [140, -110], [370, -110], [370, 0])
      }
      return result('analog', 1 / 32)
    }
    case 'srExample':
    case 'clockedSrExample': {
      // Store the two outputs separately. Simultaneous set and reset is forbidden
      // and yields two high outputs until a valid set or reset restores the pair.
      const gated = id === 'clockedSrExample'
      for (const [j, sign] of [-1, 1].entries()) {
        const name = j ? 'R' : 'S',
          gate = 'G' + j,
          store = 'L' + j
        put('input', name, -470, sign * 165, { level: gated ? 0 : 1, label: gated ? '' : name + '̅' })
        put(gated ? 'and' : 'not', gate, -255, sign * 135)
        put('latch', store, 160, sign * 135, { level: j ? 1 : 0 })
        put('output', j ? 'Qbar' : 'Q', 360, sign * 135)
        connect(name, gate + (gated && j ? '.B' : '.A'))
        connect(gate, store + '.D', [-135, sign * 135], [-135, sign * 135 - 30])
        connect(gate, 'U1.' + (j ? 'B' : 'A'), [-135, sign * 135], [-135, sign * 30])
        connect('U1', store + '.EN', [75, 0], [75, sign * 135 + 30])
        connect(store + '.Q', (j ? 'Qbar' : 'Q') + '.A')
      }
      put('or', 'U1', -25, 0)
      if (gated) {
        put('clock', 'CLK', -470, 0)
        connect('CLK', 'G0.B', [-365, 0], [-365, -105])
        connect('CLK', 'G1.A', [-365, 0], [-365, 105])
      }
      break
    }
    case 'masterExample':
      put('input', 'D', -355, -60, { level: 1 })
      put('clock', 'CLK', -355, 100)
      put('latch', 'M', -130, -30)
      put('not', 'U1', -130, 100)
      put('latch', 'S', 100, 0)
      put('output', 'Q', 290, 0)
      connect('D', 'M.D')
      connect('CLK', 'M.EN', [-255, 100], [-255, 0])
      connect('CLK', 'U1.A')
      connect('M.Q', 'S.D')
      connect('U1', 'S.EN', [-15, 100], [-15, 30])
      connect('S.Q', 'Q.A')
      break
    case 'divTwo':
    case 'dExample': {
      const divide = id === 'divTwo'
      put(divide ? 'high' : 'input', divide ? 'VCC' : 'D', -210, -30, { level: 1 })
      put('clock', 'CLK', -210, 70)
      put(divide ? 'tff' : 'dff', 'U1', 0, 0)
      put('output', 'Q', 200, 0)
      connect(divide ? 'VCC' : 'D', divide ? 'U1.T' : 'U1.D')
      connect('CLK', 'U1.CLK')
      connect('U1.Q', 'Q.A')
      break
    }
    case 'jkExample':
      // Q(next) = Q ? !K : J. Invert CLK so the D stage samples the falling edge.
      put('input', 'J', -415, -150, { level: 1 })
      put('input', 'K', -415, -35, { level: 1 })
      put('clock', 'CLK', -415, 155)
      put('not', 'U1', -225, -35)
      put('mux', 'U2', 0, -35)
      put('not', 'U3', 0, 155)
      put('dff', 'U4', 200, -5)
      put('output', 'Q', 405, -5)
      connect('J', 'U2.A', [-110, -150], [-110, -65])
      connect('K', 'U1.A')
      connect('U1', 'U2.B')
      connect('CLK', 'U3.A')
      connect('U2', 'U4.D')
      connect('U3', 'U4.CLK', [110, 155], [110, 25])
      connect('U4.Q', 'U2.S', [300, -5], [300, 80], [-115, 80], [-115, -5])
      connect('U4.Q', 'Q.A')
      break
    case 'divThree':
      put('nor', 'U1', -285, -35)
      put('dff', 'U2', -55, -5)
      put('dff', 'U3', 175, 25)
      put('clock', 'CLK', -285, 165)
      put('output', 'Q', 390, 25)
      connect('U1', 'U2.D')
      connect('U2.Q', 'U3.D')
      connect('CLK', 'U2.CLK', [-170, 165], [-170, 25])
      connect('CLK', 'U3.CLK', [65, 165], [65, 55])
      connect('U3.Q', 'Q.A')
      connect('U2.Q', 'U1.A', [45, -5], [45, -145], [-405, -145], [-405, -65])
      connect('U3.Q', 'U1.B', [280, 25], [280, -205], [-460, -205], [-460, -5])
      break
  }
  return result()
}
