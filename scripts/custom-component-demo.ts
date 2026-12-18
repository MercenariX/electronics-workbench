import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { example } from '../src/core/example'
import { part, project, sheet, wire, type Definition } from '../src/core/model'
import { portList, serialize, readFile } from '../src/core/packages'
import { defaultSymbol, pngSize, symbolGeometry } from '../src/core/symbol'

const [out, croppedPng] = process.argv.slice(2)
if (!out || !croppedPng)
  throw new Error(
    'Usage: node --import tsx scripts/custom-component-demo.ts <output folder> <alpha-cropped png>',
  )
// Mirror the actual editable schematic, not only the external artwork.
const original = example().sheets[0].circuit
const circuit = {
  parts: original.parts.map((p) => ({ ...p, x: -p.x, flip: true })),
  wires: original.wires.map((w) => ({ ...w, via: w.via.map(({ x, y }) => ({ x: -x, y })) })),
}
const ports = portList(circuit).map((p) => ({ ...p, id: 'port-' + p.name }))
const image = 'data:image/png;base64,' + readFileSync(croppedPng).toString('base64')
const def: Definition = {
  id: 'custom-full-adder-demo',
  version: 1,
  name: 'Σ1 Full Adder',
  description: 'Original transparent artwork bound to two XOR gates, two AND gates and one OR gate.',
  circuit,
  ports,
  image,
  symbol: {
    ...defaultSymbol(),
    artwork: pngSize(image),
    showName: false,
    in: { edge: 'rightEdge', start: 0, end: 100 },
    out: { edge: 'leftEdge', start: 0, end: 100 },
  },
  bindings: [
    {
      name: 'Sum propagation delay',
      description: 'Delay of the final XOR on Sum only',
      target: 'U2',
      field: 'propDelay',
      value: 0,
      min: 0,
      max: 1e-6,
    },
  ],
}
const p = (type: string, id: string, x: number, y: number) => ({ ...part(type, { x, y }, id), id })
const footprint = symbolGeometry(def.symbol!, ports)
const emitTerminal = (q: (typeof footprint.pins)[number]) => {
  const type = q.dir === 'in' ? 'input' : 'output'
  const x = q.dir === 'in' ? 378 : -378
  return { ...p(type, q.name, x, q.y), flip: true, level: q.name === 'A' || q.name === 'B' ? 1 : 0 }
}
const inputs = footprint.pins.filter((q) => q.dir === 'in').map(emitTerminal)
const outputs = footprint.pins.filter((q) => q.dir === 'out').map(emitTerminal)
const U = p(def.id, 'ADD1', 0, 0)
const parts = [...inputs, U, ...outputs]
const wires = [
  ...inputs.map((p) => wire({ id: p.id, pin: 'Y' }, { id: U.id, pin: 'port-' + p.id })),
  ...outputs.map((p) => wire({ id: U.id, pin: 'port-' + p.id }, { id: p.id, pin: 'A' })),
]
const doc = project('Σ1 Full Adder Demo', sheet('Try the full adder', { parts, wires }))
doc.defs.push(def)
const result = serialize(doc)
readFile(result)
writeFileSync(join(out, 'Png-Component-Demo.ewb'), result)
