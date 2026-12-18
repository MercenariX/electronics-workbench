// Ordered pin contracts. Index zero is the least significant bit of each word.
export const lanes = (stem: string, length = 4) => Array.from({ length }, (_, i) => stem + i)
const data = lanes('D')
const q = lanes('Q')
const addr = lanes('A')
const count = [...q, 'TC']
const upDown: [string[], string[]] = [
  [...data, 'LDn', 'CLR', 'UP', 'DN'],
  [...q, 'COn', 'BOn'],
]
export const clockedChips = {
  count9316: [[...data, 'LDn', 'CLRn', 'ENP', 'ENT', 'CLK'], count],
  count74177: [[...data, 'LDn', 'CLRn', 'CKA', 'CKB'], q],
  count74192: upDown,
  count74193: upDown,
  countDir: [['EN', 'DOWN', 'RST', 'CLK'], q],
  countDec: [['EN', 'RST', 'CLK'], q],
  ring4: [['EN', 'RST', 'CLK'], count],
  johnson4: [['EN', 'RST', 'CLK'], q],
  shift4: [[...data, 'SI0', 'SI3', 'S0', 'S1', 'RST', 'CLK'], q],
  sequence16: [
    ['EN', 'RST', 'CLK'],
    ['Y', 'TC'],
  ],
  sram16: [[...addr, ...data, 'WE', 'OE', 'CLK'], q],
  td4: [
    [...lanes('D', 8), ...lanes('IN'), 'RST', 'CLK'],
    [...lanes('PC'), ...lanes('O'), ...addr, ...lanes('B'), 'CY'],
  ],
} satisfies Record<string, [string[], string[]]>
export const fixedChips = {
  program16: [addr, lanes('D', 8)],
  hexDecoder: [data, ['a', 'b', 'c', 'd', 'e', 'f', 'g']],
  segLED: [['a', 'b', 'c', 'd', 'e', 'f', 'g'], []],
  digit10: [data, []],
  instruction: [lanes('D', 8), []],
  ledArray: [[...lanes('R'), ...lanes('C')], []],
  transceiver4: [
    [...addr, ...lanes('B'), 'DIR', 'OEn'],
    [...lanes('YA'), ...lanes('YB')],
  ],
  split8: [lanes('D', 8), [...lanes('L'), ...lanes('H')]],
} satisfies Record<string, [string[], string[]]>
export type ClockedChip = keyof typeof clockedChips
export type LogicChip = ClockedChip | keyof typeof fixedChips
export const chipPins = { ...clockedChips, ...fixedChips } as Record<LogicChip, [string[], string[]]>
export const chipTypes = Object.keys(chipPins) as LogicChip[]
export const isClockedChip = (type: string): type is ClockedChip => Object.hasOwn(clockedChips, type)
export const isLogicChip = (type: string): type is LogicChip => Object.hasOwn(chipPins, type)
export function instructionText(value: number) {
  if (!Number.isInteger(value)) return '—'
  const op = value >>> 4
  const src = ['A', 'B', 'IN', '0'][op & 3]
  const dest = ['A', 'B', 'OUT', op >= 14 ? 'PC' : 'JNC'][op >>> 2]
  const imm = (value & 15).toString(16).toUpperCase()
  return (op === 15 ? 'JMP ' : op === 14 ? 'JNC ' : dest + '←' + (src === '0' ? '' : src + '+')) + imm
}
