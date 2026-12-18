import { createContext, useRef, useState, useEffect, type KeyboardEvent } from 'react'
import { positionPanel } from './uiScale'
import { createPortal } from 'react-dom'
import type { Pref, usePrefs } from './base'
import type { Translate } from '../locales/catalog'
import { useStyle } from './Appearance'
import './circuits.css'

export const DisplayContext = createContext<Pref | undefined>(undefined)
const items = [
  'showCurrent',
  'showVoltage',
  'showPower',
  'showValues',
  'smallGrid',
  'toolbar',
  'crosshair',
  'euroRes',
  'ohmUnit',
  'iecGates',
  'whitePaper',
  'conventional',
  'editingLocked',
  'wheelValues',
  'panWheel',
  'shortcuts',
  'moreOptions',
] as const
export function DisplayOptions({
  analog,
  prefs: { pref, update },
  t,
  lock,
  locked,
  settings,
}: {
  prefs: ReturnType<typeof usePrefs>
  t: Translate
  analog: boolean
  lock: (v: boolean) => void
  locked: boolean
  settings: (keys: boolean) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null)
  const [point, set] = useState<{ x: number; y: number; keyboard: boolean }>()
  const standard = useStyle()
  const close = () => set(undefined)
  const start = (keyboard: boolean) => {
    const b = trigger.current!.getBoundingClientRect()
    set({ x: b.left, y: b.bottom, keyboard })
  }
  useEffect(() => {
    if (!point) return
    const el = panel.current!
    positionPanel(el, point.x, point.y)
    if (point.keyboard) el.querySelector('button')?.focus()
    const away = (e: Event) => {
      if (!el.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) close()
    }
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        trigger.current?.focus()
        close()
      }
    }
    document.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', close)
    }
  }, [point])
  const checked = {
    ...pref,
    showVoltage: pref.colorVoltage,
    whitePaper: !pref.dark && !pref.black,
    editingLocked: locked,
    smallGrid: pref.grid && pref.step === 5,
    euroRes: pref.euroRes ?? standard === 'iec',
    iecGates: pref.iecGates ?? standard === 'iec',
  }
  const keys = (e: KeyboardEvent, i: number) => {
    e.stopPropagation()
    if (e.key === 'Tab') close()
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const n = items.length
    const j =
      e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + n + (e.key === 'ArrowDown' ? 1 : -1)) % n
    ;(panel.current!.children[j] as HTMLButtonElement).focus()
  }
  return (
    <>
      <button
        ref={trigger}
        className="circuitHead"
        aria-haspopup="menu"
        aria-expanded={!!point}
        onClick={(e) => (point ? close() : start(!e.detail))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.stopPropagation()
            e.preventDefault()
            start(true)
          }
        }}
      >
        {t('options')}
      </button>
      {point &&
        createPortal(
          <div
            ref={panel}
            className="circuitFly displayOptions"
            role="menu"
            aria-label={t('options')}
            style={{ left: point.x, top: point.y }}
          >
            {items.map((k, i) => {
              const command = k === 'shortcuts' || k === 'moreOptions'
              const value = command ? undefined : checked[k]
              const unavailable = !analog && (k === 'showPower' || k === 'conventional')
              const hint = unavailable
                ? t('onlyAnalogOption')
                : k === 'showVoltage'
                  ? t('voltageLegend')
                  : k === 'showCurrent'
                    ? t(analog ? 'currentColorLegend' : 'digitalLegend')
                    : k === 'conventional'
                      ? t('electronHint')
                      : undefined
              return (
                <button
                  key={k}
                  role={command ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={value}
                  aria-disabled={unavailable || undefined}
                  title={hint}
                  data-option={k}
                  tabIndex={-1}
                  onKeyDown={(e) => keys(e, i)}
                  onClick={() => {
                    if (unavailable) return
                    if (command) {
                      close()
                      settings(k === 'shortcuts')
                      return
                    }
                    if (k === 'editingLocked') lock(!locked)
                    else if (k === 'whitePaper')
                      update(
                        value
                          ? { black: pref.lastBlack, dark: true }
                          : { lastBlack: pref.black, black: false, dark: false },
                      )
                    else if (k === 'smallGrid')
                      update(
                        value
                          ? { ...(pref.lastGrid ?? { grid: true, step: 10 }), lastGrid: undefined }
                          : { grid: true, step: 5, lastGrid: { grid: pref.grid, step: pref.step } },
                      )
                    else if (k === 'showVoltage') update({ colorVoltage: !value })
                    else update({ [k]: !value })
                  }}
                >
                  <span aria-hidden="true">{value ? '✓' : ''}</span>
                  {t(!analog && k === 'showCurrent' ? 'showSignal' : k)}
                  {k === 'shortcuts' ? '…' : ''}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
export function SpeedControls({
  analog,
  prefs: { pref, update },
  speed,
  setSpeed,
  t,
}: {
  prefs: ReturnType<typeof usePrefs>
  analog: boolean
  speed: number
  setSpeed: (v: number) => void
  t: Translate
}) {
  return (
    <div className="flowControls">
      <label title={t('simSpeed') + ' · ' + speed + '×'}>
        {t('simSpeed')}
        <input
          aria-label={t('simSpeed')}
          type="range"
          min={-2}
          max={3}
          step={1}
          value={Math.log2(speed)}
          aria-valuetext={speed + '×'}
          onChange={(e) => setSpeed(2 ** Number(e.target.value))}
        />
        <b aria-hidden="true">{speed}×</b>
      </label>
      <label
        title={
          t('currentSpeed') +
          ' · ' +
          pref.currentSpeed +
          '×. ' +
          t(analog ? 'currentColorLegend' : 'digitalLegend')
        }
      >
        {t('currentSpeed')}
        <input
          aria-label={t('currentSpeed')}
          type="range"
          min={0}
          max={4}
          step={0.1}
          value={pref.currentSpeed}
          aria-valuetext={pref.currentSpeed + '×'}
          onChange={(e) => update({ currentSpeed: +e.target.value })}
        />
        <b aria-hidden="true">{pref.currentSpeed}×</b>
      </label>
    </div>
  )
}
