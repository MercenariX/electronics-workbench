import { componentTerms } from './componentSearch'
import { useMemo, useState } from 'react'
import type { Key } from '../locales/catalog'
import { type Part, groups, pinsFor, key } from '../core/model'
import { eng, parseSI } from '../core/devices'
import { parameterName } from '../core/parameters'
import {
  bulkParameter,
  commonFields,
  comparisons,
  filterParts,
  targets,
  type Filters,
  type Hit,
  type Reading,
  type ResultKind,
} from '../core/selection'
import { matches } from '../core/variants'
import { activeModel } from '../core/revisions'
import { title } from './symbols'
import { Dialog } from './base'
import { useWorkspace } from './Workspace'
const measures = { logic: '', voltage: 'V', current: 'A', power: 'W' }
export function BulkFields({ parts, hits }: { parts: Part[]; hits?: Hit[] }) {
  const { t, l, tab, doc, apply, models } = useWorkspace()
  const [key, select] = useState(''),
    [value, set] = useState(''),
    [error, warn] = useState(false)
  const fields = useMemo(() => commonFields(parts, l).filter((v) => !v.topology), [parts, l])
  const p = parts[0],
    field = fields.find((f) => f.key === key),
    unit = field?.unit ?? ''
  const n = parseSI(value, unit)
  const next = hits ? targets(hits) : [{ sheet: tab.id, ids: parts.map((p) => p.id) }]
  if (!p || (!fields.length && !hits)) return null
  const options = hits ? doc.defs.filter((d) => matches(p, d, l)) : []
  return (
    <details className="modelFields bulkFields">
      <summary>
        {t(hits ? 'editMatched' : 'editShared')} · {parts.length}
      </summary>
      {hits && (options.length || p.impl || p.rules) ? (
        <label>
          {t('modelChoice')}
          <select
            aria-label={t('modelChoice')}
            value=""
            onChange={(e) => models(parts, e.target.value, doc, next)}
          >
            <option value="" disabled>
              —
            </option>
            <option value={p.type}>
              {t('native')} · {title(p.type, t, l)}
            </option>
            {options.map((o) => (
              <option value={o.id} key={o.id}>
                {o.name} v{o.version}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {fields.length > 0 && (
        <>
          <select
            data-bulk-field=""
            aria-label={t('findField')}
            value={field ? key : ''}
            onChange={(e) => {
              select(e.target.value)
              set('')
              warn(false)
            }}
          >
            <option value="">— {t('findField')}</option>
            {fields.map((o) => (
              <option key={o.key} value={o.key}>
                {parameterName(t, o)} {o.unit}
              </option>
            ))}
          </select>
          {field && (
            <>
              <input
                data-bulk-value=""
                aria-label={t('findNumeric')}
                placeholder={eng(field.value, unit)}
                value={value}
                aria-invalid={!!value && !Number.isFinite(n)}
                onChange={(e) => {
                  set(e.target.value)
                  warn(false)
                }}
              />
              <button
                className="secondary"
                data-bulk-apply=""
                disabled={!value.trim() || !Number.isFinite(n)}
                onClick={() => {
                  const plan = bulkParameter(doc, next, field, n)
                  if (!plan.changed) return warn(true)
                  apply(plan, [
                    parameterName(t, field) + ' → ' + eng(n, field.unit, 9),
                    ...(plan.skipped.length ? [t('modelConflict')] : []),
                  ])
                }}
              >
                {t('applyShared')}
              </button>
              {error && <p className="warn">{t('modelConflict')}</p>}
            </>
          )}
        </>
      )}
    </details>
  )
}
export function Find({ close, reading }: { close: () => void; reading: Reading }) {
  const { doc, l, t, tab, ids, go } = useWorkspace()
  const [filters, set] = useState<Filters>({ scope: 'active', op: '=', state: '1' })
  const [value, text] = useState(''),
    [net, connect] = useState('')
  const patch = (v: Partial<Filters>) => set((old) => ({ ...old, ...v }))
  const options = useMemo(() => {
    const parts = doc.sheets.flatMap((s) => s.circuit.parts)
    const all = new Set(parts.map((p) => p.type))
    const groups = [...new Set(parts.map((p) => p.group).filter(Boolean))]
    return { all: [...all], groups, fields: commonFields(parts, l) }
  }, [doc.sheets, l])
  const terminals = useMemo(() => {
    const list = new Map<string, string>()
    for (const p of tab.circuit.parts)
      for (const q of pinsFor(p, l)) {
        const k = p.id + '.' + q.id
        list.set(k, k)
        if (!list.has(p.ref + '.' + q.name)) list.set(p.ref + '.' + q.name, k)
      }
    for (const w of tab.circuit.wires) list.set(w.id, key(w.a))
    return list
  }, [tab.circuit, l])
  const resolve = net.trim() ? (terminals.get(net.trim()) ?? '@missing') : undefined
  const fields = options.fields,
    prop = fields.find((q) => q.key === filters.parameter)
  const readingKey = filters.sample,
    unit = readingKey ? measures[readingKey] : prop?.unit
  const numeric = readingKey ? readingKey !== 'logic' : !!prop
  const n = value.trim() && numeric ? parseSI(value, unit) : undefined
  const hits = filterParts(doc, l, ids, { ...filters, value: n, net: resolve }, reading, (p) =>
    componentTerms(p.type, t, l),
  )
  const parts = hits.flatMap((h) => h.parts)
  function jump(h: Hit, parts: Part[]) {
    close()
    go(
      h.sheet,
      parts.map((p) => p.id),
    )
  }
  const any = <option value="">{t('findAny')}</option>
  return (
    <Dialog t={t} close={close} title={t('findParts')}>
      <div className="findGrid">
        <input
          className="span2"
          autoFocus
          aria-label={t('findText')}
          placeholder={t('findText')}
          value={filters.query ?? ''}
          onChange={(e) => patch({ query: e.target.value })}
        />
        <label>
          {t('targetScope')}
          <select
            data-find="scope"
            value={filters.scope}
            onChange={(e) => patch({ scope: e.target.value as Filters['scope'] })}
          >
            {(
              [
                ['active', 'activeBoard'],
                ['selection', 'selection'],
                ['workspace', 'canvasScope'],
                ['project', 'projectScope'],
              ] as const
            ).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('findCategory')}
          <select data-find="category" onChange={(e) => patch({ category: e.target.value })}>
            {any}
            {[...Object.keys(groups), 'custom'].map((k) => (
              <option key={k} value={k}>
                {t(k as Key)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('findType')}
          <select data-find="type" onChange={(e) => patch({ type: e.target.value })}>
            {any}
            {options.all.map((k) => (
              <option value={k} key={k}>
                {title(k, t, l)}
                {l.has(k) ? ' v' + l.get(k)!.version : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('modelChoice')}
          <select data-find="model" onChange={(e) => patch({ model: e.target.value })}>
            {any}
            <option value="@">{t('native')}</option>
            <option value="#">{t('truth')}</option>
            {doc.defs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} v{d.version}
              </option>
            ))}
          </select>
        </label>
        <details className="span2">
          <summary>{t('findMore')}</summary>
          <div className="findGrid">
            <label>
              {t('findGroup')}
              <select data-find="group" onChange={(e) => patch({ group: e.target.value })}>
                {any}
                <option value="*">{t('findGrouped')}</option>
                {options.groups.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('findVersion')}
              <input
                data-find="version"
                type="number"
                min={1}
                placeholder={t('findAny')}
                onChange={(e) => patch({ version: e.target.value ? +e.target.value : undefined })}
              />
            </label>
            <label className="span2">
              {t('findNet')}
              <input
                data-find="net"
                placeholder={t('netSearch')}
                list="namedTerminals"
                value={net}
                onChange={(e) => connect(e.target.value)}
                aria-invalid={resolve === '@missing'}
              />
              <datalist id="namedTerminals">
                {[...terminals.keys()]
                  .filter((o) => !net || o.toLowerCase().includes(net.toLowerCase()))
                  .slice(0, 160)
                  .map((k) => (
                    <option key={k} value={k} />
                  ))}
              </datalist>
            </label>
            <label>
              {t('findField')}
              <select
                data-find="field"
                value={filters.parameter ?? ''}
                onChange={(e) => {
                  patch({ parameter: e.target.value, sample: undefined })
                  text('')
                }}
              >
                {any}
                {fields.map((q) => (
                  <option key={q.key} value={q.key}>
                    {parameterName(t, q)} {q.unit}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('findReading')}
              <select
                data-find="result"
                value={readingKey ?? ''}
                onChange={(e) => {
                  patch({ sample: (e.target.value as ResultKind) || undefined, parameter: undefined })
                  text('')
                }}
              >
                {any}
                {(Object.keys(measures) as ResultKind[]).map((k) => (
                  <option key={k} value={k}>
                    {t(k === 'logic' ? 'findLogic' : k)}
                  </option>
                ))}
              </select>
            </label>
            {numeric && (
              <>
                <select
                  data-find="condition"
                  aria-label={t('findField')}
                  value={filters.op}
                  onChange={(e) => patch({ op: e.target.value as Filters['op'] })}
                >
                  {comparisons.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <input
                  data-find="number"
                  value={value}
                  onChange={(e) => text(e.target.value)}
                  aria-invalid={Number.isNaN(n)}
                  placeholder={t('findNumeric') + ' ' + (unit ?? '')}
                />
              </>
            )}
            {readingKey === 'logic' && (
              <select
                data-find="state"
                value={filters.state}
                onChange={(e) => patch({ state: e.target.value })}
              >
                {['1', '0', 'X', 'Z'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            )}
            {(net || readingKey) && <p className="span2">{t('findLocal')}</p>}
          </div>
        </details>
      </div>
      <div className="row">
        <strong>
          {t('findHits')} · <span data-hit-count="">{parts.length}</span>
        </strong>
        <button
          className="primary"
          disabled={!parts.length}
          onClick={() => jump(hits[0], hits[0].parts)}
        >
          {t('select')} {hits[0]?.sheet.name}
        </button>
      </div>
      <div className="hitList">
        {hits.map((h) => (
          <div key={h.sheet.id}>
            <button onClick={() => jump(h, h.parts)}>
              {h.sheet.name} · {h.parts.length}
            </button>
            {h.parts.slice(0, Math.min(80, Math.ceil(480 / hits.length))).map((p) => (
              <button key={p.id} title={p.id} onClick={() => jump(h, [p])}>
                <b>{p.ref}</b>
                <span>{p.label || title(p.type, t, l)}</span>
                <small>{l.get(activeModel(p))?.name}</small>
              </button>
            ))}
          </div>
        ))}
        {!parts.length && <p>{t('noResults')}</p>}
      </div>
      {!!parts.length && <BulkFields parts={parts} hits={hits} />}
    </Dialog>
  )
}
