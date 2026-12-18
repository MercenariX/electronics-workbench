import { componentTerms, normalizeSearch } from './componentSearch'
import { drawCatalog, drawPart } from './drawCatalog'
import { useState, useEffect, useRef } from 'react'
import { type Key, translate } from '../locales/catalog'
import { isCustom, paletteType } from '../core/model'
import { useWorkspace } from './Workspace'
import { Dialog } from './base'
import { title, Thumbnail } from './symbols'
import { partShortcut } from './keys'
import { Search, ArrowUpRight, CircuitBoard, Command } from 'lucide-react'

type Item = {
  title: string
  category: string
  search: string
  shortcut?: string
  run: () => void
  icon?: string
  disabled?: boolean
}
const alias: Partial<Record<Key, string>> = {
  open: 'import .ewb .ewbs',
  save: 'download',
  findParts: 'filter search type network',
  checkpoints: 'snapshot backup',
  regionBack: 'back parent',
  settings: 'theme styles IEC ANSI language',
  create: 'component schematic',
  spice: '.lib netlist',
  newTruth: 'CSV table',
  internals: 'model hierarchy',
  timing: 'plot graph analyzer oscilloscope',
  experiments: 'testbench sweep experiments verification regression automated testing measurements',
}
export function Palette({
  keys,
  disabled,
  shortcut,
  close,
  place,
}: {
  keys: Key[]
  disabled: (k: Key) => boolean
  shortcut: Partial<Record<Key, string>>
  close: () => void
  place: (k: string) => void
}) {
  const { l, doc, tab, t, action, go } = useWorkspace(),
    en = translate(0)
  const [query, set] = useState(''),
    [pos, move] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const words = normalizeSearch(query).split(/\s+/)
  const entries: Item[] = []
  function add(o: Item) {
    const text = normalizeSearch([o.title, o.category, o.search, o.shortcut].join(' '))
    if (words.every((k) => text.includes(k))) entries.push(o)
  }
  for (const k of new Set(keys))
    if (k !== 'palette')
      add({
        title: t(k),
        category: t('palette'),
        search: k + ' ' + en(k) + ' ' + (alias[k] ?? ''),
        shortcut: shortcut[k] ?? (k === 'pause' ? shortcut.run : undefined),
        run: () => action(k),
        disabled: disabled(k),
      })
  const catalog = drawCatalog(l)
  for (const [g, types] of Object.entries(catalog))
    for (const type of types) {
      if (!drawPart(type)) continue
      const d = l.get(type)
      add({
        title: (type === 'dcv' ? t('powerSupply') : title(type, t, l)) + (d ? ' v' + d.version : ''),
        category: t('insertPart') + ' · ' + t(g as Key),
        icon: type,
        shortcut: partShortcut(type, shortcut, paletteType, (k) => title(k, t, l)),
        search: [
          type,
          title(type, en, l),
          d?.description ?? '',
          isCustom(type) ? d?.id : en(g as Key),
          componentTerms(type, t, l),
        ].join(' '),
        run: () => place(type),
      })
    }
  for (const s of doc.sheets)
    add({
      title: s.name,
      category: t('openBoard'),
      search: s.id + ' ' + (s.placement ? t('canvasRegion') : t('sheet')),
      icon: '@',
      disabled: s === tab,
      run: () => go(s, [], false),
    })
  const q = query.toLowerCase().trim()
  const priority = (o: Item) =>
    Number(!!o.disabled) * 4 +
    (o.title.toLowerCase() === q ? 0 : o.title.toLowerCase().startsWith(q) ? 1 : 2)
  const items = entries.sort((a, b) => priority(a) - priority(b)).slice(0, 100)
  const active = Math.min(pos, items.length - 1)
  function pick(index: number) {
    const o = items[index]
    if (o && !o.disabled) {
      close()
      o.run()
    }
  }
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, query])
  return (
    <Dialog title={t('palette')} close={close} t={t}>
      <div className="paletteSearch">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-label={t('palette')}
          aria-expanded="true"
          aria-controls="commands"
          aria-activedescendant={active < 0 ? undefined : 'cmd' + active}
          placeholder={t('paletteHint')}
          value={query}
          onChange={(e) => {
            set(e.target.value)
            move(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              pick(active)
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              if (items.length)
                move((active + items.length + (e.key === 'ArrowDown' ? 1 : -1)) % items.length)
            }
          }}
        />
      </div>
      <div ref={list} role="listbox" id="commands" className="commandList">
        {items.map((o, i) => (
          <button
            key={i}
            id={'cmd' + i}
            role="option"
            aria-selected={i === active}
            disabled={o.disabled}
            onClick={() => pick(i)}
          >
            {o.icon === '@' ? <CircuitBoard /> : o.icon ? <Thumbnail type={o.icon} /> : <Command />}
            <span>
              {o.title}
              <small>{o.category}</small>
            </span>
            {o.shortcut ? <kbd>{o.shortcut}</kbd> : <ArrowUpRight />}
          </button>
        ))}
        {!items.length && <p>{t('noResults')}</p>}
      </div>
    </Dialog>
  )
}
