import assert from 'node:assert/strict'
import test from 'node:test'
import { wheelMotion, wheelView } from '../src/ui/boardWheel'
import { unproject } from '../src/core/geometry'

const size = { w: 1000, h: 600 }
const at = { x: 300, y: 200 }
const packet = (deltaX: number, deltaY: number, timeStamp = 0, ctrlKey = false, deltaMode = 0) =>
  ({ deltaX, deltaY, timeStamp, ctrlKey, deltaMode, shiftKey: false })

test('wheel navigation distinguishes pinch, precision momentum, detents and explicit pan', () => {
  const small = wheelMotion(packet(0, 12), size, false)
  assert.equal(small.motion?.kind, 'pan')
  assert.equal(wheelMotion(packet(0, 120, 40), size, false, small.streak).motion?.kind, 'pan')
  assert.equal(wheelMotion(packet(0, 120, 200), size, false, small.streak).motion?.kind, 'mouse')
  assert.deepEqual(wheelMotion(packet(0, -3, 0, false, 1), size, false).motion,
    { kind: 'mouse', x: 0, y: -48 })
  assert.equal(wheelMotion(packet(-100, 120), size, false).motion?.kind, 'pan')
  assert.equal(wheelMotion(packet(0, 100), size, true).motion?.kind, 'pan')
  assert.equal(wheelMotion(packet(0, 100, 0, true), size, true).motion?.kind, 'pinch')
})

test('in/out pinch keeps cursor anchor at any zoom and pan moves in screen pixels', () => {
  const view = { x: -16, y: 83, z: 1.7 }
  const zoomed = wheelView(view, size, at, { kind: 'pinch', x: 0, y: -100 }, 1)
  assert.ok(zoomed.z > view.z)
  const original = unproject(at, view, size)
  const anchored = unproject(at, zoomed, size)
  assert.ok(Math.abs(original.x - anchored.x) < 1e-9 && Math.abs(original.y - anchored.y) < 1e-9)
  assert.ok(Math.abs(wheelView(zoomed, size, at, { kind: 'pinch', x: 0, y: 100 }, 1).z - view.z) < 1e-9)
  assert.deepEqual(wheelView(view, size, at, { kind: 'pan', x: -34, y: 17 }, 1), { x: -36, y: 93, z: 1.7 })
})
