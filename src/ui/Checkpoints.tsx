import { editorProject, storageProject } from '../core/editorProject'
import { useMemo, useState, useEffect, useRef } from 'react'
import { compare, forget, mark, recover } from '../core/checkpoints'
import { checkSnapshot } from './recovery'
import { type Project } from '../core/model'
import { useWorkspace } from './Workspace'
import { Dialog } from './base'

export function Checkpoints({ close, restore }: { close: () => void; restore: (doc: Project) => void }) {
  const { doc, t, ask, commit } = useWorkspace()
  const marks = doc.checkpoints ?? []
  const [name, set] = useState(''),
    [choice, select] = useState(marks.at(-1)?.id),
    [failed, fail] = useState(false)
  const [busy, wait] = useState(false)
  const cancel = useRef<(() => void) | undefined>(undefined)
  useEffect(() => () => cancel.current?.(), [])
  const active = marks.find((o) => o.id === choice)
  const diff = useMemo(() => active && compare(active.state, storageProject(doc)), [active, doc])
  const full = marks.length >= 24
  function save(restoring = false) {
    if (full || busy) return
    try {
      const next = restoring
        ? recover(
            storageProject(doc),
            active!.id,
            t('checkpointBefore') + ' · ' + new Date().toLocaleString(document.documentElement.lang),
          )
        : mark(storageProject(doc), name)
      wait(true)
      cancel.current = checkSnapshot(
        next,
        () => {
          wait(false)
          if (restoring) {
            restore(next)
            close()
          } else {
            commit(editorProject(next))
            select(next.checkpoints!.at(-1)!.id)
            set('')
            fail(false)
          }
        },
        () => {
          wait(false)
          fail(true)
        },
      )
    } catch {
      wait(false)
      fail(true)
    }
  }
  return (
    <Dialog close={close} title={t('checkpoints')} t={t}>
      <form
        className="checkpointAdd"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <input
          maxLength={128}
          aria-label={t('name')}
          placeholder={t('name')}
          disabled={busy}
          autoFocus
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={!name.trim() || full || busy} className="primary">
          {t('checkpointAdd')}
        </button>
      </form>
      {busy && <progress aria-label={t('running')} />}
      {full && <p className="warn">{t('checkpointLimit')}</p>}
      {failed && <p className="warn">{t('saveError')}</p>}
      {active && diff && (
        <>
          <select
            disabled={busy}
            aria-label={t('checkpoints')}
            value={choice}
            onChange={(e) => select(e.target.value)}
          >
            {[...marks].reverse().map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} · {new Date(h.created).toLocaleString(document.documentElement.lang)}
              </option>
            ))}
          </select>
          <strong>{t('checkpointCompare')}</strong>
          <div className="diffGrid">
            {(
              [
                ['diffAdded', diff.added],
                ['diffRemoved', diff.removed],
                ['diffEdited', diff.properties],
                ['diffMoved', diff.moved],
                ['parameters', diff.parameters],
                ['modelManage', diff.models],
                ['wires', diff.wires],
                ['diffDefs', diff.definitions],
                ['diffSheets', diff.boards],
              ] as const
            ).map(([label, n]) => (
              <div key={label}>
                <b>{n}</b>
                {t(label)}
              </div>
            ))}
          </div>
          {diff.details.length > 0 && (
            <div className="diffNotes">
              {diff.details.map((o, i) => (
                <p key={i}>{o}</p>
              ))}
            </div>
          )}
          <p>{t('checkpointHint')}</p>
          <div className="row">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => ask('checkpointDelete', () => commit(forget(doc, active.id)))}
            >
              {t('delete')}
            </button>
            <span className="grow" />
            <button className="primary" disabled={busy || full} onClick={() => save(true)}>
              {t('checkpointRecover')}
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
