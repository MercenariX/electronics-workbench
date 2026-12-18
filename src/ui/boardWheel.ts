import { useLayoutEffect, useRef } from 'react'
import { unproject, type View, type Point, type Size } from '../core/geometry'

type Motion = { kind: 'pan' | 'mouse' | 'pinch'; x: number; y: number }
type WheelPacket = Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY' | 'ctrlKey' | 'shiftKey' | 'timeStamp'>
type Streak = { kind: 'mouse' | 'pan'; time: number }

// WheelEvent has no physical device identity. Horizontal deltas and small or
// fractional pixel packets indicate precision scrolling; common wheel detents
// and line/page mode keep conventional zoom. Keep a gesture's classification
// through momentum. The explicit preference handles atypical hardware.
export function wheelMotion(e: WheelPacket, size: Size, panAll: boolean, prior?: Streak) {
  const mode = e.deltaMode
  const x = e.deltaX * (mode === 1 ? 16 : mode === 2 ? size.w : 1)
  const y = e.deltaY * (mode === 1 ? 16 : mode === 2 ? size.h : 1)
  if (!Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return {}
  if (e.ctrlKey) return { motion: { kind: 'pinch', x, y } as Motion }
  const discrete = mode !== 0 || (Math.abs(y) >= 80 && y % 10 === 0)
  const active = prior && e.timeStamp >= prior.time && e.timeStamp - prior.time < 145
  const kind = panAll || x !== 0 ? 'pan' : active ? prior.kind : discrete ? 'mouse' : 'pan'
  return {
    motion: { kind, x: x || (panAll && e.shiftKey ? y : 0), y: !x && panAll && e.shiftKey ? 0 : y } as Motion,
    streak: { kind, time: e.timeStamp } as Streak,
  }
}
export function wheelView(v: View, size: Size, at: Point, m: Motion, sensitivity: number, min = .025, max = 10) {
  if (m.kind === 'pan') return { ...v, x: v.x + m.x / v.z, y: v.y + m.y / v.z }
  const z = Math.max(min, Math.min(max, v.z * Math.exp(-Math.max(-400, Math.min(400, m.y)) * sensitivity * .0016)))
  const a = unproject(at, v, size), b = unproject(at, { ...v, z }, size)
  return { x: v.x + a.x - b.x, y: v.y + a.y - b.y, z }
}

export function useBoardWheel(
  view: View, size: Size, apply: (next: View) => void,
  options: { panAll: boolean; sensitivity: number; dragging: boolean; min?: number; max?: number;
    mouseValue?: (e: WheelEvent) => boolean },
) {
  const board = useRef<HTMLDivElement>(null)
  const state = useRef({ view, size, apply, options })
  useLayoutEffect(() => {
    state.current = { view, size, apply, options }
  }, [view, size, apply, options])
  useLayoutEffect(() => {
    const node = board.current
    if (!node) return
    let previous: Streak | undefined
    const wheel = (e: WheelEvent) => {
      // This listener exists on the drawing surface only. Browser/page
      // shortcuts and scrolling elsewhere are deliberately left alone.
      e.preventDefault()
      const s = state.current
      if (s.options.dragging) return
      const { motion, streak } = wheelMotion(e, s.size, s.options.panAll, previous)
      previous = streak
      if (!motion) return
      // A wheel detent over an editable value takes precedence over pan.
      // Precision scrolling and Ctrl+wheel stay dedicated to navigation.
      const detent=!e.ctrlKey && !e.deltaX && (e.deltaMode!==0 || (Math.abs(e.deltaY)>=80 && e.deltaY%10===0))
      if (detent && s.options.mouseValue?.(e)) return
      const b = node.getBoundingClientRect()
      const at = { x: e.clientX - b.left, y: e.clientY - b.top }
      const next = wheelView(s.view, s.size, at, motion, s.options.sensitivity, s.options.min, s.options.max)
      state.current.view = next
      s.apply(next)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [])
  return board
}
