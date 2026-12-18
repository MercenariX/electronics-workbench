import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { uiZoom } from './uiScale'
import { ChevronRight } from 'lucide-react'

export function LibraryBranch({
  id,
  title,
  count,
  children,
  active,
  change,
  search,
  timer,
}: {
  id: string
  title: string
  count: number
  children: ReactNode
  active: string
  change: (id: string) => void
  search: string
  timer: RefObject<number | undefined>
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [position, move] = useState({ left: 0, top: 0 })
  const show = id === active
  const stop = () => {
    window.clearTimeout(timer.current)
    timer.current = undefined
  }
  const reveal = (focus = false) => {
    stop()
    const button = trigger.current
    if (!button || !button.isConnected) return
    const b = button.getBoundingClientRect()
    const right = button.closest('aside')!.getBoundingClientRect().right
    const scale = uiZoom()
    move({
      left: Math.max(4, Math.min(innerWidth - 290 * scale, right - 2)) / scale,
      top: Math.max(8, Math.min(innerHeight - 185 * scale, b.top - 7)) / scale,
    })
    change(id)
    requestAnimationFrame(() => {
      const el = panel.current
      if (!el || el.hidden) return
      const { bottom, top } = el.getBoundingClientRect()
      if (bottom > innerHeight - 10)
        move((old) => ({ ...old, top: Math.max(8, top + innerHeight - 10 - bottom) / scale }))
      if (focus) el.querySelector('button')?.focus()
    })
  }
  if (search)
    return (
      <section>
        <div className="matchTitle">{title}</div>
        {children}
      </section>
    )
  return (
    <div
      className="partBranch"
      onPointerLeave={(e) => {
        if (e.pointerType === 'touch') return
        stop()
        if (show)
          timer.current = window.setTimeout(() => {
            timer.current = undefined
            if (!panel.current?.contains(document.activeElement)) change('')
          }, 200)
      }}
      onKeyDown={(e) => {
        const key = e.key
        const head = e.target === trigger.current
        if (!['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(key)) return
        e.preventDefault()
        e.stopPropagation()
        if (key === 'ArrowLeft') {
          stop()
          change('')
          trigger.current?.focus()
          return
        }
        if (key === 'ArrowRight') {
          if (head) reveal(true)
          return
        }
        const buttons = [
          ...(head
            ? trigger.current!.closest('.scroll')!
            : panel.current!
          ).querySelectorAll<HTMLButtonElement>(head ? 'button[data-branch]' : 'button'),
        ]
        const i = buttons.indexOf(e.target as HTMLButtonElement)
        if (head) change('')
        buttons[(i + (key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
      }}
    >
      <button
        ref={trigger}
        className="branchButton"
        data-branch={id}
        aria-expanded={show}
        onPointerEnter={(e) => {
          stop()
          if (e.pointerType === 'mouse') timer.current = window.setTimeout(() => reveal(), 95)
        }}
        onClick={(e) => reveal(e.detail === 0)}
      >
        <span>{title}</span>
        <small>{count}</small>
        <ChevronRight />
      </button>
      <div ref={panel} className="branchFlyout" style={position} hidden={!show} onPointerEnter={stop}>
        <div className="matchTitle">{title}</div>
        {children}
      </div>
    </div>
  )
}
