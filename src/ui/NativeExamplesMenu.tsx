import { useState, useRef, useLayoutEffect, useEffect, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { positionPanel, uiZoom } from './uiScale'
import { type ExampleId } from '../core/circuits'
import { combExamples, counterExamples, shiftExamples, cpuExamples } from '../core/examples/logic'
import { type Translate, type Key } from '../locales/catalog'
type Item = ExampleId | 'blankExample' | Branch
type Branch = { key: Key; items: readonly Item[] }
const root: Branch = {
  key: 'circuits',
  items: [
    { key: 'basicsGroup', items: ['dividerExample', 'resistorBank'] },
    { key: 'filterGroup', items: ['rcExample', 'rcHighPass'] },
    { key: 'transistorCircuits', items: ['nmos', 'pmos', 'mosSwitch'] },
    {
      key: 'combGroup',
      items: [...combExamples.slice(0, 2), 'fullAdderExample', ...combExamples.slice(2)],
    },
    {
      key: 'seqGroup',
      items: [
        {
          key: 'flipFlops',
          items: ['srExample', 'clockedSrExample', 'masterExample', 'dExample', 'jkExample'],
        },
        { key: 'counterGroup', items: counterExamples },
        { key: 'shiftGroup', items: shiftExamples },
        'divTwo',
        'divThree',
        'ledExample',
        'trafficEx',
        'sramEx',
        'dramEx',
        { key: 'tdGroup', items: cpuExamples },
      ],
    },
    'blankExample',
  ],
}
const name = (item: Item) => (typeof item === 'string' ? item : item.key)
const leaves = (item: Item): string[] => (typeof item === 'string' ? [item] : item.items.flatMap(leaves))
export function NativeExamplesMenu({
  t,
  launch,
  blank,
}: {
  t: Translate
  launch: (id: ExampleId) => void
  blank: () => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const panels = useRef<HTMLDivElement>(null)
  const [path, show] = useState<Branch[]>([])
  const timer = useRef<number>(undefined)
  const focus = useRef<number | undefined>(undefined)
  const cancel = () => window.clearTimeout(timer.current)
  function close(restore = false) {
    cancel()
    show([])
    if (restore) trigger.current?.focus()
  }
  function open(depth: number, item: Branch, keyboard = false) {
    cancel()
    focus.current = keyboard ? depth : undefined
    show((p) => [...p.slice(0, depth), item])
  }
  function back(depth: number) {
    if (!depth) return close(true)
    cancel()
    panels.current?.querySelector<HTMLButtonElement>('[data-gallery="' + path[depth].key + '"]')?.focus()
    show((p) => p.slice(0, depth))
  }
  function choose(item: Item, depth: number, keyboard = false) {
    if (typeof item !== 'string') return open(depth + 1, item, keyboard)
    close()
    if (item === 'blankExample') blank()
    else launch(item)
  }
  useLayoutEffect(() => {
    if (!path.length || !panels.current) return
    const menus = panels.current.querySelectorAll<HTMLElement>('[role=menu]')
    menus.forEach((el, depth) => {
      const parent = depth
        ? menus[depth - 1].querySelector<HTMLElement>('[data-gallery="' + path[depth].key + '"]')
        : trigger.current
      if (!parent) return
      const anchor = parent.getBoundingClientRect()
      const scale = uiZoom()
      el.style.maxHeight = (innerHeight - (depth ? 8 : anchor.bottom + 5)) / scale + 'px'
      const width = el.getBoundingClientRect().width
      let x = depth ? anchor.right : anchor.left
      if (depth && x + width > innerWidth - 4) x = anchor.left - width
      positionPanel(el, x, depth ? anchor.top - 3 : anchor.bottom)
      if (focus.current === depth) el.querySelector('button')?.focus({ preventScroll: true })
    })
    focus.current = undefined
  }, [path])
  const visible = !!path.length
  useEffect(() => {
    if (!visible) return
    const away = (e: Event) => {
      const node = e.target as Node
      if (!trigger.current?.contains(node) && !panels.current?.contains(node)) close()
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        close(true)
      }
    }
    const stop = () => close()
    document.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('resize', stop)
    return () => {
      cancel()
      document.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', stop)
    }
  }, [visible])
  const navigate = (e: KeyboardEvent<HTMLDivElement>, depth: number) => {
    e.stopPropagation()
    cancel()
    if (e.key === 'Tab') return close()
    const buttons = [...e.currentTarget.querySelectorAll('button')]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    if (e.key === 'ArrowLeft') return back(depth)
    if (
      i >= 0 &&
      (e.key === 'Enter' ||
        e.key === ' ' ||
        (e.key === 'ArrowRight' && typeof path[depth].items[i] !== 'string'))
    )
      return choose(path[depth].items[i], depth, true)
    if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    const j =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : (i + buttons.length + (e.key === 'ArrowDown' ? 1 : -1)) % buttons.length
    show((p) => p.slice(0, depth + 1))
    buttons[j]?.focus()
  }
  return (
    <>
      <button
        ref={trigger}
        data-native-examples=""
        className="circuitHead"
        aria-haspopup="menu"
        aria-expanded={visible}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            e.stopPropagation()
            open(0, root, true)
          }
        }}
        onClick={(e) => (visible ? close() : open(0, root, e.detail === 0))}
      >
        {t('circuits')}
      </button>
      {visible &&
        createPortal(
          <div ref={panels}>
            {path.map((group, depth) => (
              <div
                key={group.key}
                className="circuitFly nativeExamplesMenu"
                role="menu"
                aria-label={t(group.key)}
                onPointerEnter={cancel}
                onKeyDown={(e) => navigate(e, depth)}
                onScroll={() => {
                  if (path.length > depth + 1) {
                    cancel()
                    show((p) => p.slice(0, depth + 1))
                  }
                }}
              >
                {group.items.map((item) => {
                  const branch = typeof item !== 'string'
                  const key = name(item)
                  const expanded = path[depth + 1] === item
                  return (
                    <button
                      key={key}
                      role="menuitem"
                      tabIndex={-1}
                      data-native-example={!branch && item !== 'blankExample' ? item : undefined}
                      data-blank={item === 'blankExample' ? '' : undefined}
                      data-gallery={branch ? key : undefined}
                      data-contains={branch ? leaves(item).join(' ') : undefined}
                      aria-haspopup={branch ? 'menu' : undefined}
                      aria-expanded={branch ? expanded : undefined}
                      onPointerEnter={(e) => {
                        cancel()
                        if (expanded || e.pointerType !== 'mouse') return
                        timer.current = window.setTimeout(
                          () => (branch ? open(depth + 1, item) : show((p) => p.slice(0, depth + 1))),
                          100,
                        )
                      }}
                      onClick={(e) => choose(item, depth, e.detail === 0)}
                    >
                      {t(key)}
                      {branch && <i aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
