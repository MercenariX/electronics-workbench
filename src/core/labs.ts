import { part, wire, sheet, type Wire, type Sheet, type Part } from './model'
import type { Translate } from '../locales/catalog'
export function labSheet(mode: 'analog', t: Translate, highPass = false): Sheet {
  const parts: Part[] = [],
    wires: Wire[] = []
  function add(type: string, id: string, x: number, y: number, params?: Record<string, number>) {
    parts.push({ ...part(type, { x, y }, id), id, params })
  }
  function connect(a: string, b: string, via: number[][] = []) {
    const pin = (k: string) => {
      const [id, pin] = k.split('.')
      return { id, pin }
    }
    wires.push(
      wire(
        pin(a),
        pin(b),
        via.map(([x, y]) => ({ x, y })),
      ),
    )
  }
  add('acv', 'V1', -250, 0, { freq: 1000, amplitude: 5, wave: 1 })
  const series = highPass ? 'C1' : 'R1',
    shunt = highPass ? 'R1' : 'C1'
  add('resistor', 'R1', highPass ? 235 : 0, highPass ? -5 : -120, { resistance: 1000 })
  add('capacitor', 'C1', highPass ? 0 : 235, highPass ? -120 : -5, { capacitance: 1e-7 })
  add('ground', 'GND', 60, 155)
  add('scope', 'V2', 235, 120)
  connect('V1.P', series + '.P', [
    [-355, 0],
    [-355, -120],
  ])
  connect(series + '.N', shunt + '.P', [
    [135, -120],
    [135, -5],
  ])
  connect(shunt + '.P', 'V2.P', [
    [135, -5],
    [135, 120],
  ])
  connect('V1.N', 'GND.G', [
    [-145, 0],
    [-145, 155],
  ])
  connect(shunt + '.N', 'V2.N', [
    [340, -5],
    [340, 120],
  ])
  connect('V2.N', 'GND.G', [
    [340, 120],
    [340, 218],
    [-35, 218],
    [-35, 155],
  ])
  return { ...sheet(t(mode), { parts, wires }, { x: 0, y: 40, z: 0.88 }), mode, timestep: 1e-5 }
}
import { uid, type Definition } from './model'
import { portList } from './packages'
export function cmosLab() {
  const parts: Part[] = [],
    wires: Wire[] = []
  function add(type: string, id: string, x: number, y: number, flip = false) {
    parts.push({ ...part(type, { x, y }, id), id, flip })
  }
  function connect(a: string, b: string, via: number[][] = []) {
    const pin = (k: string) => {
      const [id, pin] = k.split('.')
      return { id, pin }
    }
    wires.push(
      wire(
        pin(a),
        pin(b),
        via.map(([x, y]) => ({ x, y })),
      ),
    )
  }
  add('logicDrive', 'A', -335, -110, true)
  add('logicDrive', 'B', -335, 160, true)
  add('pmos', 'Q1', -65, -160)
  add('pmos', 'Q2', -65, -25)
  add('nmos', 'Q3', -65, 110)
  add('nmos', 'Q4', -65, 245)
  add('dcv', 'VDD', 225, -170)
  add('logicSense', 'Y', 225, 50)
  add('ground', 'GND', 225, 275)
  connect('A.P', 'Q1.G', [
    [-225, -110],
    [-225, -160],
  ])
  connect('A.P', 'Q3.G', [
    [-225, -110],
    [-225, 110],
  ])
  connect('B.P', 'Q2.G', [
    [-175, 160],
    [-175, -25],
  ])
  connect('B.P', 'Q4.G', [
    [-175, 160],
    [-175, 245],
  ])
  connect('Q1.S', 'VDD.P', [
    [85, -145],
    [85, -170],
  ])
  connect('Q2.S', 'Q1.S', [
    [85, -10],
    [85, -145],
  ])
  connect('Q1.D', 'Q2.D', [
    [40, -175],
    [40, -40],
  ])
  connect('Q2.D', 'Q3.D', [
    [40, -40],
    [40, 95],
  ])
  connect('Q3.D', 'Y.P', [
    [40, 95],
    [40, 50],
  ])
  connect('Q3.S', 'Q4.D', [
    [40, 125],
    [40, 230],
  ])
  connect('Q4.S', 'GND.G', [
    [40, 260],
    [40, 275],
  ])
  connect('VDD.N', 'Y.N', [
    [350, -170],
    [350, 50],
  ])
  connect('Y.N', 'GND.G', [
    [350, 50],
    [350, 335],
    [125, 335],
    [125, 275],
  ])
  connect('A.N', 'B.N', [
    [-435, -110],
    [-435, 160],
  ])
  connect('B.N', 'GND.G', [
    [-435, 160],
    [-435, 335],
    [125, 335],
    [125, 275],
  ])
  const circuit = { parts: parts.splice(0), wires: wires.splice(0) }
  const d: Definition = {
    id: uid(),
    name: 'CMOS NAND',
    version: 1,
    description: '2 × PMOS · 2 × NMOS · 5 V',
    circuit,
    ports: portList(circuit),
    rules: [
      { when: '0-', then: '1' },
      { when: '10', then: '1' },
      { when: '11', then: '0' },
    ],
    bindings: [
      {
        name: 'Rds(on) · Q3',
        description: 'Q3',
        target: 'Q3',
        field: 'onR',
        value: 0.1,
        min: 0.001,
        max: 100,
      },
    ],
  }
  add('input', 'A', -200, -80)
  add('input', 'B', -200, 80)
  add('nand', 'U1', 0, 0)
  d.association = {
    base: 'nand',
    inputs: 2,
    pins: Object.fromEntries(d.ports.map((q) => [q.id, q.name])),
  }
  parts[2].impl = d.id
  add('output', 'Y', 200, 0)
  connect('A.Y', 'U1.A')
  connect('B.Y', 'U1.B')
  connect('U1.Y', 'Y.A')
  return { def: d, s: sheet(d.name, { parts, wires }) }
}
