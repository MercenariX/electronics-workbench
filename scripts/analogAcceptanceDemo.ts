import { readFileSync, writeFileSync } from 'node:fs'
import { geometry, part, sheet, wire, wireSegmentKey, type Part, type Wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'

const [directionFile, output] = process.argv.slice(2)
if (!directionFile || !output)
  throw new Error(
    'Usage: node --import tsx scripts/analogAcceptanceDemo.ts <current-direction.ewb> <output.ewb>',
  )
const doc = readFile(readFileSync(directionFile, 'utf8'))
if (doc.format !== 'ewb') throw new Error('Expected an EWB project')
const annotation = (id: string, x: number, y: number, caption: string) => ({
  ...part('text', { x, y }, id, caption),
  id,
})
const first = doc.sheets[0]
first.name = '1. Постійний струм: три гілки'
first.circuit.parts.push(
  annotation(
    'CheckDC',
    -25,
    -205,
    'Analog → Run (F5). Червоний: −5 мА; зелений: +2,5 мА (від початку кожного проводу).',
  ),
  annotation(
    'OpenDC',
    -25,
    -164,
    'На розімкненій гілці: +5 В, 0 А; провід сірий. Нульовий потенціал не означає нульовий струм.',
  ),
)
const dcGeometry = geometry(first.circuit, new Map())
for (const id of ['P5', 'OPEN5']) {
  const w = first.circuit.wires.find((wire) => wire.id === id)!
  const line = dcGeometry.routes.get(id)!
  // Label the open circuit close to its resistor, away from the negative source annotation.
  const index = id === 'OPEN5' ? line.length - 2 : 0
  w.readouts = { [wireSegmentKey(line[index], line[index + 1])]: { voltage: true, current: true } }
}
const make = (
  type: string,
  id: string,
  label: string,
  x: number,
  y: number,
  params?: Part['params'],
) => ({ ...part(type, { x, y }, id, label), id, params })
const rc = {
  parts: [
    make('voltageRail', 'VRC', '5 В', -300, -100, { dc: 5, impedance: 0.01 }),
    make('resistor', 'RRC', 'R = 999,99 Ом', 0, -100, { resistance: 999.99 }),
    {
      ...make('capacitor', 'CRC', 'C = 1 мкФ', 270, 0, { capacitance: 1e-6, esr: 0, initialV: 0 }),
      turn: 1,
    },
    make('ground', 'GRC', '0 В', 330, 125),
    annotation(
      'CheckRC',
      5,
      -230,
      'Analog → Step (F6). 25 натискань × 8 відліків × 5 мкс = 1 мс. Вибери конденсатор і подивись напругу.',
    ),
    annotation(
      'ExpectedRC',
      5,
      -180,
      'Очікування: ≈3,16 В (63,2% від 5 В) в 1 мс; чисельний крок дає приблизно 3,156 В.',
    ),
  ],
  wires: [
    { ...wire({ id: 'VRC', pin: 'P' }, { id: 'RRC', pin: 'P' }), id: 'DriveRC' },
    { ...wire({ id: 'RRC', pin: 'N' }, { id: 'CRC', pin: 'P' }, [{ x: 270, y: -100 }]), id: 'NodeRC' },
    { ...wire({ id: 'CRC', pin: 'N' }, { id: 'GRC', pin: 'G' }, [{ x: 270, y: 125 }]), id: 'RefRC' },
  ] satisfies Wire[],
}
const route = geometry(rc, new Map()).routes.get('NodeRC')!
rc.wires[1] = { ...rc.wires[1], readouts: { [wireSegmentKey(route[0], route[1])]: { voltage: true } } }
doc.sheets.push({ ...sheet('2. RC: заряд за одну сталу часу', rc), mode: 'analog', timestep: 5e-6 })
doc.name = 'Перевірка Analog: три гілки та RC'
writeFileSync(output, serialize(doc))
