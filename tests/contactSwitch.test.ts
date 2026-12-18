import assert from 'node:assert/strict'
import { test } from 'node:test'
import { empty, library, part, pinsFor, project, sheet, wire } from '../src/core/model'
import { readFile, serialize } from '../src/core/packages'
import { analog } from '../src/simulation/analog'

test('sealed native switched contacts route independent known loads after save and reopen', () => {
  for (const kind of ['spdt', 'dpdt', 'mbb', 'crossSwitch']) {
    const c = empty(),
      l = library([])
    const make = (type: string, id: string, params?: Record<string, number>) => {
      const p = { ...part(type, { x: 0, y: 0 }, id), id, params }
      c.parts.push(p)
      return p
    }
    const link = (id: string, pin: string, to: string, dest: string) =>
      c.wires.push(wire({ id, pin }, { id: to, pin: dest }))
    make('ground', 'G')
    const sw = make(kind, 'SW')
    const pinIds =
      kind === 'dpdt'
        ? ['C1', 'C2', 'A1', 'B1', 'A2', 'B2']
        : kind === 'crossSwitch'
          ? ['A', 'B', 'C', 'D']
          : ['COM', 'A', 'B']
    assert.deepEqual(
      pinsFor(sw, l).map((p) => p.id),
      pinIds,
    )
    const sources: [string, number][] =
      kind === 'dpdt'
        ? [
            ['C1', 5],
            ['C2', -5],
          ]
        : kind === 'crossSwitch'
          ? [
              ['A', 5],
              ['B', -5],
            ]
          : [['COM', 5]]
    for (const [common, dc] of sources) {
      make('voltageRail', 'V' + common, { dc, impedance: 0.01 })
      link('V' + common, 'P', 'SW', common)
    }
    const loads =
      kind === 'dpdt' ? ['A1', 'B1', 'A2', 'B2'] : kind === 'crossSwitch' ? ['C', 'D'] : ['A', 'B']
    for (const pin of loads) {
      make('resistor', 'R' + pin, { resistance: 1000 })
      link('SW', pin, 'R' + pin, 'P')
      link('R' + pin, 'N', 'G', 'G')
    }
    const cases =
      kind === 'dpdt'
        ? [
            [5, 0, -5, 0],
            [0, 5, 0, -5],
          ]
        : kind === 'crossSwitch'
          ? [
              [5, -5],
              [-5, 5],
            ]
          : kind === 'mbb'
            ? [
                [5, 0],
                [5, 5],
                [0, 5],
                [5, 5],
              ]
            : [
                [5, 0],
                [0, 5],
              ]
    for (let switchPosition = 0; switchPosition < cases.length; switchPosition++) {
      sw.params = { switchPosition, onR: 0.01 }
      const saved = readFile(serialize(project('Switches', sheet('Circuit', c))))
      if (saved.format !== 'ewb') throw Error('expected project')
      const s = analog(saved.sheets[0].circuit, l, 0, Infinity)
      for (const [j, pin] of loads.entries()) {
        const actual = s.readings.get('R' + pin)!
        assert.ok(
          Math.abs(actual.v - cases[switchPosition][j]) < 0.001,
          kind + ' position ' + switchPosition + ' ' + pin,
        )
        assert.ok(Math.abs(actual.i - cases[switchPosition][j] / 1000) < 1e-6)
      }
    }
  }
})
