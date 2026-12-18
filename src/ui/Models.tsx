import { activeField, enabled, fieldName } from '../core/parameters'
export { fieldName } from '../core/parameters'
import { fitsFamily, familySizes } from '../core/families'
import { useState, useEffect } from 'react'
import { type Translate } from '../locales/catalog'
import { type Part, type Lib, type Circuit, pinsFor } from '../core/model'
import { ruleError, rulesCSV, parseRules } from '../core/truth'
import { type Rules, type Bindings, bindable, matches, offersModels } from '../core/variants'
import { type Bundle } from '../core/packages'
import { useWorkspace } from './Workspace'
import {
  domain,
  params,
  specs,
  eng,
  parseSI,
  gates,
  waves,
  widthOf,
  validParams,
  sourceI,
} from '../core/devices'
import { evaluate, type Bit } from '../simulation/digital'
import { combinational } from '../simulation/logic'
import { wave, waveStats } from '../simulation/wave'
import { Dialog } from './base'
export function NumberField({
  label,
  unit = '',
  value,
  min = -1e12,
  max = 1e12,
  integer = false,
  set,
}: {
  label: string
  unit?: string
  value: number
  min?: number
  max?: number
  integer?: boolean
  set: (n: number) => void
}) {
  const source = eng(value, unit, 10)
  const [s, update] = useState(source)
  useEffect(() => update(source), [source])
  const n = parseSI(s, unit),
    bad = !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))
  return (
    <label title={eng(min, unit) + ' … ' + eng(max, unit)}>
      {label}
      <input
        aria-label={label}
        aria-invalid={bad}
        value={s}
        onChange={(e) => update(e.target.value)}
        onBlur={() => {
          if (!bad && s !== source) set(n)
          update(source)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') update(source)
        }}
      />
    </label>
  )
}
function rows(n: number, calc: (data: Bit[]) => string): Rules {
  return Array.from({ length: 2 ** n }, (_, i) => {
    const when = i.toString(2).padStart(n, '0')
    return { when, then: calc([...when] as Bit[]) }
  })
}
export function RulesEditor({
  t,
  inputs,
  outputs,
  initial,
  calc,
  save,
  cancel,
}: {
  t: Translate
  inputs: string[]
  outputs: string[]
  initial?: Rules
  calc?: (data: Bit[]) => string
  save: (r: Rules) => void
  cancel: () => void
}) {
  const n = inputs.length,
    m = outputs.length
  const blank = { when: '-'.repeat(n), then: 'X'.repeat(m) },
    generate = () => rows(n, calc ?? (() => blank.then))
  const [r, set] = useState(() => initial ?? (n <= 8 ? generate() : [blank]))
  const problem = ruleError(r, n, m)
  const valid = !problem
  const [csvError, setCsvError] = useState(false)
  return (
    <div className="editorRules">
      <p>{t('ruleHelp')}</p>
      <strong>
        {inputs.join(' ')} → {outputs.join(' ')}
      </strong>
      <div className="ruleRows">
        {r.map((rule, i) => (
          <div className="row" key={i}>
            {(['when', 'then'] as const).map((k) => (
              <input
                key={k}
                value={rule[k]}
                aria-label={(k === 'when' ? t('input') : t('output')) + ' ' + (i + 1)}
                maxLength={k === 'when' ? n : m}
                onChange={(e) =>
                  set(
                    r.map((o, j) =>
                      i === j ? { ...o, [k]: e.target.value.toUpperCase().replace('–', '-') } : o,
                    ),
                  )
                }
              />
            ))}
            <button title={t('delete')} onClick={() => set(r.filter((_, j) => i !== j))}>
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button className="secondary" disabled={r.length >= 1024} onClick={() => set([...r, blank])}>
          ＋
        </button>
        {n <= 8 && (
          <button className="secondary" onClick={() => set(generate())}>
            {t('autoRows')}
          </button>
        )}
      </div>
      <div className="ruleTransfer">
        <label className="secondary">
          {t('truthImport')}
          <input
            type="file"
            accept=".csv,.txt"
            data-rule-file=""
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                if (file.size > 262144) throw Error()
                set(parseRules(await file.text(), n, m))
                setCsvError(false)
              } catch {
                setCsvError(true)
              }
            }}
          />
        </label>
        <button
          className="secondary"
          disabled={!valid}
          data-rule-download=""
          onClick={() => {
            const a = document.createElement('a')
            a.download = 'truth-table.csv'
            const url = URL.createObjectURL(
              new Blob([rulesCSV(r, n, m)], { type: 'text/csv;charset=utf-8' }),
            )
            a.href = url
            a.click()
            setTimeout(() => URL.revokeObjectURL(url), 2000)
          }}
        >
          {t('truthExport')}
        </button>
      </div>
      {csvError && <p className="warn">{t('truthCSVError')}</p>}
      {problem && (
        <p className="warn">
          {t(problem.kind)} {'index' in problem ? problem.index : ''}{' '}
          {'other' in problem ? ' / ' + problem.other : ''}
        </p>
      )}
      <div className="row">
        <button className="secondary" onClick={cancel}>
          {t('cancel')}
        </button>
        <button className="secondary" disabled={!valid} onClick={() => save(r)}>
          {t('done')}
        </button>
      </div>
    </div>
  )
}
function Preview({ p, t, set }: { p: Part; t: Translate; set: (v: Partial<Part>) => void }) {
  const n = (k: string) => params(p, k),
    unit = sourceI.includes(p.type) ? 'A' : 'V'
  const modulated = ['amSource', 'fmSource'].includes(p.type),
    noise = p.type === 'noiseSource',
    span = modulated
      ? Math.min(16 / n('freq'), Math.max(2 / n('freq'), 1 / n('modulationHz')))
      : noise
        ? 8 / n('freq')
        : 2 / n('freq')
  const data = Array.from({ length: 241 }, (_, i) => wave(p, n('delay') + (i * span) / 240))
  const stats = waveStats(p)
  const rms = modulated ? Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length) : stats.rms
  const pp = modulated ? Math.max(...data) - Math.min(...data) : stats.pp
  const min = Math.min(...data, 0),
    max = Math.max(...data, 0)
  return (
    <>
      <svg viewBox="0 0 240 76" className="waveplot">
        <path stroke="var(--line)" d={'M0 ' + (6 + (64 * max) / (max - min || 1)) + 'h240'} />
        <polyline
          fill="none"
          stroke="var(--blue)"
          strokeWidth="2"
          points={data.map((v, i) => i + ',' + (6 + (64 * (max - v)) / (max - min || 1))).join(' ')}
        />
      </svg>
      <small>
        RMS {eng(rms, unit)} · Δ {eng(pp, unit)}
        <br />
        {modulated ? t('previewSpan') : noise ? t('noiseHold') : 'T'}{' '}
        {eng(modulated ? span : 1 / n('freq'), 's')}
        {[1, 5].includes(n('wave')) && ' · τ ' + eng(stats.width, 's')}
      </small>
      {n('wave') === 8 && (
        <label>
          {t('arbitrary')} [−1 … 1]
          <textarea
            key={p.samples?.join()}
            defaultValue={p.samples?.join(' ')}
            onBlur={(e) => {
              const samples = e.target.value
                .trim()
                .split(/[ ,;\n]+/)
                .map(Number)
              if (
                samples.length >= 2 &&
                samples.length <= 2048 &&
                samples.every((x) => Math.abs(x) <= 1)
              )
                set({ samples })
              else e.target.value = p.samples!.join(' ')
            }}
          />
        </label>
      )}
    </>
  )
}
export function Models({
  t,
  p,
  l,
  change,
}: {
  t: Translate
  p: Part
  l: Lib
  change: (v: Partial<Part>) => void
}) {
  const [editing, edit] = useState(false),
    [error, warn] = useState(false)
  const { models } = useWorkspace()
  const def = l.get(p.impl ?? p.type),
    fields = specs(p.type),
    n = (k: string) => params(p, k)
  const analog = domain(p.type) === 'analog' && !['analogPort', 'ground'].includes(p.type)
  const compatible = offersModels(p, l)
    ? [...l.values()].filter((d) => matches(p, d, l))
    : [...l.values()].filter((d) => d.id === p.impl)
  const ins = pinsFor(p, l)
    .filter((q) => q.dir === 'in')
    .map((q) => q.name)
  function patch(k: string, v: number) {
    const updated = { ...p.params, [k]: v }
    if (k === 'bits' && p.type === 'input' && widthOf(p) === 1 && v > 1) updated.value = p.level
    const next = {
      ...p,
      params: updated,
      ...(k === 'wave' && v === 8 && !p.samples ? { samples: [0, 1, 0, -1] } : {}),
    }
    const bad = !validParams(next)
    warn(bad)
    if (!bad)
      change({
        params: updated,
        samples: next.samples,
        ...(k === 'bits' && v === 1 && p.type === 'input'
          ? { level: (updated.value || 0) as 0 | 1 }
          : {}),
      })
  }
  const entries = Object.entries(fields)
  const renderField = ([k, s]: (typeof entries)[number]) => {
    if (!enabled(p, k) || (k === 'inputs' && editing)) return null
    const title = fieldName(t, k)
    if (k === 'tuning' || k === 'brightness')
      return (
        <div key={k}>
          <NumberField label={title} {...s} value={n(k)} set={(v) => patch(k, v)} />
          <input
            type="range"
            aria-label={title + ' %'}
            min={s.min}
            max={s.max}
            step={1}
            value={n(k)}
            onChange={(e) => patch(k, +e.target.value)}
          />
        </div>
      )
    if ((k === 'logicLetters' && widthOf(p) !== 1) || (k === 'radix' && widthOf(p) === 1)) return null
    if (k === 'switchPosition') {
      const a = t('throwA'),
        b = t('throwB'),
        both = t('bothThrows')
      const options =
        p.type === 'mbb'
          ? [a, both + ' (A → B)', b, both + ' (B → A)']
          : p.type === 'crossSwitch'
            ? ['A → C / B → D', 'A → D / B → C']
            : [a, b]
      return (
        <label key={k}>
          {title}
          <select value={n(k)} onChange={(e) => patch(k, +e.target.value)}>
            {options.map((o, i) => (
              <option value={i} key={i}>
                {o}
              </option>
            ))}
          </select>
        </label>
      )
    }
    if (k === 'wave' || k === 'radix')
      return (
        <label key={k}>
          {title}
          <select value={n(k)} onChange={(e) => patch(k, +e.target.value)}>
            {(k === 'wave' ? waves.map((w) => t(w)) : ['BIN', 'DEC', 'HEX']).map((s, i) => (
              <option value={i} key={i}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )
    if (k === 'inverted')
      return (
        <div key={k}>
          {title}
          <div className="bits">
            {ins.map((a, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={!!(n(k) & (1 << i))}
                  onChange={() => patch(k, n(k) ^ (1 << i))}
                />
                {a}
              </label>
            ))}
          </div>
        </div>
      )
    if (k === 'closed' && p.type === 'button')
      return (
        <button
          key={k}
          className="secondary"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            patch(k, 1)
          }}
          onPointerUp={() => patch(k, 0)}
          onPointerCancel={() => patch(k, 0)}
        >
          {t('press')}
        </button>
      )
    if (s.integer && s.max === 1)
      return (
        <label key={k} className="check">
          <input type="checkbox" checked={!!n(k)} onChange={() => patch(k, 1 - n(k))} />
          {title}
        </label>
      )
    return <NumberField key={k} label={title} {...s} value={n(k)} set={(v) => patch(k, v)} />
  }
  return (
    <>
      {!p.impl && ['dcv', 'acv', 'dci', 'aci'].includes(p.type) && (
        <label>
          {t('sourceMode')}
          <select
            data-supply-mode=""
            value={p.type}
            onChange={(e) => {
              const type = e.target.value
              const fromAC = p.type.startsWith('a'),
                toAC = type.startsWith('a')
              const sameUnits = p.type.endsWith(type.slice(-1))
              const params: Record<string, number> = {}
              if (sameUnits) {
                params.impedance = n('impedance')
                params[toAC ? 'amplitude' : 'dc'] = n(fromAC ? 'amplitude' : 'dc')
              }
              if (fromAC && toAC)
                for (const field of ['wave', 'freq', 'phase', 'duty', 'rise', 'fall', 'delay'])
                  params[field] = n(field)
              change({ type, params, samples: fromAC && toAC ? p.samples : undefined })
            }}
          >
            {(['dcv', 'acv', 'dci', 'aci'] as const).map((k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
      )}
      {def?.family && !p.impl && (
        <>
          <label>
            {t(
              def.family.kind === 'decoderFamily'
                ? 'addressWidth'
                : def.family.kind === 'nandFamily' || def.family.kind === 'muxFamily'
                  ? 'inputs'
                  : 'busWidth',
            )}
            <select
              data-count=""
              value={p.count ?? ''}
              onChange={(e) => change({ count: e.target.value ? +e.target.value : undefined })}
            >
              <option value="">
                {t('inherit')} · {def.family.size}
              </option>
              {familySizes[def.family.kind].map((n) => (
                <option key={n} disabled={!fitsFamily(def, n)} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <p>
            {t(def.family.kind)} · {pinsFor(p, l).length} {t('ports')}
          </p>
        </>
      )}
      {p.type === 'sevenSegment' && <p>{t('digitHint')}</p>}
      {(gates.includes(p.type) || compatible.length > 0 || !!p.impl) && (
        <>
          <label>
            {t('modelChoice')}
            <select
              data-model=""
              value={p.impl ?? (p.rules ? '#' : '')}
              onChange={(e) => {
                const v = e.target.value
                if (v === '#') return edit(true)
                edit(false)
                models([p], v || p.type)
              }}
            >
              <option value="">{t('native')}</option>
              {gates.includes(p.type) && <option value="#">{t('truth')}</option>}
              {compatible.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} v{d.version}
                </option>
              ))}
            </select>
          </label>
          {analog ? (
            <p>
              {t('terminalHelp')} ·{' '}
              {pinsFor(p, l)
                .map((q) => q.id)
                .join(', ')}
            </p>
          ) : !gates.includes(p.type) ? null : editing ? (
            <RulesEditor
              t={t}
              inputs={ins}
              outputs={['Y']}
              initial={p.rules}
              calc={(a) => combinational({ ...p, rules: undefined }, a, evaluate).join('')}
              cancel={() => edit(false)}
              save={(rules) => {
                edit(false)
                change({ rules, impl: undefined, overrides: undefined, housing: undefined })
              }}
            />
          ) : (
            <button className="secondary" onClick={() => edit(true)}>
              {t('editRules')}
            </button>
          )}
        </>
      )}
      {p.impl && Object.keys(p.params ?? {}).some(activeField) && <p>{t('modelInactive')}</p>}
      {def &&
        !def.useTable &&
        def.bindings?.map((b) => {
          const o = def.circuit.parts.find((a) => a.id === b.target)
          if (!o || !activeField(b.field)) return null
          const id = b.target + '_' + b.field
          if (b.visible) {
            const controller = def.bindings![b.visible.index]
            if (
              (p.overrides?.[controller.target + '_' + controller.field] ?? controller.value) !==
              b.visible.equals
            )
              return null
          }
          const status = (
            <div className="overrideStatus">
              {t(p.overrides?.[id] != null ? 'overridden' : 'inherited')} ·{' '}
              {eng(b.value, specs(o.type)[b.field].unit)}
              {p.overrides?.[id] != null && (
                <button
                  title={t('defaults')}
                  onClick={() => {
                    const overrides = { ...p.overrides }
                    delete overrides[id]
                    change({ overrides: Object.keys(overrides).length ? overrides : undefined })
                  }}
                >
                  ↺ {t('defaults')}
                </button>
              )}
            </div>
          )
          if (b.allowed)
            return (
              <div key={id}>
                <label title={b.description}>
                  {b.name}
                  <select
                    value={p.overrides?.[id] ?? b.value}
                    onChange={(e) => change({ overrides: { ...p.overrides, [id]: +e.target.value } })}
                  >
                    {b.allowed.map((v) => (
                      <option key={v} value={v}>
                        {eng(v, specs(o.type)[b.field].unit)}
                      </option>
                    ))}
                  </select>
                </label>
                {status}
              </div>
            )
          return (
            <div title={b.description} key={id}>
              <NumberField
                {...specs(o.type)[b.field]}
                {...b}
                label={b.name}
                value={p.overrides?.[id] ?? b.value}
                set={(v) => change({ overrides: { ...p.overrides, [id]: v } })}
              />
              {status}
            </div>
          )
        })}
      {Object.keys(fields).length > 0 && !p.impl && (
        <details className="modelFields" open={!gates.includes(p.type)}>
          <summary>{t('parameters')}</summary>
          {p.params && Object.keys(p.params).some(activeField) && (
            <div className="overrideStatus">
              {t('overridden')} ·{' '}
              {Object.keys(p.params)
                .filter(activeField)
                .map((k) => fieldName(t, k))
                .join(', ')}
              <button
                onClick={() =>
                  change({
                    params: Object.fromEntries(
                      Object.entries(p.params ?? {}).filter(([k]) => !activeField(k)),
                    ),
                    samples: undefined,
                  })
                }
              >
                ↺ {t('defaults')}
              </button>
            </div>
          )}
          {p.type === 'input' && widthOf(p) > 1 && (
            <div className="bits">
              {Array.from({ length: widthOf(p) }, (_, i) => widthOf(p) - i - 1).map((i) => (
                <button
                  key={i}
                  className={'bitKey ' + ((n('value') >> i) & 1 ? 'on' : '')}
                  title={'Y' + i}
                  onClick={() => patch('value', n('value') ^ (1 << i))}
                >
                  {(n('value') >> i) & 1}
                </button>
              ))}
            </div>
          )}
          {entries
            .filter(([k, s]) => activeField(k) && (k !== 'wave' || s.min !== s.max))
            .map(renderField)}
          {fields.wave && [1, 5].includes(n('wave')) && (
            <NumberField
              label={t('pulseWidth')}
              value={n('duty') / 100 / n('freq')}
              min={1e-15}
              unit="s"
              set={(v) => patch('duty', v * n('freq') * 100)}
            />
          )}
          {fields.wave && waveStats(p).range > 0 && (
            <NumberField
              label={t('peakRange')}
              unit={fields.amplitude.unit}
              value={waveStats(p).pp}
              min={0}
              set={(v) => patch('amplitude', v / waveStats(p).range)}
            />
          )}
          {fields.wave && waveStats(p).m2 > 0 && (
            <NumberField
              label="RMS"
              unit={fields.amplitude.unit}
              value={waveStats(p).rms}
              min={0}
              set={(v) => {
                const { mean, m2 } = waveStats(p),
                  d = n('offset'),
                  b = mean * d
                const roots = [1, -1]
                  .map((sign) => (-b + sign * Math.sqrt(b * b - m2 * (d * d - v * v))) / m2)
                  .filter((r) => r >= 0)
                roots.sort((x, y) => Math.abs(x - n('amplitude')) - Math.abs(y - n('amplitude')))
                if (!roots.length) warn(true)
                else patch('amplitude', roots[0])
              }}
            />
          )}
          {fields.wave && <Preview p={p} t={t} set={change} />}
          {error && <p className="warn">{t('badRange')}</p>}
        </details>
      )}
    </>
  )
}
export function BindingsEditor({
  bindings,
  set,
  c,
  t,
}: {
  bindings: Bindings
  set: (b: Bindings) => void
  c: Circuit
  t: Translate
}) {
  const available = (b: Bindings[number]) =>
    activeField(b.field) && c.parts.some((p) => p.id === b.target)
  const options = c.parts.flatMap((o) =>
    bindable(o)
      .filter(activeField)
      .filter((k) => !bindings.some((b) => b.target === o.id && b.field === k))
      .map((k) => ({ o, k })),
  )
  return (
    <details className="modelFields">
      <summary>
        {t('bindings')} · {bindings.filter(available).length}
      </summary>
      {bindings.map((b, i) => {
        if (!available(b)) return null
        const o = c.parts.find((p) => p.id === b.target)
        const patch = (p: Partial<typeof b>) =>
          set(bindings.map((v, j) => (j === i ? { ...v, ...p } : v)))
        return (
          <div key={i}>
            <div className="row">
              <strong>
                {o?.ref} · {fieldName(t, b.field)}
              </strong>
              <button
                onClick={() =>
                  set(
                    bindings
                      .filter((_, j) => i !== j)
                      .map((o) =>
                        !o.visible || o.visible.index < i
                          ? o
                          : {
                              ...o,
                              visible:
                                o.visible.index === i
                                  ? undefined
                                  : { ...o.visible, index: o.visible.index - 1 },
                            },
                      ),
                  )
                }
              >
                ×
              </button>
            </div>
            {(['name', 'description'] as const).map((k) => (
              <label key={k}>
                {t(k)}
                <input value={b[k]} maxLength={80} onChange={(e) => patch({ [k]: e.target.value })} />
              </label>
            ))}
            <label>
              {t('allowed')}
              <input
                key={b.target + b.field}
                maxLength={256}
                defaultValue={b.allowed?.join(' ')}
                onBlur={(e) => {
                  const s = e.target.value.trim()
                  patch({ allowed: s ? s.split(/\s+/).map(Number) : undefined })
                }}
              />
            </label>
            {i > 0 && (
              <label>
                {t('visibleWhen')}
                <select
                  value={b.visible?.index ?? -1}
                  onChange={(e) => {
                    const index = +e.target.value
                    patch({ visible: index < 0 ? undefined : { index, equals: bindings[index].value } })
                  }}
                >
                  <option value={-1}>{t('alwaysShow')}</option>
                  {bindings.slice(0, i).map(
                    (o, j) =>
                      available(o) && (
                        <option key={j} value={j}>
                          {o.name}
                        </option>
                      ),
                  )}
                </select>
              </label>
            )}
            {b.visible && (
              <NumberField
                label="="
                value={b.visible.equals}
                set={(equals) => patch({ visible: { index: b.visible!.index, equals } })}
              />
            )}
            {o &&
              (['min', 'value', 'max'] as const).map((k) => (
                <NumberField
                  key={k}
                  label={k === 'value' ? t('initial') : t(k === 'min' ? 'minBound' : 'maxBound')}
                  {...specs(o.type)[b.field]}
                  value={b[k]}
                  set={(v) => patch({ [k]: v })}
                />
              ))}
          </div>
        )
      })}
      <select
        value=""
        disabled={bindings.length >= 32 || !options.length}
        onChange={(e) => {
          const { o, k } = options[+e.target.value],
            s = specs(o.type)[k]
          set([
            ...bindings,
            {
              name: fieldName(t, k),
              description: '',
              target: o.id,
              field: k,
              value: params(o, k),
              min: s.min,
              max: s.max,
            },
          ])
        }}
      >
        <option value="" disabled>
          ＋ {t('parameters')}
        </option>
        {options.map(({ o, k }, i) => (
          <option key={i} value={i}>
            {o.ref} · {fieldName(t, k)}
          </option>
        ))}
      </select>
    </details>
  )
}
export function ExportDialog({
  pkg,
  full,
  t,
  close,
  save,
}: {
  pkg: Bundle
  full: Bundle
  t: Translate
  close: () => void
  save: (pkg: Bundle) => void
}) {
  const [include, check] = useState(false)
  const data = include ? full : pkg
  return (
    <Dialog t={t} title={t('export')} close={close}>
      <p>{t('exportActive')}</p>
      <label className="check exportAll">
        <input type="checkbox" checked={include} onChange={(e) => check(e.target.checked)} />
        {t('includeVariants')}
      </label>
      <strong>
        {t('dependencies')} · {data.defs.length}
      </strong>
      <p className="diffNotes">{data.defs.map((d) => d.name + ' v' + d.version).join(', ') || '—'}</p>
      <button
        className="primary"
        onClick={() => {
          close()
          save(data)
        }}
      >
        {t('export')}
      </button>
    </Dialog>
  )
}
