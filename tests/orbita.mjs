import { readFile, serialize } from '../src/core/packages.ts'
import { compile, solve } from '../src/simulation/digital.ts'
import { library, geometry } from '../src/core/model.ts'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const f = fs.readFileSync('examples/Orbita-8.ewb', 'utf8')
const doc = readFile(f)
assert.deepEqual(readFile(serialize(doc)), doc)
const l = library(doc.defs)
const source = (c, id, v) => {
  const p = c.parts.find((p) => p.id === id)
  assert.equal(p.type, 'input')
  p.level = v
}
const word = (c, prefix, n, v) => {
  for (let i = 0; i < n; i++) source(c, prefix + i, (v >> i) & 1)
}
const val = (r, id) => {
  const q = r.values.get(id)
  assert.ok(['0', '1'].includes(q), id + ': ' + q)
  return +q
}
const read = (r, k, n = 8) =>
  Array.from({ length: n }, (_, i) => val(r, k(i)) << i).reduce((a, b) => a + b)
const checked = (g, t = 0, m) => {
  let { result, state } = solve(g, t, m)
  assert.deepEqual(result.issues, [])
  assert(![...result.values.values()].some((v) => v === 'X' || v === 'Z'))
  return [result, state]
}
const [main, alu, rom] = doc.sheets.map((s) => s.circuit)
const g = compile(main, l)
console.log(
  'netlist',
  g.devices.reduce((a, d) => ({ ...a, [d.p.type]: (a[d.p.type] || 0) + 1 }), {}),
)
console.log('compiled nets', g.sources.size, 'drivers', g.devices.length)
const expected = [
  [0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 0, 1],
  [1, 2, 4, 8, 16, 32, 64, 128, 1, 2],
  Array.from({ length: 16 }, (_, i) => i * 17).concat(0, 17),
  Array.from({ length: 16 }, (_, i) => 15 - i),
]
const pg = [
  [0x100, 0x201, 0xb00, 0x300, 0xe06, 0xc02, 0xb00, 0xc00],
  [0x101, 0xb00, 0x900, 0xb00, 0x900, 0xb00, 0x900, 0xc01],
  [0x100, 0x211, 0xb00, 0x400, 0xb00, 0x400, 0xe00, 0xc02],
  [0x10f, 0x201, 0xb00, 0xd07, 0x500, 0xb00, 0xc03, 0xf00],
]
const mem = compile(rom, l)
for (let b = 0; b < 4; b++) {
  word(rom, 'M', 2, b)
  for (let i = 0; i < 8; i++) {
    word(rom, 'P', 3, i)
    const [r] = checked(mem)
    const content = (read(r, (k) => 'bitOP' + k + '.A', 4) << 8) + read(r, (k) => 'bitI' + k + '.A')
    assert.equal(content, pg[b][i])
  }
}
console.log('MEM 32 / 32 OK')
for (let b = 0; b < 4; b++) {
  word(main, 'M', 2, b)
  let [r, m] = checked(g),
    out = []
  let t = 0
  const pc = () => read(r, (k) => 'pc.P' + k, 3)
  const output = () => read(r, (k) => 'lamp' + k + '.A')
  const step = () => {
    ;[r, m] = checked(g, ++t, m)
  }
  for (let n = 0; n < 78; n++) {
    const outputCommand = pg[b][pc()] === 0xb00
    step()
    if (outputCommand) out.push(output())
    step()
  }
  console.log('BANK', b, out.join(', '), 'PC', pc())
  assert.deepEqual(out.slice(0, expected[b].length), expected[b])
  if (b === 3) {
    assert.equal(pc(), 7)
    assert.equal(val(r, 'cpu.HALT'), 1)
    assert.equal(output(), 0)
  }
  const v = output(),
    p = pc()
  source(main, 'EN', 0)
  for (let j = 0; j < 8; j++) {
    step()
    assert.equal(output(), v)
    assert.equal(pc(), p)
  }
  source(main, 'RST', 1)
  step()
  assert.equal(output(), 0)
  assert.equal(pc(), 0)
  source(main, 'RST', 0)
  source(main, 'EN', 1)
}
const ag = compile(alu, l)
const pairs = [
  [0, 0],
  [255, 1],
  [127, 1],
  [128, 0],
  [0, 1],
  [45, 27],
  [221, 225],
  [255, 255],
  [0x55, 0xaa],
  [0xaa, 0x55],
  [0, 255],
  [255, 0],
]
for (let i = 0; i < 64; i++) pairs.push([(i * 197 + 71) % 256, (i * 37 + 117) % 256])
for (const [A, B] of pairs)
  for (let s = 0; s < 8; s++) {
    word(alu, 'A', 8, A)
    word(alu, 'B', 8, B)
    word(alu, 'S', 3, s)
    const [r] = checked(ag)
    const y = read(r, (k) => 'outY' + k + '.A')
    const exp = [A, B, A + B, A - B, A & B, A | B, A ^ B, (A << 1) | (A >> 7)][s] & 255
    assert.equal(y, exp)
    assert.equal(
      val(r, 'outC.A'),
      +(s === 2 ? A + B > 255 : s === 3 ? A >= B : s === 7 ? A >= 128 : false),
    )
    assert.equal(val(r, 'outN.A'), exp >> 7)
    assert.equal(val(r, 'outZ.A'), +(exp === 0))
  }
console.log('ALU', pairs.length * 8, 'cases OK')
for (const item of [...doc.defs, ...doc.sheets]) {
  const { circuit: c } = item
  const geom = geometry(c, l)
  for (const [id, path] of geom.routes) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01)
        throw Error('nonorthogonal ' + item.id + ' ' + id)
    }
  }
}
console.log('all routes aligned')
const manual = doc.sheets[3].circuit
const u = compile(manual, l)
let [s, m] = checked(u),
  t = 0
function ins(op, I) {
  word(manual, 'OP', 4, op)
  word(manual, 'I', 8, I)
  for (let i = 0; i < 2; i++) {
    ;[s, m] = checked(u, ++t, m)
  }
  return read(s, (i) => 'ledO' + i + '.A')
}
assert.equal(
  read(s, (i) => 'I' + i + '.Y'),
  42,
)
assert.equal(
  read(s, (i) => 'OP' + i + '.Y', 4),
  1,
)
ins(1, 42)
assert.equal(ins(11, 42), 42)
ins(2, 0x33)
let A = 42,
  B = 0x33
for (const op of [0, 3, 4, 5, 6, 7, 8, 9, 10]) {
  ins(op, 0)
  switch (op) {
    case 3:
      ;[A, B] = [B, (A + B) & 255]
      break
    case 4:
      A = (A + B) & 255
      break
    case 5:
      A = (A - B) & 255
      break
    case 6:
      A = A & B
      break
    case 7:
      A = A | B
      break
    case 8:
      A = A ^ B
      break
    case 9:
      A = ((A << 1) | (A >> 7)) & 255
      break
    case 10:
      ;[A, B] = [B, A]
      break
  }
  assert.equal(ins(11, 0), A)
}
ins(12, 7)
assert.equal(val(s, 'ledJMP.A'), 1)
assert.equal(
  read(s, (i) => 'ledT' + i + '.A', 3),
  7,
)
ins(1, 0)
ins(13, 4)
assert.equal(val(s, 'ledJMP.A'), 1)
ins(1, 255)
ins(2, 1)
ins(4, 0)
ins(14, 3)
assert.equal(val(s, 'ledJMP.A'), 1)
ins(15, 0)
assert.equal(val(s, 'ledHALT.A'), 1)
console.log('Manual example and all 16 opcodes OK')
