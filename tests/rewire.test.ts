import assert from 'node:assert/strict'
import { test } from 'node:test'
import { part, wire, geometry, project, sheet, library } from '../src/core/model'
import { rewire } from '../src/core/rewire'
import { move, remove } from '../src/core/edit'
import { readFile, serialize } from '../src/core/packages'
import { simulate } from '../src/simulation/digital'

test('detaching one endpoint preserves the other, persists the loose end, and reconnects without leftovers', () => {
  const l = library([])
  const a = { ...part('input', { x: 0, y: 0 }, 'I1'), id: 'I1', level: 1 as const }
  const b = { ...part('output', { x: 240, y: 0 }, 'O1'), id: 'O1' }
  const d = { ...part('output', { x: 240, y: 160 }, 'O2'), id: 'O2' }
  const gnd = { ...part('ground', { x: 10, y: 100 }, 'G1'), id: 'G1' }
  const w = {
    ...wire({ id: 'I1', pin: 'Y' }, { id: 'O1', pin: 'A' }, [{ x: 140, y: 0 }]),
    label: 'net1',
    color: '#4455be',
  }
  const c = { parts: [a, b, d, gnd], wires: [w] }
  const geom = geometry(c, l)
  assert.equal(rewire(c, l, geom, w.id, 'b', b, w.b), c)
  assert.equal(rewire(c, l, geom, w.id, 'b', gnd, { id: 'G1', pin: 'G' }), c)
  assert.equal(rewire(c, l, geom, w.id, 'b', a, w.a), c)
  const detached = rewire(c, l, geom, w.id, 'b', { x: 210, y: 35 })
  const loose = detached.parts.find((p) => p.looseEnd)!
  assert.deepEqual([loose.x, loose.y, loose.domain], [210, 35, 'digital'])
  assert.deepEqual(detached.wires[0], { ...w, b: { id: loose.id, pin: 'J' } })
  const displaced = move(detached, ['O1'], { x: 150, y: 150 }, 0, l)
  assert.deepEqual(geometry(displaced, l).routes.get(w.id), geometry(detached, l).routes.get(w.id))
  const opened = readFile(serialize(project('Rewire', sheet('Main', displaced))))
  if (opened.format !== 'ewb') throw Error('expected project')
  const roundTrip = opened.sheets[0].circuit
  assert.equal(simulate(roundTrip, l).result.values.get('O1.A'), 'Z')
  const connected = rewire(roundTrip, l, geometry(roundTrip, l), w.id, 'b', d, { id: 'O2', pin: 'A' })
  assert.deepEqual(connected.wires[0], { ...w, b: { id: 'O2', pin: 'A' } })
  assert.equal(
    connected.parts.some((p) => p.looseEnd),
    false,
  )
  assert.equal(simulate(connected, l).result.values.get('O2.A'), '1')
  assert.equal(
    remove(detached, [w.id]).parts.some((p) => p.looseEnd),
    false,
  )
})

test('drop onto a different wire creates a real native tee in an atomic edit', () => {
  const l = library([])
  const a = { ...part('input', { x: 0, y: 0 }, 'A'), id: 'A', level: 1 as const }
  const b = { ...part('output', { x: 310, y: 0 }, 'B'), id: 'B' }
  const d = { ...part('output', { x: 250, y: 150 }, 'D'), id: 'D' }
  const e = { ...part('input', { x: 0, y: 150 }, 'E'), id: 'E' }
  const feed = wire({ id: 'A', pin: 'Y' }, { id: 'B', pin: 'A' })
  const branch = wire({ id: 'E', pin: 'Y' }, { id: 'D', pin: 'A' })
  const c = { parts: [a, b, d, e], wires: [feed, branch] }
  const g = geometry(c, l)
  assert.equal(rewire(c, l, g, branch.id, 'a', { x: 130, y: 150 }, { wire: branch.id }), c)
  const next = rewire(c, l, g, branch.id, 'a', { x: 130, y: 0 }, { wire: feed.id })
  assert.equal(next.wires.length, 3)
  const tee = next.parts.find((p) => p.automatic)!
  assert.deepEqual([tee.x, tee.y, tee.domain], [130, 0, 'digital'])
  assert.equal(next.wires.find((w) => w.id === branch.id)!.a.id, tee.id)
  assert.equal(simulate(next, l).result.values.get('D.A'), '1')
  assert.equal(simulate(next, l).result.values.get('B.A'), '1')
  assert.equal(simulate(c, l).result.values.get('D.A'), '0')
})
