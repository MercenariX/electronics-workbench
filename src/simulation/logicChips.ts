import { type ClockedChip, chipPins } from '../core/logicChips'
import type { Part } from '../core/model'
import { params } from '../core/devices'
import type { Bit } from './digital'
import { numberOf, vector } from './logic'

export type LogicState = {
  q: Bit
  clock: Bit
  second?: Bit
  vector?: Bit[]
  pending?: Bit
  due?: number
  words?: Bit[][]
  index?: number
}
const bits = (v: number, count = 4): Bit[] =>
  Number.isFinite(v) ? vector(v, count) : Array(count).fill('X')
const binary = (b: Bit): Bit => (b === 'Z' ? 'X' : b)
const rising = (prev: Bit | undefined, now: Bit) => prev === '0' && now === '1'
const falling = (prev: Bit | undefined, now: Bit) => prev === '1' && now === '0'

export function initialChip(p: Part, type: ClockedChip): LogicState {
  const word = bits(type === 'ring4' ? 1 : params(p, 'initialValue'), chipPins[type][1].length)
  if (type === 'count74192' || type === 'count74193') {
    word[4] = '1'
    word[5] = '1'
  }
  if (type === 'sequence16') word[0] = String(params(p, 'bitPattern') & 1) as Bit
  return { q: word[0], clock: 'X', vector: word }
}

// The TD4 has a four-bit ALU and a separate 16-byte program ROM. The two
// source-select bits choose A, B, the external input or zero. All instructions
// add their immediate; conditional jumps use carry from the previous cycle.
function td4(data: Bit[], old: Bit[]) {
  const opcode = numberOf(data.slice(4, 8))
  const pc = numberOf(old.slice(0, 4))
  if (!Number.isInteger(opcode)) return bits(NaN, 17)
  const inputs = [old.slice(8, 12), old.slice(12, 16), data.slice(8, 12), bits(0)]
  const sum = (opcode >= 14 ? 0 : numberOf(inputs[opcode & 3])) + numberOf(data.slice(0, 4))
  const result = bits(sum)
  const dest = opcode >> 2
  const jump = dest === 3 && ((opcode & 1) === 1 || old[16] === '0')
  const address = jump ? result : dest === 3 && old[16] !== '1' ? bits(NaN) : bits(pc + 1)
  return [
    ...address,
    ...(dest === 2 ? result : old.slice(4, 8)),
    ...(dest === 0 ? result : old.slice(8, 12)),
    ...(dest === 1 ? result : old.slice(12, 16)),
    ...bits(Math.floor(sum / 16), 1),
  ]
}

