import assert from 'node:assert/strict'
import test from 'node:test'
import { part, wire } from '../src/core/model'
import { analog } from '../src/simulation/analog'
import { wirePalette } from '../src/ui/currentAppearance'

const { currentTint } = wirePalette({ black: true, dark: true })
test('light paper uses dark current, logic and voltage colors with the same polarity', () => {
  const paper = wirePalette({ black: false, dark: false })
  assert.equal(paper.currentTint(0.001), '#007137')
  assert.equal(paper.currentTint(-0.001), '#c52039')
  assert.equal(paper.signalTint('1'), paper.currentTint(0.001))
  assert.equal(paper.signalTint('1', 5), paper.voltageTint(5))
  assert.equal(paper.voltageTint(5), 'rgb(0,100,94)')
  assert.equal(paper.voltageTint(-5), 'rgb(181,12,82)')
  assert.equal(paper.voltageTint(0), '#808080')
  assert.equal(paper.currentTint(undefined), '#808080')
})

test('wire colors use the sign of resolved conventional current, not voltage or logic', () => {
  assert.equal(currentTint(undefined), '#808080')
  assert.equal(currentTint(NaN), '#808080')
  assert.equal(currentTint(0), '#808080')
  assert.equal(currentTint(-1e-10), '#808080')
  assert.equal(currentTint(0.002), '#42ff72')
  assert.equal(currentTint(-0.002), '#ff354b')
})

test('pin current is device-stamped into its terminal, not a wire subtree total', () => {
  const device = (type: string, id: string) => ({ ...part(type, { x: 0, y: 0 }, id), id })
  const link = (a: string, ap: string, b: string, bp: string) =>
    wire({ id: a, pin: ap }, { id: b, pin: bp })
  const circuit = {
    parts: [device('voltageRail', 'V'), device('resistor', 'R'), device('ground', 'G')],
    wires: [link('R', 'P', 'V', 'P'), link('R', 'N', 'G', 'G')],
  }
  const sample = analog(circuit, new Map(), 0, Infinity)
  const load = sample.readings.get('R')!.i
  assert.ok(load > 0)
  assert.equal(sample.pinCurrents!.get('R.P'), load)
  assert.equal(sample.pinCurrents!.get('R.N'), -load)
  assert.ok(Math.abs(sample.pinCurrents!.get('V.P')! + load) < 1e-9)
  assert.equal(sample.flow.get(circuit.wires[0].id), -load)
  assert.equal(sample.flow.get(circuit.wires[1].id), load)
})

const device = (type: string, id: string) => ({
  ...part(type, { x: 0, y: 0 }, id),
  id,
  ...(type === 'junction' ? { domain: 'analog' as const } : {}),
})
const connect = (a: string, b: string, id: string) => {
  const pin = (s: string) => {
    const [id, pin] = s.split('.')
    return { id, pin }
  }
  return { ...wire(pin(a), pin(b)), id }
}
test('a wire loop leaves only its own split unknown, with unique currents up- and downstream', () => {
  const c = {
    parts: [
      device('voltageRail', 'V'),
      device('resistor', 'R'),
      device('ground', 'G'),
      ...['A', 'B', 'C'].map((id) => device('junction', id)),
    ],
    wires: [
      connect('V.P', 'A.J', 'feed'),
      connect('A.J', 'B.J', 'ab'),
      connect('B.J', 'C.J', 'bc'),
      connect('C.J', 'A.J', 'ca'),
      connect('R.P', 'C.J', 'load'),
      connect('R.N', 'G.G', 'return'),
    ],
  }
  for (const variant of [c, { parts: c.parts.slice().reverse(), wires: c.wires.slice().reverse() }]) {
    const { readings, flow } = analog(variant, new Map(), 0, Infinity)
    const amps = readings.get('R')!.i
    assert.ok(amps > 0.00499)
    assert.deepEqual([...flow.keys()].sort(), ['feed', 'load', 'return'])
    assert.ok(Math.abs(flow.get('feed')! - amps) < 1e-10)
    assert.ok(Math.abs(flow.get('load')! + amps) < 1e-10)
    assert.equal(flow.get('return'), amps)
  }
  c.wires.splice(1, 3, connect('A.J', 'C.J', 'a'), connect('A.J', 'C.J', 'b'))
  const { flow } = analog(c, new Map(), 0, Infinity)
  assert.deepEqual([...flow.keys()].sort(), ['feed', 'load', 'return'])
})

test('multiple ground ties leave the load branch current unique', () => {
  const c = {
    parts: [
      device('ground', 'GG'),
      device('ground', 'G'),
      device('junction', 'J'),
      device('resistor', 'R'),
      device('voltageRail', 'V'),
    ],
    wires: [
      connect('V.P', 'R.P', 'feed'),
      connect('J.J', 'R.N', 'return'),
      connect('G.G', 'J.J', 'first'),
      connect('J.J', 'GG.G', 'second'),
    ],
  }
  const { readings, flow } = analog(c, new Map(), 0, Infinity)
  assert.deepEqual([...flow.keys()].sort(), ['feed', 'return'])
  assert.equal(flow.get('return'), -readings.get('R')!.i)
})

test('cut-edge reduction handles a long hand-drawn path without recursion', () => {
  const nodes = Array.from({ length: 12000 }, (_, i) => device('junction', 'J' + i))
  const wires = nodes.map((p, i) => connect(i ? 'J' + (i - 1) + '.J' : 'V.P', p.id + '.J', 'W' + i))
  const c = {
    parts: [device('voltageRail', 'V'), device('resistor', 'R'), device('ground', 'G'), ...nodes],
    wires: [...wires, connect('J11999.J', 'R.P', 'load'), connect('R.N', 'G.G', 'return')],
  }
  const { flow } = analog(c, new Map(), 0, Infinity)
  assert.equal(flow.size, 12002)
  assert.equal(flow.get('W0'), flow.get('load'))
})
