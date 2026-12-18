import { Appearance } from './Appearance'
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import { Minus, Plus, Scan, X, Focus } from 'lucide-react'
import { chord, defaults } from './keys'
import { locales, type Key, type Translate } from '../locales/catalog'
import { center, zoom, type View, type Size } from '../core/geometry'
import { z } from 'zod'
const schema = z.object({
  uiScale: z.number().int().min(50).max(100).multipleOf(5).catch(100),
  showCurrent: z.boolean().default(true),
  lastBlack: z.boolean().default(true),
  lastGrid: z.object({ grid: z.boolean(), step: z.number().min(5).max(100) }).optional(),
  colorVoltage: z.boolean().default(false),
  showPower: z.boolean().default(false),
  showValues: z.boolean().default(true),
  toolbar: z.boolean().default(true),
  crosshair: z.boolean().default(false),
  euroRes: z.boolean().optional(),
  iecGates: z.boolean().optional(),
  ohmUnit: z.boolean().default(true),
  conventional: z.boolean().default(true),
  panWheel: z.boolean().default(true),
  wheelValues: z.boolean().default(false),
  currentSpeed: z.number().min(0).max(4).default(1),
  tourDone: z.boolean().default(false),
  magnet: z.number().min(5).max(36).default(15),
  left: z.number().min(184).max(460).default(242),
  right: z.number().min(218).max(480).default(276),
  showLeft: z.boolean().default(true),
  showRight: z.boolean().default(true),
  pinLeft: z.boolean().default(true),
  pinRight: z.boolean().default(true),
  keys: z.record(z.string(), z.string().max(32)).default({}),
  lang: z.number().int().min(0).max(3),
  dark: z.boolean(),
  black: z.boolean().default(false),
  grid: z.boolean(),
  step: z.number().min(5).max(100),
  snap: z.boolean(),
  sensitivity: z.number().min(0.2).max(3),
})
export type Pref = z.infer<typeof schema>
export function usePrefs() {
  const [pref, setPref] = useState<Pref>(() => {
    try {
      return schema.parse(JSON.parse(localStorage.getItem('ewb.preferences')!))
    } catch {
      return schema.parse({
        lang: 0,
        keys: {},
        grid: true,
        dark: false,
        snap: true,
        sensitivity: 1,
        step: 10,
      })
    }
  })
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(pref.uiScale / 100))
  }, [pref.uiScale])
  useEffect(() => {
    document.documentElement.lang = ['en', 'uk', 'ja', 'fr'][pref.lang]
    document.documentElement.dataset.theme = pref.black ? 'black' : pref.dark ? 'dark' : 'light'
    try {
      localStorage.setItem('ewb.preferences', JSON.stringify(pref))
    } catch {}
  }, [pref])
  return { pref, update: (change: Partial<Pref>) => setPref((p) => ({ ...p, ...change })) }
}
export function Button({
  title,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" title={title} aria-label={title} className={'btn ' + className} {...props} />
  )
}
export function Dialog({
  title,
  close,
  t,
  children,
}: {
  title: string
  close: () => void
  t: Translate
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog">
        <div className="row">
          <h2>{title}</h2>
          <Button title={t('close')} onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Settings({
  pref,
  update,
  t,
  close,
  showKeys,
}: ReturnType<typeof usePrefs> & { t: Translate; close: () => void; showKeys?: boolean }) {
  const shortcuts: Partial<Record<Key, string>> = { ...defaults, ...pref.keys }
  const [conflict, warn] = useState(false)
  return (
    <Dialog title={t('settings')} t={t} close={close}>
      <label>
        {t('language')}
        <select value={pref.lang} onChange={(e) => update({ lang: +e.target.value })}>
          {locales.map((lang, i) => (
            <option value={i} key={lang}>
              {lang}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('theme')}
        <select
          aria-label={t('theme')}
          value={pref.black ? 2 : +pref.dark}
          onChange={(e) =>
            update({
              dark: !!+e.target.value,
              black: e.target.value === '2',
              lastBlack:
                e.target.value === '0'
                  ? pref.dark
                    ? pref.black
                    : pref.lastBlack
                  : e.target.value === '2',
            })
          }
        >
          <option value={0}>{t('light')}</option>
          <option value={1}>{t('dark')}</option>
          <option value={2}>{t('black')}</option>
        </select>
      </label>
      <label className="interfaceScale">
        <span>
          {t('uiScale')} <small>{shortcuts.resetInterface}</small>
        </span>
        <select
          aria-label={t('uiScale')}
          value={pref.uiScale}
          onChange={(e) => update({ uiScale: Number(e.target.value) })}
        >
          {Array.from({ length: 11 }, (_, i) => 50 + 5 * i).map((percent) => (
            <option key={percent} value={percent}>
              {percent}%
            </option>
          ))}
        </select>
      </label>
      <Appearance />
      <label>
        {t('grid')}
        <input type="checkbox" checked={pref.grid} onChange={() => update({ grid: !pref.grid })} />
      </label>
      <label>
        {t('spacing')}
        <select value={pref.step} onChange={(e) => update({ step: +e.target.value })}>
          {[5, 10, 20, 25, 50].map((v) => (
            <option key={v} value={v}>
              {v} px
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('snap')}
        <input type="checkbox" checked={pref.snap} onChange={() => update({ snap: !pref.snap })} />
      </label>
      <label>
        {t('sensitivity')}
        <input
          type="range"
          min=".2"
          max="3"
          step=".1"
          value={pref.sensitivity}
          onChange={(e) => update({ sensitivity: +e.target.value })}
        />
      </label>
      <label>
        {t('magnet')} · {pref.magnet} px
        <input
          type="range"
          min="5"
          max="36"
          value={pref.magnet}
          onChange={(e) => update({ magnet: +e.target.value })}
        />
      </label>
      <details
        className="shortcuts"
        open={showKeys}
        ref={(el) => {
          if (el && showKeys) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }))
        }}
      >
        <summary>{t('shortcuts')}</summary>
        <p>{t(conflict ? 'keyConflict' : 'pressKeys')}</p>
        <div>
          {(Object.keys(defaults) as Key[]).map((k) => (
            <label key={k}>
              {t(k)}
              <input
                data-key-action={k}
                value={shortcuts[k]}
                readOnly
                onKeyDown={(e) => {
                  if (e.key === 'Tab' || e.key === 'Escape') return
                  e.preventDefault()
                  const value = chord(e)
                  if (!value) return
                  const conflict = Object.keys(defaults).some(
                    (h) => h !== k && shortcuts[h as Key] === value,
                  )
                  warn(conflict)
                  if (!conflict) update({ keys: { ...pref.keys, [k]: value } })
                }}
              />
            </label>
          ))}
        </div>
        <button
          className="secondary"
          onClick={() => {
            update({ keys: {} })
            warn(false)
          }}
        >
          {t('defaults')}
        </button>
      </details>
      <button className="primary" onClick={close}>
        {t('done')}
      </button>
    </Dialog>
  )
}
export function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, set] = useState<Size>({ w: 900, h: 640 })
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => set({ w: r.width, h: r.height }))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, size }
}
export function Grid({ view: v, pref, size }: { view: View; pref: Pref; size: Size }) {
  let unit = v.z * pref.step
  while (unit < 14) unit *= 2
  return (
    <div
      className="grid"
      style={{
        backgroundImage: pref.grid
          ? 'radial-gradient(circle, var(--dot) 1px, transparent 1.15px)'
          : 'none',
        backgroundSize: unit + 'px ' + unit + 'px',
        backgroundPosition:
          size.w / 2 - unit / 2 - v.x * v.z + 'px ' + (size.h / 2 - unit / 2 - v.y * v.z) + 'px',
      }}
    />
  )
}
export function Nav({
  view: v,
  size,
  t,
  set,
  fit,
  selection,
}: {
  view: View
  size: Size
  t: Translate
  set: (v: View) => void
  fit: () => void
  selection?: () => void
}) {
  const scale = (n: number) => set(zoom(v, size, center(size), n))
  return (
    <div className="nav dock" onPointerDown={(e) => e.stopPropagation()}>
      <Button title={t('zoomOut')} onClick={() => scale(0.8)}>
        <Minus />
      </Button>
      <Button title={t('resetZoom')} onClick={() => set({ ...v, z: 1 })}>
        {Math.round(v.z * 100)}%
      </Button>
      <Button title={t('zoomIn')} onClick={() => scale(1.25)}>
        <Plus />
      </Button>
      <i />
      <Button title={t('fit')} onClick={fit}>
        <Scan />
      </Button>
      {selection && (
        <Button title={t('fitSelection')} onClick={selection}>
          <Focus />
        </Button>
      )}
    </div>
  )
}
export function Brand() {
  return (
    <div className="brand" role="img" aria-label="Electronic Workbench">
      <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
        <rect width="32" height="32" rx="8" fill="#2563eb" />
        <path
          d="M5 17h5l3-10 6 18 3-10h5"
          stroke="white"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}
