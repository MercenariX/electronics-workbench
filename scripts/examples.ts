import { mkdirSync, writeFileSync } from 'node:fs'
import { part, wire, sheet, project, library, type Part, type Sheet } from '../src/core/model'
import { bundle, readFile, serialize } from '../src/core/packages'
import { importSpice } from '../src/core/spice'
import { labSheet, cmosLab } from '../src/core/labs'
import { translate } from '../src/locales/catalog'
import { operatingPoint, acSweep } from '../src/simulation/frequency'
import { verifyRules } from '../src/simulation/verification'
import assert from 'node:assert/strict'

const t = translate(0)
const { s: cmos, def } = cmosLab()
const filter = `* Two passive stages. Node 0 is the common return.
.SUBCKT Cascade IN OUT
X1 IN MID Pole
X2 MID OUT Pole
.ENDS Cascade

.SUBCKT Pole IN OUT
R1 IN OUT 1k
C1 OUT 0 100n
.ENDS Pole
.END`
const imported = importSpice(filter)
const [pole, cascade] = imported.defs
pole.bindings = [
  {
    target: pole.circuit.parts.find((p) => p.ref === 'R1')!.id,
    field: 'resistance',
    value: 1000,
    min: 100,
    max: 10000,
    name: 'R',
    description: 'Series resistance in ohms',
    allowed: [100, 220, 470, 1000, 2200, 4700, 10000],
  },
]
const l = library([def, pole, cascade])
const device = (type: string, id: string, x: number, y: number, params?: Part['params']): Part => ({
  ...part(type, { x, y }, id),
  id,
  params,
})
const link = (a: string, b: string, via: number[][] = []) => {
  const pin = (s: string) => {
    const [id, pin] = s.split('.')
    return { id, pin }
  }
  return wire(
    pin(a),
    pin(b),
    via.map(([x, y]) => ({ x, y })),
  )
}

const source = device('acv', 'V1', -270, 0, { freq: 1000, amplitude: 3, wave: 0 })
source.flip = true
const cascadeSheet: Sheet = {
  ...sheet(
    'Two-stage filter',
    {
      parts: [
        source,
        device(cascade.id, 'U1', 0, 0),
        device('scope', 'V2', 270, 0),
        device('ground', 'GND', 60, 160),
      ],
      wires: [
        link('V1.P', 'U1.' + cascade.ports[0].id),
        link('U1.' + cascade.ports[1].id, 'V2.P'),
        link('V1.N', 'GND.G', [
          [-375, 0],
          [-375, 160],
        ]),
        link('V2.N', 'GND.G', [
          [375, 0],
          [375, 160],
        ]),
      ],
    },
    { x: 0, y: 50, z: 0.89 },
  ),
  mode: 'analog',
  timestep: 5e-6,
}

const ac = labSheet('analog', t)
ac.name = 'RC step response'
const doc = project('Workbench Labs', ac)
doc.sheets = [ac, cascadeSheet, cmos]
doc.defs = [...l.values()]
const data = serialize(doc)
const reopened = readFile(data)
assert.equal(reopened.format, 'ewb')
assert.equal(reopened.defs.length, 3)
assert.equal(reopened.sheets.length, 3)

// The second stage loads the first. H(s) = 1 / (1 + 3sRC + (sRC)^2).
const bias = operatingPoint(cascadeSheet.circuit, l)
const gain = acSweep(bias, 'V1', 'V2.P', 'V2.N', 1000, 10000, 2)[0].gain
const wc = 2 * Math.PI * 1000 * 0.0001
assert.ok(Math.abs(gain - 1 / Math.hypot(1 - wc * wc, 3 * wc)) < 0.0001)
assert.equal(verifyRules(def.circuit, l, def.ports, def.bindings!, def.rules!), 'checkedTable')
const packedFilter = serialize(bundle(cascadeSheet.circuit, l))
const packedGate = serialize(bundle(cmos.circuit, l))
assert.equal(readFile(packedFilter).defs.length, 2)
assert.equal(readFile(packedGate).defs.length, 1)

mkdirSync('examples', { recursive: true })
writeFileSync('examples/Workbench-Labs.ewb', data)
writeFileSync('examples/Cascade.lib', filter + '\n')
writeFileSync('examples/Filter.ewbs', packedFilter)
writeFileSync('examples/CMOS-NAND.ewbs', packedGate)
console.log('Three sheets and two standalone packages verified. Cascade gain at 1 kHz', gain)

const digit = device('sevenSegment', 'HEX1', 145, 0)
const buttons = Array.from({ length: 4 }, (_, i) => {
  const input = device('input', 'B' + i, -145, 100 * (i - 1.5))
  input.level = (i % 2) as 0 | 1
  return input
})
const display = sheet('Hex display', {
  parts: [...buttons, digit],
  wires: buttons.map((p, i) =>
    link(p.id + '.Y', 'HEX1.D' + i, [
      [i % 2 ? 30 : -30, p.y],
      [i % 2 ? 30 : -30, 30 * (i - 1.5)],
    ]),
  ),
})
const soundDemo = (name: string, type: string, params: Part['params'], freq?: number): Sheet => {
  const supply = device(
    freq ? 'acv' : 'dcv',
    'V1',
    -140,
    0,
    freq ? { freq, wave: 0, amplitude: 0.8 } : { dc: 5 },
  )
  supply.flip = true
  const output = device(type, 'LS1', 140, 0, params)
  const zero = device('ground', 'GND', 0, 140)
  return {
    ...sheet(
      name,
      {
        parts: [supply, output, zero],
        wires: [
          link('V1.P', 'LS1.P'),
          link('V1.N', 'GND.G', [
            [-245, 0],
            [-245, 140],
          ]),
          link('LS1.N', 'GND.G', [
            [245, 0],
            [245, 220],
            [-60, 220],
          ]),
        ],
      },
      { x: 0, y: 60, z: 1.16 },
    ),
    mode: 'analog',
    timestep: 1e-5,
  }
}
const soundProject = project('Displays and sound', display)
soundProject.sheets.push(
  soundDemo('Speaker 440 Hz', 'speaker', { series: 8, inductance: 0.0005 }, 440),
  soundDemo('Passive buzzer', 'buzzer', { series: 16, inductance: 0.001 }, 973),
  soundDemo('Active buzzer', 'buzzer', { activeBuzzer: 1, activeR: 250, toneHz: 2200 }),
)
const demo = serialize(soundProject)
readFile(demo)
writeFileSync('examples/Displays-and-Sound.ewb', demo)
