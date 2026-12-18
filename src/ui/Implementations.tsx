import { useMemo, useState } from 'react'
import { type Part, type Definition, pinsFor, library } from '../core/model'
import { familyView } from '../core/families'
import { canRemove, fork, setDefault, activeModel } from '../core/revisions'
import { matches, offersModels, pinMap, association, shape } from '../core/variants'
import { capability, contract } from '../simulation/contract'
import { useWorkspace } from './Workspace'
import { title } from './symbols'
import { Pencil, Trash2, Copy } from 'lucide-react'
import { Button } from './base'

function uniqueName(d: Definition, all: Definition[]) {
  let i = 2,
    name = ''
  do {
    name = d.name.slice(0, 113) + ' (' + i++ + ')'
  } while (all.some((o) => o.name === name))
  return name
}

export function ModelStatus({ p }: { p: Part }) {
  const { t, l } = useWorkspace()
  const status = useMemo(() => contract(p, l), [p, l])
  if (!status) return null
  const note =
    'cases' in status
      ? t('checkedTable') + ' · ' + status.cases
      : 'issue' in status
        ? t(status.issue)
        : t('trialModel') + ' ' + status.input + ' → ' + status.actual + ' ≠ ' + status.expected
  return (
    <div
      className={'modelStatus' + ('actual' in status ? ' warn' : '')}
      data-proof={'cases' in status ? 'ok' : 'review'}
    >
      {t(capability(p, l))} · {note}
    </div>
  )
}

export function ModelTools({ parts }: { parts: Part[] }) {
  const { t, l, doc, action, tab, commit, link, editDefinition, models, report } = useWorkspace()
  const [source, choose] = useState('')
  const p = parts[0]
  if (!p || !parts.every((q) => offersModels(q, l))) return p?.impl ? <ModelStatus p={p} /> : null
  const uniform = parts.every((q) => q.type === p.type)
  const d = familyView(l.get(activeModel(p)), p)
  const options = doc.defs.filter((o) => matches(p, o, l))
  const sheets = doc.sheets.filter((s) => s.id !== tab.id && s.circuit.parts.length)
  const existing = sheets.find((s) => s.id === source) ?? sheets[0]
  const saved = doc.defaults?.find((o) => o.base === p.type)
  const mapping = d && p.impl ? pinMap(p, d, l) : undefined
  const create = () => {
    if (!d) return action('modelTab')
    // An independent topology captures exactly this size. The generated base remains available.
    const copy = fork({ ...d, family: undefined }, uniqueName(d, doc.defs))
    const next = { ...doc, defs: [...doc.defs, copy] }
    copy.association = association(
      p,
      p.impl ? copy : { ...copy, association: undefined },
      library(next.defs),
    )
    models(parts, copy.id, next)
  }
  function preference(clear = false) {
    try {
      commit(setDefault(doc, p.type, clear ? undefined : activeModel(p)))
    } catch {
      report('incompatiblePins')
    }
  }
  return (
    <>
      {parts.length === 1 && <ModelStatus p={p} />}
      <details className="modelFields modelTools" data-model-tools="">
        <summary>
          {t('modelManage')}
          {parts.length > 1 ? ' · ' + parts.length : ''}
        </summary>
        {parts.length > 1 && (
          <>
            <label>
              {t('modelChoice')}
              <select data-model-bulk="" value="" onChange={(e) => models(parts, e.target.value)}>
                <option value="" disabled>
                  —
                </option>
                <option value={p.type}>
                  {t('native')} · {title(p.type, t, l)}
                </option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} v{o.version}
                  </option>
                ))}
              </select>
            </label>
            {!uniform && <p className="warn">{t('modelSkipped')}</p>}
          </>
        )}
        {d && (
          <>
            <p>
              {d.name} · v{d.version} · {t(capability(p, l))}
            </p>
            <small className="machineId">{d.id}</small>
            {mapping && (
              <details className="pinMapping">
                <summary>{t('bindingMap')}</summary>
                {d.ports.map((port) => (
                  <div className="row" key={port.id}>
                    <b>{pinsFor(p, l).find((q) => q.id === mapping[port.id])?.name}</b> ↔ {port.name}
                  </div>
                ))}
              </details>
            )}
            <button className="secondary" onClick={() => editDefinition(d)}>
              {t('modelShared')}
            </button>
            {!d.tableOnly && (
              <button className="secondary" data-spatial="" onClick={() => editDefinition(d, true)}>
                {t('toCanvas')}
              </button>
            )}
          </>
        )}
        {p.impl && (
          <button className="secondary" onClick={() => models(parts, p.type)}>
            {t('modelReset')}
          </button>
        )}
        {uniform && (
          <button className="secondary" data-fork="" onClick={create}>
            {t('modelFork')}
          </button>
        )}
        {uniform && (
          <>
            <button className="secondary" onClick={() => action('modelTab')}>
              {t('modelTab')}
            </button>
            <button className="secondary" onClick={() => action('modelRegion')}>
              {t('modelRegion')}
            </button>
            {existing && (
              <>
                <select
                  data-link-source=""
                  aria-label={t('modelLink')}
                  value={existing.id}
                  onChange={(e) => choose(e.target.value)}
                >
                  {sheets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.placement ? ' · ' + t('canvasRegion') : ''}
                    </option>
                  ))}
                </select>
                <button className="secondary" data-link="" onClick={() => link(existing)}>
                  {t('modelLink')}
                </button>
              </>
            )}
          </>
        )}
        {d &&
          p.impl &&
          saved?.implementation !== d.id &&
          matches(shape(p.type, d.association?.inputs, d.association?.count), l.get(d.id)!, l) && (
            <button className="secondary" data-default="" onClick={() => preference()}>
              {t('modelDefault')}
            </button>
          )}
        {saved && (
          <>
            <p>
              {t('defaultActive')} · {l.get(saved.implementation)?.name} v
              {l.get(saved.implementation)?.version}
            </p>
            <button className="secondary" onClick={() => preference(true)}>
              {t('defaultRestore')}
            </button>
          </>
        )}
      </details>
    </>
  )
}

