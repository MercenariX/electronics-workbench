import { useMemo, useState } from 'react'
import { SpiceError, importSpice } from '../core/spice'
import { merge, serialize } from '../core/packages'
import type { Translate } from '../locales/catalog'
import type { Definition, Project } from '../core/model'
import { Dialog } from './base'
const example = `.SUBCKT Zload P N
R1 P N 4.7k
C1 P N 47n
.ENDS Zload`
export function SpiceImport({
  t,
  doc,
  close,
  accept,
}: {
  t: Translate
  doc: Project
  close: () => void
  accept: (defs: Definition[], id: string) => void
}) {
  const [value, edit] = useState(''),
    [selected, select] = useState(''),
    [reading, busy] = useState(false),
    [fileError, warn] = useState(false)
  const draft = useMemo(() => {
    if (!value.trim()) return {}
    try {
      const pkg = importSpice(value)
      const { defs } = merge(doc.defs, pkg)
      serialize({ ...doc, defs })
      return { defs, added: defs.slice(doc.defs.length) }
    } catch (e) {
      return {
        error:
          e instanceof SpiceError ? t('sourceLine') + ' ' + e.line + ' · ' + t(e.reason) : t('invalid'),
      }
    }
  }, [doc.defs, value, t])
  const id = draft.added?.find((d) => d.id === selected)?.id ?? draft.added?.at(-1)?.id
  return (
    <Dialog t={t} title={t('spice')} close={close}>
      <p>{t('spiceHelp')}</p>
      <div className="row importTools">
        <input
          type="file"
          aria-label={t('spice')}
          disabled={reading}
          accept=".cir,.sp,.spi,.spice,.lib,.txt"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            busy(true)
            warn(false)
            try {
              if (f.size > 256000) throw Error()
              edit(await f.text())
            } catch {
              warn(true)
            } finally {
              busy(false)
            }
          }}
        />
        {!value && (
          <button
            className="secondary"
            disabled={reading}
            onClick={() => {
              edit(example)
              warn(false)
            }}
          >
            {t('spiceExample')}
          </button>
        )}
      </div>
      <textarea
        aria-label=".SUBCKT"
        className="spiceText"
        autoFocus
        spellCheck={false}
        placeholder={example}
        value={value}
        disabled={reading}
        onChange={(e) => {
          edit(e.target.value)
          warn(false)
        }}
      />
      {fileError || draft.error ? (
        <p className="warn">{fileError ? t('invalid') : draft.error}</p>
      ) : (
        draft.added && (
          <>
            <p>
              {t('parts')} · {draft.added.map((d) => d.name).join(', ')}
            </p>
            <label>
              {t('spicePlace')}
              <select value={id} onChange={(e) => select(e.target.value)}>
                {draft.added.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.ports.map((q) => q.name).join(' ')}
                  </option>
                ))}
              </select>
            </label>
          </>
        )
      )}
      <p>{t('spiceLimits')}</p>
      <button
        disabled={fileError || reading || !id}
        className="primary"
        onClick={() => draft.defs && id && accept(draft.defs, id)}
      >
        {t('spiceAdd')}
      </button>
    </Dialog>
  )
}
