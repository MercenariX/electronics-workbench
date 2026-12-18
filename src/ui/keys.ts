import { type Key } from '../locales/catalog'
export const insertKeys = {
  addResistor: ['resistor', 'Shift+R'],
  addCapacitor: ['capacitor', 'C'],
  addInductor: ['inductor', 'Shift+L'],
  addGround: ['ground', 'G'],
  addSupply: ['dcv', 'Shift+V'],
  addAC: ['acv', 'Shift+A'],
  addSwitch: ['switcher', 'S'],
  addDiode: ['diode', 'D'],
  addLed: ['led', 'E'],
  addInput: ['input', 'I'],
  addOutput: ['output', 'O'],
  addClock: ['clock', 'K'],
  addGate: ['and', 'A'],
} as const satisfies Partial<Record<Key, readonly [string, string]>>
export const defaults: Partial<Record<Key, string>> = {
  ...Object.fromEntries(Object.entries(insertKeys).map(([key, [, shortcut]]) => [key, shortcut])),
  undo: 'Ctrl+Z',
  properties: 'Alt+P',
  library: 'Alt+L',
  internals: 'Alt+I',
  regionBack: 'Alt+ArrowLeft',
  zoomPart: '3',
  redo: 'Ctrl+Y',
  newProject: 'Ctrl+N',
  newSheet: 'Ctrl+T',
  open: 'Ctrl+O',
  save: 'Ctrl+S',
  saveAs: 'Ctrl+Shift+S',
  copy: 'Ctrl+C',
  cut: 'Ctrl+X',
  paste: 'Ctrl+V',
  duplicate: 'Ctrl+D',
  delete: 'Del',
  rotate: 'R',
  mirror: 'F',
  group: 'Ctrl+G',
  ungroup: 'Ctrl+Shift+G',
  selectAll: 'Ctrl+A',
  connected: 'L',
  fit: '1',
  fitSelection: '2',
  resetZoom: '0',
  resetInterface: 'Ctrl+Alt+0',
  select: 'V',
  pan: 'H',
  wire: 'W',
  region: 'B',
  text: 'T',
  run: 'F5',
  step: 'F6',
  stop: 'Shift+F5',
  expand: 'Tab',
  guide: 'F1',
  palette: 'Ctrl+K',
  insertPart: 'Ctrl+Alt+K',
  create: 'Ctrl+Shift+K',
  findParts: 'Ctrl+Shift+F',
  export: 'Ctrl+E',
  zoomIn: '+',
  zoomOut: '−',
}
export function chord(e: {
  ctrlKey: boolean
  metaKey: boolean
  key: string
  code: string
  shiftKey: boolean
  altKey: boolean
}) {
  if (['Alt', 'Shift', 'Control', 'Meta', ' ', 'Escape', 'Enter'].includes(e.key)) return ''
  let k = e.key
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3)
  if (k === 'Backspace' || k === 'Delete') k = 'Del'
  if (k === '-') k = '−'
  if (k === '=') k = '+'
  if (k.length === 1) k = k.toUpperCase()
  return (
    (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') +
    (e.altKey ? 'Alt+' : '') +
    (e.shiftKey && k !== '+' ? 'Shift+' : '') +
    k
  )
}

export function partShortcut(
  type: string,
  keys: Partial<Record<Key, string>>,
  catalogType: (part: string) => string,
  name: (part: string) => string,
) {
  return Object.entries(insertKeys)
    .filter(([, [part]]) => catalogType(part) === type)
    .flatMap(([command, [part]]) => {
      const key = keys[command as Key]
      return key ? [part === type ? key : name(part) + ': ' + key] : []
    })
    .join(' / ')
}
