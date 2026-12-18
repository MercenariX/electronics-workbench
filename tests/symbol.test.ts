import assert from 'node:assert/strict'
import test from 'node:test'
import { part, wire, geometry, partSize, pinsFor, library, type Definition } from '../src/core/model'
import { defaultSymbol, symbolGeometry, pinPlacement, cleanPins, pngSchema } from '../src/core/symbol'
import { portList, bundle, serialize, readFile } from '../src/core/packages'
const device = (type: string, id: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
test('pin identity and normal to edge survive mirror, rotation, scaling and reload', () => {
  const circuit = {
    parts: [device('input', 'X'), device('output', 'Y')],
    wires: [wire({ id: 'X', pin: 'Y' }, { id: 'Y', pin: 'A' })],
  }
  const ports = portList(circuit),
    symbol = defaultSymbol()
  symbol.pins[ports[0].id] = { edge: 'topEdge', at: 30 }
  const def: Definition = {
    name: 'Block',
    id: 'custom',
    description: '',
    version: 1,
    ports,
    circuit,
    symbol,
  }
  const p = {
    ...device('custom', 'U'),
    flip: true,
    turn: 1 as const,
    graphic: { x: 0.7, y: 1.5, locked: false },
  }
  const lib = library([def])
  const a = { ...device('input', 'A'), x: 300, y: 100 }
  const w = wire({ id: 'A', pin: 'Y' }, { id: p.id, pin: ports[0].id })
  const c = { parts: [a, p], wires: [w] }
  const g = geometry(c, lib)
  const pin = g.pins.get('U.' + ports[0].id)!
  assert.equal(pin.x, 90)
  assert.equal(pin.exit!.x, 1)
  assert.ok(g.routes.get(w.id)!.at(-2)!.x > pin.x)
  const pkg = readFile(serialize(bundle(c, lib)))
  assert.deepEqual(pkg.defs[0].symbol, symbol)
  symbol.pins.ghost = { edge: 'topEdge', at: 10 }
  assert.throws(() => serialize(bundle(c, lib)))
  assert.ok(!cleanPins(symbol, ports).pins.ghost)
})
test('pin lanes expand, reserve stable ordering and reject overlapping contacts', () => {
  const c = { parts: Array.from({ length: 12 }, (_, i) => device('input', 'A' + i)), wires: [] }
  const ports = portList(c)
  const symbol = defaultSymbol()
  symbol.in = { edge: 'bottomEdge', start: 10, end: 70 }
  const d: Definition = {
    id: 'custom',
    version: 1,
    name: 'test',
    description: '',
    ports,
    circuit: c,
    symbol,
  }
  const l = library([d]),
    p = device('custom', 'U')
  assert.equal(partSize(p, l).w, 598)
  const pins = pinsFor(p, l)
  assert.equal(pins[1].x - pins[0].x, 30)
  assert.equal(pins[0].id, ports[0].id)
  symbol.expand = false
  assert.equal(symbolGeometry(symbol, ports).valid, false)
  assert.equal(pinPlacement(0, -60, 200, 120).edge, 'topEdge')
  assert.equal(pngSchema.safeParse('data:image/svg+xml,hello').success, false)
})