export function advanceChip(p: Part, type: ClockedChip, input: Bit[], prev: LogicState): LogicState {
  const old = prev.vector!
  const clock = input.at(-1)!
  const edge = rising(prev.clock, clock)
  const first = input.at(-2)!
  const next = (word: Bit[], extra: Partial<LogicState> = {}): LogicState => ({
    q: word[0],
    clock,
    vector: word,
    ...extra,
  })
  const data = input.slice(0, 4).map(binary)
  const count = numberOf(old.slice(0, 4))
  if (type === 'td4') {
    return next(
      first === '1' ? bits(0, 17) : first !== '0' ? bits(NaN, 17) : edge ? td4(input, old) : old,
    )
  }
  if (type === 'sram16') {
    const addr = numberOf(data)
    const write = input[8],
      enable = input[9]
    let words = prev.words ?? Array.from({ length: 16 }, () => bits(0))
    if (edge && write !== '0') {
      // No in-place mutation: probing a snapshot must not write the live RAM.
      words = words.slice()
      if (Number.isNaN(addr)) words = words.map(() => bits(NaN))
      else words[addr] = write === '1' ? input.slice(4, 8).map(binary) : bits(NaN)
    }
    return next(
      enable === '0'
        ? Array(4).fill('Z')
        : enable !== '1' || !Number.isFinite(addr)
          ? bits(NaN)
          : words[addr],
      { words },
    )
  }
  if (type === 'sequence16') {
    let index = prev.index ?? 0
    const length = params(p, 'sequenceLength')
    if (first === '1') index = 0
    else if (first !== '0' || (edge && input[0] !== '0' && input[0] !== '1')) index = NaN
    else if (edge && input[0] === '1') index = (index + 1) % length
    return next(
      Number.isNaN(index)
        ? bits(NaN, 2)
        : [...bits(params(p, 'bitPattern') >>> index, 1), index === length - 1 ? '1' : '0'],
      { index },
    )
  }
  if (type === 'shift4') {
    const mode = numberOf(input.slice(6, 8))
    if (first !== '0') return next(bits(first === '1' ? 0 : NaN))
    if (!edge || mode === 0) return next(old)
    if (mode === 3) return next(data)
    if (mode === 1) return next([binary(input[4]), ...old.slice(0, 3)])
    if (mode === 2) return next([...old.slice(1), binary(input[5])])
    return next(bits(NaN))
  }
  if (type === 'count74177') {
    // Independent divide-by-two and divide-by-eight sections clock on falling edges.
    let word = old.slice()
    if (input[5] === '0') word = bits(0)
    else if (input[5] !== '1') word = bits(NaN)
    else if (input[4] === '0') word = data
    else if (input[4] !== '1') word = bits(NaN)
    else {
      if (falling(prev.second, first)) word[0] = bits(1 - numberOf([old[0]]), 1)[0]
      if (falling(prev.clock, clock)) word.splice(1, 3, ...bits(numberOf(old.slice(1)) + 1, 3))
    }
    return next(word, { second: first })
  }
  if (type === 'count74192' || type === 'count74193') {
    const mod = type === 'count74192' ? 10 : 16
    let n = count
    if (input[5] === '1') n = 0
    else if (input[5] !== '0') n = NaN
    else if (input[4] === '0') n = numberOf(data)
    else if (input[4] !== '1') n = NaN
    else if (rising(prev.second, first) && rising(prev.clock, clock)) n = NaN
    else if (rising(prev.second, first) && clock === '1') n = (n + 1) % mod
    else if (rising(prev.clock, clock) && first === '1') n = (n + mod - 1) % mod
    if (n >= mod || !Number.isFinite(n)) return next(bits(NaN, 6), { second: first })
    return next(
      [...bits(n), n === mod - 1 && first === '0' ? '0' : '1', n === 0 && clock === '0' ? '0' : '1'],
      { second: first },
    )
  }
  if (type === 'count9316') {
    const [load, clear, enp, ent] = input.slice(4)
    let word = old.slice(0, 4)
    if (clear === '0') word = bits(0)
    else if (clear !== '1') word = bits(NaN)
    else if (edge) {
      if (load === '0') word = data
      else if (load !== '1') word = bits(NaN)
      else if (enp !== '0' && ent !== '0') word = bits(enp === '1' && ent === '1' ? count + 1 : NaN)
    }
    const carry = ent === '0' || word.includes('0') ? '0' : word.includes('X') ? 'X' : binary(ent)
    return next([...word, carry])
  }
  let word = old.slice(0, 4)
  if (first === '1') word = bits(type === 'ring4' ? 1 : 0)
  else if (first !== '0') word = bits(NaN)
  else if (edge && input[0] !== '0') {
    if (input[0] !== '1') word = bits(NaN)
    else if (type === 'ring4') word = [old[3], ...old.slice(0, 3)]
    else if (type === 'johnson4') word = [bits(1 - numberOf([old[3]]), 1)[0], ...old.slice(0, 3)]
    else if (type === 'countDir')
      word = bits(count + (input[1] === '0' ? 1 : input[1] === '1' ? 15 : NaN))
    else word = bits((count + 1) % 10)
  }
  if (type === 'ring4') word.push(word[3])
  return next(word)
}
