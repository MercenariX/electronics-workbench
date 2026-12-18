import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paletteType } from '../src/core/model'
import { defaults, partShortcut } from '../src/ui/keys'

test('component insertion uses a distinct configurable chord and shows effective remaps', () => {
  assert.equal(new Set(Object.values(defaults)).size, Object.keys(defaults).length)
  assert.notEqual(defaults.insertPart, defaults.library)
  assert.notEqual(defaults.insertPart, defaults.palette)
  const keys = { ...defaults, addResistor: 'Shift+Q' }
  assert.equal(
    partShortcut('resistor', keys, paletteType, (part) => part),
    'Shift+Q',
  )
  assert.equal(
    partShortcut('dcv', keys, paletteType, (part) => part),
    'Shift+V',
  )
  assert.equal(
    partShortcut('acv', keys, paletteType, (part) => part),
    'Shift+A',
  )
  assert.equal(
    partShortcut('opamp', keys, paletteType, (part) => part),
    '',
  )
})