export function ManageModels() {
  const { t, doc, commit, ask, editDefinition } = useWorkspace()
  const [id, select] = useState(''),
    [name, set] = useState('')
  const d = doc.defs.find((o) => o.id === id) ?? doc.defs[0]
  if (!d) return null
  const removable = canRemove(doc, d.id)
  const text = name.trim()
  const conflict = doc.defs.some((o) => o.name === text && o.version === d.version)
  return (
    <details className="modelFields modelTools" data-library-models="">
      <summary>
        {t('modelLibrary')} · {doc.defs.length}
      </summary>
      <select
        value={d.id}
        aria-label={t('modelLibrary')}
        onChange={(e) => {
          select(e.target.value)
          set('')
        }}
      >
        {doc.defs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} v{o.version}
          </option>
        ))}
      </select>
      <small className="machineId">{d.id}</small>
      <button className="secondary" onClick={() => editDefinition(d)}>
        {t('modelShared')}
      </button>
      <div className="row">
        <input
          value={name}
          placeholder={d.name}
          maxLength={128}
          aria-label={t('name')}
          onChange={(e) => set(e.target.value)}
        />
        <Button
          title={t('rename')}
          disabled={!text || conflict}
          onClick={() => {
            const defs = doc.defs.map((o) => (o === d ? { ...o, name: text } : o))
            commit({ ...doc, defs })
            set('')
          }}
        >
          <Pencil />
        </Button>
        <Button
          title={t('duplicate')}
          onClick={() => {
            const copy = fork(d, uniqueName(d, doc.defs))
            commit({ ...doc, defs: [...doc.defs, copy] })
            select(copy.id)
            set('')
          }}
        >
          <Copy />
        </Button>
        <Button
          title={t('delete')}
          disabled={!removable}
          onClick={() =>
            ask('modelRemove', () => {
              commit({ ...doc, defs: doc.defs.filter((o) => o !== d) })
              select('')
              set('')
            })
          }
        >
          <Trash2 />
        </Button>
      </div>
      {!removable && <p>{t('inUse')}</p>}
    </details>
  )
}
