import { type Project } from './model'
import { type Bundle, readFile, serialize } from './packages'
declare global {
  interface Window {
    workbenchFiles?: {
      open: () => Promise<string | undefined>
      save: (name: string, data: string) => Promise<boolean>
    }
  }
}
export const current = 'ewb.current',
  backup = 'ewb.backup'
type RecoveryStore = Pick<Storage, 'getItem' | 'setItem'>
const verified = new WeakMap<RecoveryStore, string>()
export function store(p: Project, storage: RecoveryStore = localStorage) {
  writeRecovery(serialize(p), storage)
}
// Receives serialize() output, validated on this thread or the offline worker.
export function writeRecovery(data: string, storage: RecoveryStore = localStorage) {
  const old = storage.getItem(current)
  if (old === data) {
    verified.set(storage, data)
    return
  }
  if (old)
    try {
      if (verified.get(storage) === old || readFile(old).format === 'ewb') storage.setItem(backup, old)
    } catch (e) {
      if (e instanceof DOMException) throw e
    }
  storage.setItem(current, data)
  verified.set(storage, data)
}
export function restore(name = current, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const data = storage.getItem(name)
  if (!data) return
  const p = readFile(data)
  if (p.format === 'ewb') {
    if (name === current) verified.set(storage, data)
    return p
  }
  throw Error('invalid')
}
export async function saveFile(doc: Project | Bundle, name: string) {
  const data = serialize(doc)
  const filename =
    (name
      .replace(/[^-\p{L}\p{N} _()]/gu, '_')
      .trim()
      .slice(0, 80) || 'Workbench') +
    '.' +
    doc.format
  if (window.workbenchFiles) return window.workbenchFiles.save(filename, data)
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return true
}
