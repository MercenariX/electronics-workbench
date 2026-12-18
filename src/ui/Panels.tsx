import { componentMatches } from './componentSearch'
import { SymbolArtwork } from './SymbolArtwork'
import { isDrawBlock } from '../core/drawBlocks'
import { drawCatalog, drawPart } from './drawCatalog'
import { partShortcut } from './keys'
import { LibraryBranch } from './LibraryBranch'
import { translate } from '../locales/catalog'
import { BulkFields } from './Find'
import { ModelTools, ManageModels } from './Implementations'
import { RegionTools } from './Regions'
import { Instruments, useAnalysis } from './Lab'
import { Sizing } from './Sizing'
import { Models } from './Models'
import { combinational } from '../simulation/logic'
import { partDomain } from '../core/model'
import { widthOf, groupOf } from '../core/devices'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  Play,
  Square,
  Search,
  ChevronDown,
  Plus,
  Check,
  X,
  Box,
  ArrowRight,
  ArrowLeft,
  CirclePlus,
  CircuitBoard,
  Pencil,
  Waypoints,
} from 'lucide-react'
import { type Translate, type Key } from '../locales/catalog'
import {
  paletteType,
  type Part,
  type Wire,
  type Lib,
  type Circuit,
  pinsFor,
  isGate,
  getGroup,
  isNote,
} from '../core/model'
import { evaluate, type Signals, type Bit } from '../simulation/digital'
import { Button } from './base'
import { Thumbnail, title } from './symbols'
import { matches } from '../core/variants'
import { compatible } from '../core/packages'
export function Section({
  name,
  children,
  initial = true,
}: {
  name: string
  children: ReactNode
  initial?: boolean
}) {
  const [open, set] = useState(initial)
  return (
    <section>
      <button className="section-title" aria-expanded={open} onClick={() => set(!open)}>
        <ChevronDown style={{ transform: open ? '' : 'rotate(-90deg)' }} />
        {name}
      </button>
      {open && children}
    </section>
  )
}
export function Library({
  t,
  l,
  choose,
  chooseWire,
  wiring,
  placing,
  make,
  shortcuts,
}: {
  shortcuts: Partial<Record<Key, string>>
  t: Translate
  l: Lib
  choose: (type: string) => void
  chooseWire: () => void
  wiring: boolean
  placing?: string
  make: () => void
}) {
  const [query, set] = useState('')
  const [branch, open] = useState('')
  const branchTimer = useRef<number | undefined>(undefined)
  const [dragging, drag] = useState(false)
  const english = translate(0)
  const branchProps = (id: string) => ({
    id,
    title: t(id as Key),
    search: query,
    active: branch,
    timer: branchTimer,
    change: (next: string) => open((old) => (next || old === id ? next : old)),
  })
  useEffect(() => {
    const cancelTimer = () => {
      window.clearTimeout(branchTimer.current)
      branchTimer.current = undefined
    }
    const closeBranch = () => {
      cancelTimer()
      open('')
    }
    const hide = (e: Event) => {
      if (!(e.target as HTMLElement)?.closest?.('.partBranch')) closeBranch()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const button = document.querySelector<HTMLButtonElement>(
          '.library .branchButton[aria-expanded="true"]',
        )
        const pending = branchTimer.current !== undefined
        closeBranch()
        if (!button && !pending) return
        if (button?.closest('.partBranch')?.contains(document.activeElement)) button.focus()
        e.preventDefault()
        e.stopPropagation()
      }
    }
    document.addEventListener('pointerdown', hide)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', closeBranch)
    return () => {
      cancelTimer()
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', closeBranch)
    }
  }, [])
  const { mode } = useAnalysis()
  const [filter, filterBy] = useState(false)
  const relevant = (k: string) => {
    if (query || !filter || ['input', 'output', 'text', 'region'].includes(k)) return true
    const d = partDomain({ type: k } as Part, l)
    return d === mode
  }
  const match = (k: string) => componentMatches(k, t, l, query)
  const catalog = drawCatalog(l)
  const searchTerm = query.trim().toLowerCase()
  const wireHint = shortcuts.wire
  const wireVisible = [t('wire'), english('wire'), 'провід дріт провідник cable câble connection', wireHint]
    .join(' ')
    .toLowerCase()
    .includes(searchTerm)
  const visible = Object.entries(catalog).map(([name, items]) =>
    [name, items.filter((k) => drawPart(k) && relevant(k) && match(k))] as const,
  )
  const renderTile = (k: string, name: string) => {
    const text = (k === 'dcv' ? t('powerSupply') : title(k, t, l)) + (l.has(k) ? ' v' + l.get(k)!.version : '')
    const hint = partShortcut(k, shortcuts, paletteType, (item) => title(item, t, l))
    return (
      <button
        key={k}
        draggable
        title={hint ? text + ' (' + hint + ')' : text}
        data-kind={k}
        data-category={name}
        className={placing === k ? 'picked' : ''}
        onClick={() => { open(''); choose(k) }}
        onDragStart={(e) => {
          drag(true)
          e.dataTransfer.setData('application/x-ewb', k)
          e.dataTransfer.effectAllowed = 'copy'
        }}
      >
        {l.get(k)?.image ? (
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26">
            <SymbolArtwork href={l.get(k)?.image} color={l.get(k)?.color} width={26} height={26} />
          </svg>
        ) : (
          <Thumbnail type={k} />
        )}
        <span>{text}</span>
      </button>
    )
  }
  return (
    <aside
      className="library"
      data-dragging={dragging || undefined}
      onDragEnd={() => {
        drag(false)
        open('')
      }}
    >
      <div className="panelhead">
        <h2>{t('libraryHeading')}</h2>
        <Button title={t('create')} onClick={make}>
          <Plus />
        </Button>
      </div>
      <div className="search">
        <Search />
        <input
          data-component-search=""
          aria-label={t('search')}
          placeholder={t('search')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              open('')
              set('')
              e.currentTarget.blur()
              return
            }
            if (!query.trim() || !['ArrowDown', 'Enter'].includes(e.key)) return
            const hit = e.currentTarget
              .closest('aside')
              ?.querySelector<HTMLButtonElement>('button[data-kind], button[data-library-tool]')
            if (!hit) return
            e.preventDefault()
            e.stopPropagation()
            if (e.key === 'Enter') {
              e.currentTarget.blur()
              hit.click()
            } else hit.focus()
          }}
          value={query}
          onChange={(e) => {
            open('')
            set(e.target.value)
          }}
        />
        {query && (
          <button onClick={() => set('')}>
            <X />
          </button>
        )}
      </div>
      <select
        className="libraryFilter"
        aria-label={t('library')}
        value={+filter}
        onChange={(e) => filterBy(!!+e.target.value)}
      >
        <option value={0}>{t('allParts')}</option>
        <option value={1}>{t('modeParts')}</option>
      </select>
      <div className="scroll" onScroll={() => open('')}>
        {wireVisible && (
          <div className="tiles devices">
            <button
              type="button"
              data-library-tool="wire"
              className={wiring ? 'picked' : ''}
              style={{ gridColumn: '1 / -1', flexDirection: 'row', minHeight: 34, cursor: 'pointer' }}
              aria-pressed={wiring}
              title={t('wire') + (wireHint ? ' (' + wireHint + ')' : '')}
              onClick={() => {
                open('')
                chooseWire()
              }}
            >
              <Waypoints size={18} aria-hidden="true" />
              <span>{t('wire')}</span>
              {wireHint && <kbd aria-hidden="true">{wireHint}</kbd>}
            </button>
          </div>
        )}
        {visible.map(([name, keys]) => {
          const isBlock = name === 'drawBlocks'
          if (!keys.length && (!isBlock || query)) return null
          const isCustomTile = (k: string) => l.has(k) && !isDrawBlock(k)
          const ordinary = keys.filter((k) => !isCustomTile(k))
          const custom = keys.filter(isCustomTile)
          return (
            <LibraryBranch key={name} {...branchProps(name)} count={keys.length}>
              {ordinary.length > 0 && (
                <div className={'tiles ' + (groupOf(ordinary[0]) ? 'devices' : '')}>
                  {ordinary.map((k) => renderTile(k, name))}
                </div>
              )}
              {isBlock && (custom.length > 0 || !query) && (
                <div className="tiles mine">
                  {custom.map((k) => renderTile(k, name))}
                  {!query && <button className="create" onClick={make}><CirclePlus />{t('create')}</button>}
                </div>
              )}
            </LibraryBranch>
          )
        })}
        {query && !wireVisible && !visible.some(([, keys]) => keys.length) && (
          <p className="empty">{t('noResults')}</p>
        )}
      </div>
    </aside>
  )
}
export function Field({
  value,
  onChange,
  label,
  type = 'text',
  min,
  max,
  step,
  placeholder,
}: {
  value: string | number
  onChange: (n: string) => void
  label?: string
  type?: string
  min?: number
  max?: number
  step?: number | 'any'
  placeholder?: string
}) {
  const [draft, set] = useState(String(value))
  useEffect(() => set(String(value)), [value])
  return (
    <input
      aria-label={label}
      value={draft}
      type={type}
      min={min}
      max={max}
      step={step}
      maxLength={100}
      placeholder={placeholder}
      onChange={(e) => set(e.target.value)}
      onBlur={(e) => {
        if (
          e.target.validity.valid &&
          draft !== String(value) &&
          (type !== 'number' || draft !== '') &&
          (label !== 'HEX' || /^#[0-9a-f]{6}$/i.test(draft))
        )
          onChange(draft)
        set(String(value))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          e.currentTarget.value = String(value)
          set(String(value))
        }
      }}
    />
  )
}
const colors = ['#2563eb', '#8954db', '#e05059', '#ef9424', '#13a577']
export function Colors({ t, value, set }: { t: Translate; value?: string; set: (v?: string) => void }) {
  const [extra, show] = useState(false)
  const [recent, recentSet] = useState<string[]>(() => {
    try {
      return (JSON.parse(localStorage.getItem('recent') || '[]') as string[])
        .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
        .slice(0, 6)
    } catch {
      return []
    }
  })
  function remember(s: string) {
    const arr = [s, ...recent.filter((k) => s !== k)].slice(0, 6)
    recentSet(arr)
    try {
      localStorage.setItem('recent', JSON.stringify(arr))
    } catch {}
  }
  return (
    <div className="colors">
      <span>{t('color')}</span>
      <div className="palette">
        {[undefined, ...colors].map((v) => (
          <button
            key={v ?? 'd'}
            className={'swatch ' + (v === value ? 'current' : '')}
            style={{ background: v || 'var(--symbol)' }}
            onClick={() => set(v)}
            title={v || t('resetColor')}
          >
            {v === value && <Check />}
          </button>
        ))}
        <button
          className="swatch extra"
          title={t('customColor')}
          onClick={() => show(!extra)}
          style={{ background: value && !colors.includes(value) ? value : '' }}
        >
          <Plus />
        </button>
      </div>
      {extra && (
        <>
          <div className="row">
            <input
              type="color"
              aria-label={t('customColor')}
              value={value || '#24344b'}
              onChange={(e) => {
                set(e.target.value)
                remember(e.target.value)
              }}
            />
            <Field
              label="HEX"
              value={value || '#24344b'}
              onChange={(s) => {
                set(s)
                remember(s)
              }}
            />
          </div>
          <div className="palette">
            {recent.map((v) => (
              <button
                key={v}
                className="swatch"
                style={{ background: v }}
                title={v}
                onClick={() => set(v)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
export function Truth({ p, l, values }: { p: Part; l: Lib; values: Signals }) {
  const pins = pinsFor(p, l),
    n = pins.filter((q) => q.dir === 'in').length
  return (
    <table>
      <thead>
        <tr>
          {pins.map((q) => (
            <th key={q.id}>{q.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: 2 ** n }, (_, i) => {
          const data = i.toString(2).padStart(n, '0').split('') as Bit[]
          return (
            <tr
              key={i}
              className={
                data.every((v, j) => v === values.get(p.id + '.' + pins[j].id)) ? 'highlight' : ''
              }
            >
              {[...data, ...combinational(p, data, evaluate)].map((a, j) => (
                <td key={j}>{a}</td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
export type InspectorProps = {
  t: Translate
  l: Lib
  c: Circuit
  ids: string[]
  values: Signals
  action: (a: Key) => void
  change: (v: Partial<Part & Wire>) => void
  clear: () => void
  rename: () => void
  name: string
}
export function Inspector({
  t,
  l,
  c,
  ids,
  values,
  action,
  change,
  clear,
  rename,
  name,
}: InspectorProps) {
  const p = ids.length === 1 ? c.parts.find((o) => o.id === ids[0]) : undefined
  const w = ids.length === 1 ? c.wires.find((o) => o.id === ids[0]) : undefined
  const picks = new Set(ids),
    chosen = ids.length ? c.parts.filter((o) => picks.has(o.id)) : []
  const def = p && l.get(p.impl ?? p.type),
    group = p && getGroup(p.type),
    hasParts = ids.length > 0 && c.parts.some((p) => picks.has(p.id))
  const lab = useAnalysis()
  const runningRegion = lab.locked && p?.type==='region' && lab.target?.region===p.id
  const obj = p || w
  return (
    <aside className="inspector">
      <div className="panelhead">
        <h2>{t('properties')}</h2>
        {ids.length > 0 && (
          <Button title={t('close')} onClick={clear}>
            <Check />
          </Button>
        )}
      </div>
      <div className="scroll">
        {ids.length ? (
          <>
            <div className="details">
              <div className="itemname">
                <div className="iconbox">
                  {p ? <Thumbnail type={p.type} /> : w ? <CircuitBoard /> : <Box />}
                </div>
                <div>
                  <h3>
                    {p
                      ? title(p.type, t, l) + (isGate(p) ? ' ' + t('gate') : '')
                      : w
                        ? t('wire')
                        : t('selection')}
                  </h3>
                  <p>
                    {p
                      ? def
                        ? 'v' + def.version
                        : group
                          ? t(group)
                          : p.ref
                      : w
                        ? values.get(w.a.id + '.' + w.a.pin)
                        : ids.length + ' ' + t('elements').toLowerCase()}
                  </p>
                </div>
              </div>
              {p && ['motor', 'solenoid'].includes(p.type) && (
                <div className="modelStatus">{t(p.type === 'motor' ? 'motorNote' : 'coilNote')}</div>
              )}
              {p?.type === 'region' && (
                <>
                  <button
                    className="primary"
                    data-run-region=""
                    disabled={lab.locked && !runningRegion}
                    onClick={() => action(runningRegion ? 'stop' : 'runRegion')}
                  >
                    {runningRegion ? <Square size={14} /> : <Play size={15} />}
                    {t(runningRegion ? 'stop' : 'runRegion')}
                  </button>
                  <small data-region-info="">{t(lab.target?.issue ?? (lab.target?.region && lab.blocked ? lab.warnings : undefined) ?? 'regionHelp')}</small>
                </>
              )}
              <Instruments p={p} w={w} />
              <Sizing />
              {def?.description && <p>{def.description}</p>}
              {p && (
                <label>
                  {t('ref')}
                  <Field
                    label={t('ref')}
                    value={p.ref}
                    onChange={(s) => {
                      if (s.trim()) change({ ref: s.trim() })
                    }}
                  />
                </label>
              )}
              {obj && (
                <label>
                  {t('label')}
                  <Field
                    label={t('label')}
                    value={obj.label}
                    placeholder={p && isGate(p) ? title(p.type, t, l) : '—'}
                    onChange={(s) => change({ label: s })}
                  />
                </label>
              )}
              {p && (
                <>
                  <Models t={t} l={l} p={p} change={change} />
                  {p.type === 'clock' && (
                    <label>
                      {t('period')}
                      <Field
                        type="number"
                        min={1}
                        max={100000}
                        value={p.period}
                        onChange={(s) => change({ period: +s })}
                      />
                    </label>
                  )}
                  {widthOf(p) === 1 &&
                    ['input', 'logicDrive', 'dff', 'tff', 'latch'].includes(p.type) && (
                      <label>
                        {t(['input', 'logicDrive'].includes(p.type) ? 'state' : 'initial')}
                        <select
                          value={p.level}
                          onChange={(e) => change({ level: +e.target.value as 0 | 1 })}
                        >
                          <option>0</option>
                          <option>1</option>
                        </select>
                      </label>
                    )}
                  {p.type === 'region' &&
                    (['w', 'h'] as const).map((a) => (
                      <label key={a}>
                        {t(a === 'w' ? 'width' : 'height')}
                        <Field
                          type="number"
                          min={10}
                          max={100000}
                          value={p[a]}
                          onChange={(s) => change({ [a]: +s })}
                        />
                      </label>
                    ))}
                  <label>
                    {t('position')}
                    <span className="xy">
                      {(['x', 'y'] as const).map((k) => (
                        <span key={k}>
                          {k.toUpperCase()}
                          <Field
                            label={k.toUpperCase()}
                            type="number"
                            min={-1e12}
                            max={1e12}
                            value={+p[k].toFixed(2)}
                            onChange={(s) => change({ [k]: +s })}
                          />
                        </span>
                      ))}
                    </span>
                  </label>
                  <label>
                    {t('rotation')}
                    <Field
                      label={t('rotation')}
                      type="number"
                      min={0}
                      max={360}
                      step="any"
                      value={+(p.turn * 90).toFixed(4)}
                      onChange={(s) => change({ turn: (+s % 360) / 90 })}
                    />
                    °
                  </label>
                </>
              )}
              {chosen.length > 1 && <BulkFields parts={chosen} />}
              {hasParts && <ModelTools key={chosen[0]?.id} parts={chosen} />}
              <Colors t={t} value={obj?.color} set={(color) => change({ color })} />
              {w && (
                <button className="secondary" onClick={() => change({ via: [] })}>
                  {t('resetRoute')}
                </button>
              )}
              {def && (
                <>
                  <button className="secondary" onClick={() => action('internals')}>
                    {t('internals')}
                  </button>
                  {[...l.values()].some((d) => compatible(def, d) && (!p?.impl || matches(p, d, l))) && (
                    <button className="secondary" onClick={() => action('upgrade')}>
                      {t('upgrade')}
                    </button>
                  )}
                </>
              )}
              {!obj && hasParts && (
                <>
                  <button className="secondary" onClick={() => action('group')}>
                    {t('group')}
                  </button>
                  <button className="primary" onClick={() => action('create')}>
                    {t('create')}
                  </button>
                </>
              )}
            </div>
            {p && partDomain(p, l) === 'digital' && !isNote(p) && (
              <Section name={t('pins')}>
                <div className="pinlist">
                  {pinsFor(p, l).map((q) => {
                    const state = values.get(p.id + '.' + q.id)
                    return (
                      <div key={q.id} className="row">
                        {q.dir === 'in' ? <ArrowRight /> : <ArrowLeft />}
                        <strong>{q.name}</strong>
                        <span className="grow">{t(q.dir === 'in' ? 'input' : 'output')}</span>
                        <b className={'badge bit' + state}>{state ?? '—'}</b>
                      </div>
                    )
                  })}
                </div>
              </Section>
            )}
            {p && !p.impl && (isGate(p) || ['adder', 'mux'].includes(p.type)) && (
              <Section name={t('truth')}>
                <Truth p={p} l={l} values={values} />
              </Section>
            )}
          </>
        ) : (
          <>
            <div className="details">
              <div className="itemname">
                <div className="iconbox">
                  <CircuitBoard />
                </div>
                <div>
                  <h3>{name}</h3>
                  <p>{t('sheet')}</p>
                </div>
                <Button title={t('rename')} onClick={rename}>
                  <Pencil />
                </Button>
              </div>
              <Instruments />
              <RegionTools />
              <ManageModels />
              <div className="row">
                {t('library')}
                <strong>{c.parts.length}</strong>
              </div>
              <div className="row">
                {t('wires')}
                <strong>{c.wires.length}</strong>
              </div>
              {hasParts || c.parts.length > 0 ? (
                <button className="secondary" onClick={() => action('selectAll')}>
                  {t('selectAll')}
                </button>
              ) : null}
            </div>
            <details className="details guide">
              <summary>{t('guide')}</summary>
                  <p>{t('tip1')}</p>
                  <p>{t('tip2')}</p>
            </details>
          </>
        )}
      </div>
    </aside>
  )
}
