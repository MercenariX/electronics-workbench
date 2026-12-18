import test from 'node:test'
import assert from 'node:assert/strict'
import { part, wire, library, type Circuit, type Part, type Definition } from '../src/core/model'
import { portList } from '../src/core/packages'
import { complete } from '../src/core/variants'
import { example } from '../src/core/example'
import { cmosLab } from '../src/core/labs'
import { ruleError, compactRules, rulesCSV, parseRules } from '../src/core/truth'
import { generateTable, tableRestriction, verifyRules } from '../src/simulation/verification'
import { table } from '../src/simulation/logic'
const t = (type: string, id: string): Part => ({ ...part(type, { x: 0, y: 0 }, id), id })
const w = (a: string, pin: string, b: string, q: string) => wire({ id: a, pin }, { id: b, pin: q })
const l = new Map()
test('full adder rows derive from actual ports, an input limit and a fresh graph with no mutation', () => {
  const c = example().sheets[0].circuit,
    original = structuredClone(c)
  const ports = portList(c)
  const [a, b, d, e, f] = ports
  const config = [d, a, b, f, e]
  assert.deepEqual(generateTable(c, l, ports, [], 2), { issue: 'combOnly' })
  const result = generateTable(c, l, config, [], 3)
  if ('issue' in result) throw Error(result.issue)
  assert.equal(result.cases, 8)
  for (const row of result.rows) {
    const n = [...row.when].filter((x) => x === '1').length
    assert.equal(row.then, n.toString(2).padStart(2, '0'))
  }
  assert.deepEqual(verifyRules(c, l, config, [], [{ when: '---', then: '00' }]), {
    input: '001',
    expected: '00',
    actual: '01',
  })
  assert.deepEqual(c, original)
})
test('CMOS DC truth table and sibling merges come from solved voltages', () => {
  const { def } = cmosLab()
  const r = generateTable(def.circuit, l, def.ports, def.bindings!, 8, true)
  if ('issue' in r) throw Error(r.issue)
  assert.deepEqual(r.rows, def.rules)
  assert.equal(r.unknown + r.floating, 0)
})
test('four-state CSV, disjoint coverage, conflict row numbers, and 32-bit masks', () => {
  const rows = [
    { when: '0', then: '1Z' },
    { when: '1', then: '00' },
    { when: 'Z', then: 'XX' },
    { when: 'X', then: 'Z0' },
  ]
  assert.deepEqual(parseRules(rulesCSV(rows, 1, 2), 1, 2), rows)
  assert.deepEqual(table(rows, ['Z']), ['X', 'X'])
  assert.ok(complete(rows, 1, 2))
  assert.deepEqual(
    ruleError(
      [
        { when: '--', then: '0' },
        { when: 'X1', then: '1' },
      ],
      2,
      1,
    ),
    { kind: 'rowConflict', index: 1, other: 2 },
  )
  assert.ok(
    !complete(
      [
        { when: 'X', then: '0' },
        { when: 'Z', then: '1' },
      ],
      1,
      1,
    ),
  )
  assert.throws(() => parseRules('when,then\n0,0\n0,X', 1, 1))
  assert.ok(
    complete(
      ['0', '1'].map((v) => ({ when: '-'.repeat(31) + v, then: v })),
      32,
      1,
    ),
  )
  assert.deepEqual(compactRules(['00', '01', '10', '11'].map((when) => ({ when, then: '1' }))), [
    { when: '--', then: '1' },
  ])
})
test('bounded enumeration supports ten inputs and correctly flags floating outputs and conflicting drives', () => {
  const c: Circuit = { parts: [t('input', 'A'), t('output', 'Z')], wires: [] }
  c.parts[0].params = { bits: 10 }
  const result = generateTable(c, l, portList(c), [], 10, true)
  if ('issue' in result) throw Error(result.issue)
  assert.equal(result.floating, 1024)
  assert.deepEqual(result.rows, [{ when: '----------', then: 'Z' }])
  c.parts[0].params = { bits: 1 }
  c.parts.push(t('high', 'H'))
  c.wires = [w('A', 'Y', 'Z', 'A'), w('H', 'Y', 'Z', 'A')]
  assert.deepEqual(generateTable(c, l, portList(c), []), { issue: 'conflict', input: '0' })
})
test('feedback and stateful/timed devices inside nested components are rejected', () => {
  const c: Circuit = {
    parts: [t('input', 'A'), t('nand', 'U'), t('output', 'Z')],
    wires: [w('U', 'Y', 'U', 'B'), w('U', 'Y', 'Z', 'A'), w('A', 'Y', 'U', 'A')],
  }
  const d: Definition = {
    id: 'cell',
    name: 'cell',
    description: '',
    version: 1,
    ports: portList(c),
    circuit: c,
  }
  const outer: Circuit = { parts: [t('cell', 'X')], wires: [] }
  assert.equal(tableRestriction(outer, library([d]), []), 'feedbackModel')
  c.wires.shift()
  c.parts[1].params = { propDelay: 1e-8 }
  assert.equal(tableRestriction(outer, library([d]), []), 'timedModel')
  c.parts.push(t('clock', 'CLK'))
  c.parts[1].params = {}
  assert.equal(tableRestriction(outer, library([d]), []), 'statefulModel')
})
