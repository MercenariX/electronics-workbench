import { useState, useMemo, useEffect, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { eng, parseSI, sourceV } from '../core/devices'
import {
  type Experiment,
  type ExperimentMode,
  type Range,
  type Measurement,
  type Criterion,
  type Axis,
  activeModes,
  reductions,
} from '../core/experimentSchema'
import {
  dimensionsFor,
  channelId,
  probeList,
  stepsOf,
  summaryUnit,
  units,
  eventAllowed,
  token,
  type Dimension,
} from '../core/experiments'
import { key, pinsFor, partDomain } from '../core/model'
import { parameterName } from '../core/parameters'
import { messages, type Key, type Translate } from '../locales/catalog'
import { useWorkspace } from './Workspace'
import { Button } from './base'

export type Option = { k: string; label: string }
export const errorText = (t: Translate, k: string) =>
  t(k === 'badRange' ? 'expBadRange' : Object.hasOwn(messages, k) ? (k as Key) : 'unsupported')
const modeKey = (k: (typeof activeModes)[number]) =>
  k === 'frequency' ? 'transfer' : k === 'dc' ? 'dcPoint' : k
export function useChoices(mode: ExperimentMode) {
  const { tab, l, t } = useWorkspace()
  return useMemo(() => {
    const c = tab.circuit
    const refs = new Map(c.parts.map((p) => [p.id, p.ref + (p.label ? ' · ' + p.label : '')]))
    const wireName = (w: (typeof c.wires)[number]) =>
      w.label || refs.get(w.a.id) + '.' + w.a.pin + ' → ' + refs.get(w.b.id) + '.' + w.b.pin
    const wires = c.wires.map((w) => ({ k: w.id, label: wireName(w) }))
    wires.forEach(({ k, label }) => refs.set(k, label))
    const signalName = (q: Measurement) =>
      [refs.get(q.id), q.pin, Object.hasOwn(messages, q.kind) ? t(q.kind as Key) : undefined]
        .filter(Boolean)
        .join(' · ')
    const dimensions = dimensionsFor(tab, l, mode)
    dimensions.sort((a, b) => rank(a) - rank(b))
    function rank(o: Dimension) {
      return ['level', 'value', 'dc', 'resistance', 'hz', 'offset'].includes(o.key) ? 0 : 1
    }
    const byKey = new Map(dimensions.map((d) => [token(d), d]))
    const label = (d: Dimension) => [d.ref, parameterName(t, d), d.unit].filter(Boolean).join(' · ')
    const fields = dimensions.map((d) => ({ k: token(d), label: label(d) }))
    const probes = probeList(tab, l, mode)
    const byProbe = new Map(probes.map((q) => [channelId(q), q]))
    const signals = probes.map((q) => ({ k: channelId(q), label: signalName(q) }))
    const sources =
      mode === 'frequency'
        ? c.parts
            .filter((p) => sourceV.includes(p.type) && !p.impl)
            .map((p) => ({ k: p.id, label: refs.get(p.id)! }))
        : []
    const pins =
      mode === 'frequency'
        ? c.parts
            .filter((p) => partDomain(p, l) === 'analog')
            .flatMap((p) =>
              pinsFor(p, l).map((q) => ({
                k: key({ id: p.id, pin: q.id }),
                label: refs.get(p.id) + ' · ' + q.name,
              })),
            )
        : []
    return {
      t,
      mode,
      dimensions,
      byKey,
      fields,
      probes,
      byProbe,
      signals,
      sources,
      pins,
      signalName,
      label,
    }
  }, [tab.circuit, l, mode, t])
}
export type Choices = ReturnType<typeof useChoices>
export type Change = (patch: Partial<Experiment>) => void
type Props = { o: Experiment; update: Change; options: Choices }
export function Pick({
  label,
  value,
  items,
  onSelect,
}: {
  label: string
  value: string
  items: Option[]
  onSelect: (k: string) => void
}) {
  const { t } = useWorkspace()
  const [filter, search] = useState('')
  const options = useMemo(() => {
    if (items.length <= 200) return items
    const needle = filter.trim().toLocaleLowerCase()
    const next = items
      .filter((q) => q.label.toLocaleLowerCase().includes(needle) || q.k === value)
      .slice(0, 200)
    if (!next.some((q) => q.k === value)) {
      const chosen = items.find((q) => q.k === value)
      if (chosen) next.unshift(chosen)
    }
    return next
  }, [items, value, filter])
  const missing = !options.some((q) => q.k === value)
  return (
    <label className="expField">
      <span>{label}</span>
      {items.length > 200 && (
        <input
          value={filter}
          placeholder={t('expFilter')}
          aria-label={t('expFilter')}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <select
        value={value}
        aria-label={label}
        aria-invalid={missing}
        onChange={(e) => onSelect(e.target.value)}
      >
        {missing && (
          <option value={value} disabled>
            {items.length ? t('lostProbe') : t('expNoTargets')}
          </option>
        )}
        {options.map((q) => (
          <option value={q.k} key={q.k}>
            {q.label}
          </option>
        ))}
      </select>
    </label>
  )
}
function Num({
  label,
  value,
  unit = '',
  change,
  integer = false,
}: {
  label: string
  value: number
  unit?: string
  change: (n: number) => void
  integer?: boolean
}) {
  const display = (v: number) => (Number.isFinite(v) ? String(v) : '')
  const [raw, set] = useState(display(value))
  useEffect(() => {
    if (!Object.is(parseSI(raw, unit), value)) set(display(value))
  }, [value, unit])
  return (
    <label className="expField expNumber">
      <span>
        {label}
        {unit ? ' (' + unit + ')' : ''}
      </span>
      <input
        aria-label={label}
        inputMode="decimal"
        value={raw}
        aria-invalid={!Number.isFinite(value) || (integer && !Number.isInteger(value))}
        onChange={(e) => {
          set(e.target.value)
          change(parseSI(e.target.value, unit))
        }}
      />
    </label>
  )
}
function remove<T>(a: T[], i: number) {
  return a.filter((_, n) => n !== i)
}
function replace<T>(a: T[], i: number, v: T) {
  return a.map((x, n) => (n === i ? v : x))
}
function Del({ click, disabled }: { click: () => void; disabled?: boolean }) {
  const { t } = useWorkspace()
  return (
    <Button disabled={disabled} title={t(disabled ? 'inUseSignal' : 'delete')} onClick={click}>
      <Trash2 />
    </Button>
  )
}
export function Page({
  rows,
  row,
  add,
  title,
}: {
  rows: number
  row: (i: number) => ReactNode
  add?: () => void
  title?: Key
}) {
  const { t } = useWorkspace()
  const [at, go] = useState(0)
  const end = Math.max(0, Math.ceil(rows / 10) - 1),
    page = Math.min(end, at)
  return (
    <>
      <div className="row pageOfRows">
        {title && (
          <button
            className="secondary"
            disabled={!add}
            onClick={() => {
              add?.()
              go(Math.floor(rows / 10))
            }}
          >
            ＋ {t(title)}
          </button>
        )}
        <span className="grow" />
        {rows > 10 && (
          <>
            <Button title={t('expPrevious')} disabled={!page} onClick={() => go(page - 1)}>
              <ChevronLeft />
            </Button>
            {page * 10 + 1} – {Math.min(rows, page * 10 + 10)} / {rows}
            <Button title={t('expNext')} disabled={page >= end} onClick={() => go(page + 1)}>
              <ChevronRight />
            </Button>
          </>
        )}
      </div>
      {Array.from({ length: Math.min(10, rows - page * 10) }, (_, j) => row(page * 10 + j))}
    </>
  )
}
export function Setup({
  o,
  update,
  options,
  modeChange,
  capture,
}: { modeChange: (mode: ExperimentMode) => void; capture: () => void } & Props) {
  const { t, sources, pins } = options
  const time = !['dc', 'frequency'].includes(o.mode)
  const isDigital = o.mode === 'digital'
  return (
    <>
      <div className="expLine">
        <Pick
          label={t('experimentMode')}
          value={o.mode}
          items={activeModes.map((k) => ({ k, label: t(modeKey(k)) }))}
          onSelect={(k) => modeChange(k as ExperimentMode)}
        />
        {time && (
          <Num
            label={t('experimentSteps')}
            value={o.steps}
            integer
            change={(steps) => update({ steps })}
          />
        )}
        {time && !isDigital && (
          <Num label={t('timestep')} value={o.dt} unit="s" change={(dt) => update({ dt })} />
        )}
        {time && (
          <label className="expField">
            <span>{t('experimentDuration')}</span>
            <b>{eng(o.steps * o.dt, 's', 6)}</b>
          </label>
        )}
      </div>
      {o.mode === 'frequency' && (
        <div className="expLine">
          <Pick
            label={t('excitation')}
            value={o.drive ?? ''}
            items={sources}
            onSelect={(drive) => update({ drive })}
          />
          <Pick
            label="V+"
            value={o.positive ?? ''}
            items={pins}
            onSelect={(positive) => update({ positive })}
          />
          <Pick
            label="V−"
            value={o.negative ?? ''}
            items={pins}
            onSelect={(negative) => update({ negative })}
          />
          <Num label={t('freq')} value={o.hz ?? 1000} unit="Hz" change={(hz) => update({ hz })} />
        </div>
      )}
      <p>{t('experimentHelp')}</p>
      {isDigital && (
        <>
          <p>{t('expStepHelp')}</p>
          <div className="expLine">
            <button className="secondary" onClick={capture}>
              {t('baselineAction')}
            </button>
            <p className="grow">{t('expFrozen')}</p>
          </div>
        </>
      )}
      <small>{t('experimentLimits')}</small>
    </>
  )
}
export function Events({ o, options, update }: Props) {
  const { t, dimensions, fields, byKey } = options
  const list = o.events
  const steps = stepsOf(o)
  const start = dimensions.find(
    (d) =>
      !o.axes.some((a) => token(a) === token(d)) &&
      (!list.some((e) => token(e) === token(d)) || (eventAllowed(d, 1, o.mode) && steps)),
  )
  function add(d: Dimension) {
    const used = new Set(list.filter((e) => token(e) === token(d)).map((e) => e.step))
    let step = 0
    while (used.has(step)) step++
    update({ events: [...list, { step: Math.min(steps, step), id: d.id, key: d.key, value: d.value }] })
  }
  return (
    <>
      <p>{t('eventHelp')}</p>
      {!fields.length && <p>{t('expNoTargets')}</p>}
      <Page
        rows={list.length}
        title="addEvent"
        add={start && list.length < 4096 ? () => add(start) : undefined}
        row={(i) => {
          const e = list[i],
            info = byKey.get(token(e))
          const set = (patch: Partial<typeof e>) =>
            update({ events: replace(list, i, { ...e, ...patch }) })
          return (
            <div key={i} className="expLine">
              {steps > 0 && (
                <Num label={t('atStep')} value={e.step} integer change={(step) => set({ step })} />
              )}
              <Pick
                label={t('varyProperty')}
                value={token(e)}
                items={
                  e.step ? fields.filter((f) => eventAllowed(byKey.get(f.k)!, e.step, o.mode)) : fields
                }
                onSelect={(k) => {
                  const { value, key, id } = byKey.get(k)!
                  set({ value, key, id })
                }}
              />
              <Num
                label={t('value')}
                value={e.value}
                unit={info?.unit}
                change={(value) => set({ value })}
              />
              <Del click={() => update({ events: remove(list, i) })} />
            </div>
          )
        }}
      />
    </>
  )
}
export function Signals({ o, options, update }: Props) {
  const { t, probes, signals, byProbe } = options
  const list = o.signals
  const next = probes.find((q) => !list.some((x) => channelId(x) === channelId(q))) ?? probes[0]
  const timed = stepsOf(o) > 0
  return (
    <>
      {!signals.length && <p>{t('expNoTargets')}</p>}
      <Page
        rows={list.length}
        title="addSignal"
        add={next && list.length < 12 ? () => update({ signals: [...list, next] }) : undefined}
        row={(i) => {
          const q = list[i],
            used = o.checks.some((c) => c.signal === i)
          const set = (v: Measurement) => update({ signals: replace(list, i, v) })
          const crossing = q.reduce === 'riseTime' || q.reduce === 'fallTime'
          return (
            <div key={i} className="expLine">
              <span>#{i + 1}</span>
              <Pick
                label={t('channelName')}
                items={signals}
                value={channelId(q)}
                onSelect={(k) => set(byProbe.get(k)!)}
              />
              {(timed || crossing) && q.kind !== 'logic' && (
                <Pick
                  label={t('checkSummary')}
                  value={q.reduce}
                  items={reductions.map((k) => ({ k, label: t(k) }))}
                  onSelect={(k) =>
                    set({
                      ...q,
                      reduce: k as Measurement['reduce'],
                      threshold: k === 'riseTime' || k === 'fallTime' ? (q.threshold ?? 0) : undefined,
                    })
                  }
                />
              )}
              {crossing && (
                <Num
                  label={t('threshold')}
                  unit={units[q.kind]}
                  value={q.threshold ?? 0}
                  change={(threshold) => set({ ...q, threshold })}
                />
              )}
              <Del
                disabled={used}
                click={() =>
                  update({
                    signals: remove(list, i),
                    checks: o.checks.map((c) => (c.signal > i ? { ...c, signal: c.signal - 1 } : c)),
                  })
                }
              />
            </div>
          )
        }}
      />
    </>
  )
}
export function Checks({ o, options, update }: Props) {
  const { t, signalName } = options,
    list = o.checks
  const channels = o.signals.map((q, i) => ({
    k: String(i),
    label: '#' + (i + 1) + ' ' + signalName(q),
  }))
  const steps = stepsOf(o)
  function init(signal: number): Criterion {
    return { signal, op: '=', target: o.signals[signal].kind === 'logic' ? '0' : 0 }
  }
  const whens = ['checkSummary', 'atStep', 'checkWindow'] as const
  return (
    <>
      <p>{t('checksHelp')}</p>
      {!o.signals.length && <p>{t('needChannel')}</p>}
      <Page
        rows={list.length}
        title="addCheck"
        add={
          o.signals.length && list.length < 4096
            ? () => update({ checks: [...list, init(0)] })
            : undefined
        }
        row={(i) => {
          const c = list[i],
            q = o.signals[c.signal],
            digital = q?.kind === 'logic'
          const set = (patch: Partial<Criterion>) =>
            update({ checks: replace(list, i, { ...c, ...patch }) })
          const when = c.at == null ? 'checkSummary' : c.until == null ? 'atStep' : 'checkWindow'
          const unit = q && (c.at == null ? summaryUnit(q) : units[q.kind])
          return (
            <div key={i} className="expLine checkLine">
              <Pick
                label={t('channelName')}
                value={String(c.signal)}
                items={channels}
                onSelect={(k) => set({ ...init(+k), tolerance: undefined })}
              />
              {(steps > 0 || c.at != null) && (
                <Pick
                  label={t('checkWhen')}
                  value={when}
                  items={whens.map((k) => ({ k, label: t(k) }))}
                  onSelect={(k) =>
                    set({
                      at: k === 'checkSummary' ? undefined : (c.at ?? 0),
                      until: k === 'checkWindow' ? steps : undefined,
                    })
                  }
                />
              )}
              {c.at != null && (
                <Num label={t('atStep')} value={c.at} integer change={(at) => set({ at })} />
              )}
              {c.until != null && (
                <Num label={t('untilStep')} value={c.until} integer change={(until) => set({ until })} />
              )}
              {digital ? (
                <Pick
                  label={t('expectedValue')}
                  value={String(c.target)}
                  items={['0', '1', 'X', 'Z'].map((k) => ({ k, label: k }))}
                  onSelect={(k) =>
                    set({ target: k as Criterion['target'], op: '=', tolerance: undefined })
                  }
                />
              ) : (
                <>
                  <label className="expField op">
                    <span>{t('checkOperator')}</span>
                    <select
                      aria-label={t('checkOperator')}
                      value={c.op}
                      onChange={(e) => set({ op: e.target.value as Criterion['op'] })}
                    >
                      {['=', '≤', '≥'].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <Num
                    label={t('expectedValue')}
                    unit={unit}
                    value={+c.target}
                    change={(target) => set({ target })}
                  />
                  <Num
                    label={t('tolerance')}
                    unit={unit}
                    value={c.tolerance ?? 0}
                    change={(tolerance) => set({ tolerance })}
                  />
                </>
              )}
              <Del click={() => update({ checks: remove(list, i) })} />
            </div>
          )
        }}
      />
    </>
  )
}
function ListInput({
  values,
  unit,
  change,
}: {
  values: number[]
  unit: string
  change: (values: number[]) => void
}) {
  const { t } = useWorkspace()
  const [text, set] = useState(values.join(' '))
  return (
    <label className="expField">
      <span>
        {t('sequenceValues')}
        {unit ? ' (' + unit + ')' : ''}
      </span>
      <input
        aria-label={t('sequenceValues')}
        value={text}
        aria-invalid={!values.length || values.some((n) => !Number.isFinite(n))}
        onChange={(e) => {
          set(e.target.value)
          change(
            e.target.value
              .trim()
              .split(/\s+/)
              .map((s) => parseSI(s, unit)),
          )
        }}
      />
    </label>
  )
}
function series(d: Dimension, kind: Range['kind']): Range {
  const v = d.value
  const stop =
    d.choices?.find((x) => x !== v) ??
    (v === 0
      ? Math.min(1, d.max)
      : v > 0 && v * 2 <= d.max
        ? v * 2
        : Math.max(d.min, d.integer ? Math.floor(v / 2) : v / 2))
  if (kind === 'list') return { kind, values: [v, stop] }
  return { kind, start: v, stop, count: d.integer ? 2 : 11 }
}
export function Axes({ o, options, update }: Props) {
  const { t, dimensions, fields, byKey } = options,
    list = o.axes
  const next = dimensions.find((d) => ![...o.events, ...list].some((a) => token(d) === token(a)))
  const kinds = ['linearSeries', 'logSeries', 'listSeries'] as const
  function init(d: Dimension): Axis {
    return { id: d.id, key: d.key, range: series(d, d.integer ? 'list' : 'linear') }
  }
  return (
    <>
      <p>{t('axisHelp')}</p>
      {!next && !list.length && <p>{t('expNoTargets')}</p>}
      <Page
        rows={list.length}
        title="addAxis"
        add={next && list.length < 2 ? () => update({ axes: [...list, init(next)] }) : undefined}
        row={(i) => {
          const a = list[i],
            r = a.range,
            d = byKey.get(token(a)),
            unit = d?.unit
          const set = (v: Axis) => update({ axes: replace(list, i, v) })
          const range = (value: Range) => set({ ...a, range: value })
          return (
            <div key={i} className="expLine">
              <span>{i ? 'Y' : 'X'}</span>
              <Pick
                label={t('varyProperty')}
                items={fields}
                value={token(a)}
                onSelect={(k) => set(init(byKey.get(k)!))}
              />
              {d && (
                <Pick
                  label={t('sweepScale')}
                  items={kinds.map((key) => ({ k: key.replace('Series', ''), label: t(key) }))}
                  value={r.kind}
                  onSelect={(k) => range(series(d, k as Range['kind']))}
                />
              )}
              {r.kind === 'list' ? (
                <ListInput
                  key={token(a)}
                  unit={unit ?? ''}
                  values={r.values}
                  change={(values) => range({ ...r, values })}
                />
              ) : (
                <>
                  <Num
                    label={t('sweepStart')}
                    value={r.start}
                    unit={unit}
                    change={(start) => range({ ...r, start })}
                  />
                  <Num
                    label={t('sweepStop')}
                    value={r.stop}
                    unit={unit}
                    change={(stop) => range({ ...r, stop })}
                  />
                  <Num
                    label={t('plotSamples')}
                    value={r.count}
                    integer
                    change={(count) => range({ ...r, count })}
                  />
                </>
              )}
              <Del click={() => update({ axes: remove(list, i) })} />
            </div>
          )
        }}
      />
    </>
  )
}
