import { type Part, type Lib, type Port, part, wire, pinsFor, partDomain } from '../core/model'
import { type GeneratorResult, generateTable } from './verification'
import { replacement } from '../core/revisions'
import { isBridge } from './bridge'

export function capability(p: Part, l: Lib) {
  const d = l.get(p.impl ?? p.type)
  if (!d) return 'native'
  if (d.kind === 'analog') return 'electricalModel'
  if (d.useTable) return 'truth'
  return isBridge(d.circuit) ? 'dcLogicModel' : 'structuralModel'
}
// Exercise an alternative through its actual external pins. This also catches
// incorrect permutations in behavioral tables and DC-backed implementations.
export type Contract =
  | Extract<GeneratorResult, { issue: unknown }>
  | { issue: 'terminalOnly' | 'incompatiblePins' }
  | { input: string; actual: string; expected: string }
  | { cases: number }
export function contract(p: Part, l: Lib): Contract | undefined {
  if (!p.impl && !p.rules) return
  if (partDomain(p, l) === 'analog') return { issue: 'terminalOnly' } as const
  const reference = replacement(p, p.type, l).next
  if (!reference) return { issue: 'incompatiblePins' } as const
  const pins = pinsFor(p, l)
  const ports: Port[] = pins.map((q, i) => ({
    id: 'port' + i,
    name: q.name,
    dir: q.dir,
    target: { id: 'signal' + i, pin: q.dir === 'in' ? 'Y' : 'A' },
  }))
  const drivers = pins.map((q, i) => ({
    ...part(q.dir === 'in' ? 'input' : 'output', { x: 0, y: 0 }, q.name),
    id: 'signal' + i,
  }))
  const wires = pins.map((q, i) => wire({ id: 'device', pin: q.id }, ports[i].target))
  const run = (o: Part) =>
    generateTable({ parts: [...drivers, { ...o, id: 'device' }], wires }, l, ports, [], 10)
  const expected = run(reference)
  if ('issue' in expected) return expected
  const actual = run(p)
  if ('issue' in actual) return actual
  for (const [i, row] of expected.rows.entries()) {
    const then = actual.rows[i].then
    if (then !== row.then || then.includes('X'))
      return { input: row.when, expected: row.then, actual: then }
  }
  return { cases: actual.cases }
}
