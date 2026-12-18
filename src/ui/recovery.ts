import { useEffect, useRef, useState } from 'react'
import { store, writeRecovery } from '../core/storage'
import { serialize } from '../core/packages'
import type { Project } from '../core/model'

declare const __EXPERIMENT_WORKER__: string
export function workbenchWorker() {
  const url = URL.createObjectURL(new Blob([__EXPERIMENT_WORKER__], { type: 'text/javascript' }))
  try {
    return new Worker(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}
function large(d: Project) {
  let count = 0
  for (const item of [...d.sheets, ...d.defs]) {
    count += item.circuit.parts.length + item.circuit.wires.length
    if (count >= 1600) return true
  }
  for (const h of d.checkpoints ?? [])
    for (const item of [...h.state.sheets, ...h.state.defs]) {
      count += item.circuit.parts.length + item.circuit.wires.length
      if (count >= 1600) return true
    }
  return false
}
// At most one cached snapshot is retained. React edits replace the document,
// so a saved result can only be used for that exact immutable revision.
let cached: { doc: Project; text: string } | undefined
export function checkSnapshot(doc: Project, done: (data: string) => void, failed: () => void) {
  let worker: Worker | undefined
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  const finish = (text: string) => {
    stop()
    cached = { doc, text }
    done(text)
  }
  const fallback = () => {
    stop()
    let text: string
    try {
      text = serialize(doc)
    } catch {
      failed()
      return
    }
    finish(text)
  }
  if (cached?.doc === doc) done(cached.text)
  else if (!large(doc)) fallback()
  else
    try {
      const job = workbenchWorker()
      worker = job
      job.onmessage = ({ data }) => {
        if (worker !== job) return
        if (typeof data?.snapshot === 'string') finish(data.snapshot)
        else {
          stop()
          failed()
        }
      }
      job.onerror = job.onmessageerror = () => {
        if (worker === job) fallback()
      }
      job.postMessage({ recovery: doc })
    } catch {
      fallback()
    }
  return stop
}
export function useRecovery(doc: Project) {
  const [persist, set] = useState(true)
  const written = useRef<Project | undefined>(undefined)
  useEffect(() => {
    let stop: (() => void) | undefined
    const finish = (text?: string) => {
      try {
        if (text) writeRecovery(text)
        else store(doc)
        written.current = doc
        set(true)
      } catch {
        set(false)
      }
    }
    const timer = setTimeout(() => {
      stop = checkSnapshot(doc, finish, () => set(false))
    }, 420)
    const hide = () => {
      clearTimeout(timer)
      stop?.()
      if (written.current !== doc) finish(cached?.doc === doc ? cached.text : undefined)
    }
    window.addEventListener('pagehide', hide)
    return () => {
      clearTimeout(timer)
      stop?.()
      window.removeEventListener('pagehide', hide)
    }
  }, [doc])
  return persist
}
