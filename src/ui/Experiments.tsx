import { activeAnalysis } from '../core/editorProject'
import { useState, useMemo, useRef, useEffect } from 'react'
import { Copy, FilePlus, Trash2, Play } from 'lucide-react'
import { type Experiment, type ExperimentMode } from '../core/experimentSchema'
import { initialExperiment, planExperiments, stepsOf } from '../core/experiments'
import { uid, library } from '../core/model'
import { closure, serialize } from '../core/packages'
import { type ExperimentResult, type Progress } from '../simulation/experiments'
import { type Key } from '../locales/catalog'
import { Axes, Checks, Events, Setup, Signals, errorText, useChoices } from './ExperimentFields'
import { ExperimentResults } from './ExperimentResults'
import { useWorkspace } from './Workspace'
import { Dialog, Button } from './base'

import { workbenchWorker } from './recovery'
const tabs = [
  'experimentSetup',
  'experimentEvents',
  'experimentSignals',
  'experimentChecks',
  'experimentAxes',
  'experimentResults',
] as const
type Pane = (typeof tabs)[number]
type Confirm = { message: Key; run: () => void }
type Reply = { baseline?: Experiment; report?: ExperimentResult; progress?: Progress; error?: string }
export function Experiments({ close }: { close: () => void }) {
  const { doc, tab, l, t, commit } = useWorkspace()
  const saved = (tab.experiments ?? []).filter((e) => activeAnalysis(e.mode))
  const retired = (tab.experiments ?? []).filter((e) => !activeAnalysis(e.mode))
  function create(mode?: ExperimentMode) {
    const v = initialExperiment(tab, l, mode, t('experimentName') + ' ' + (saved.length + 1))
    return v
  }
  const [o, set] = useState<Experiment>(() => saved[0] ?? create())
  const [dirty, mark] = useState(false),
    [confirm, ask] = useState<Confirm>()
  const [pane, view] = useState<Pane>('experimentSetup')
  const [report, record] = useState<ExperimentResult>()
  const [progress, count] = useState<Progress>()
  const [issue, error] = useState<string>()
  const worker = useRef<Worker | null>(null)
  const options = useChoices(o.mode)
  const chosen = saved.find((v) => v.id === o.id)
  const atLimit = !chosen && saved.length + retired.length >= 48
  const estimate = useMemo(() => {
    try {
      if (!o.signals.length) return { issue: 'needChannel' }
      const plan = planExperiments(o, tab, l, options)
      return { plan }
    } catch (e) {
      return { issue: (e as Error).message }
    }
  }, [o, tab, l, options])
  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
    },
    [],
  )
  function stop() {
    worker.current?.terminate()
    worker.current = null
    count(undefined)
  }
  function load(v: Experiment, changed = false) {
    stop()
    mark(changed)
    set(v)
    error(undefined)
    record(undefined)
    view('experimentSetup')
  }
  function update(patch: Partial<Experiment>) {
    mark(true)
    set({ ...o, ...patch })
    error(undefined)
    record(undefined)
  }
  function protect(run: () => void) {
    if (dirty || progress) ask({ message: 'discardExperiment', run })
    else run()
  }
  function changeMode(mode: ExperimentMode) {
    const go = () => load({ ...create(mode), name: o.name, id: o.id }, true)
    if (o.events.length || o.checks.length || o.axes.length || o.signals.length > 1 || chosen)
      ask({ message: 'expChangeMode', run: go })
    else go()
  }
  function store(experiments: Experiment[]) {
    experiments = [...experiments, ...retired]
    const next = {
      ...doc,
      sheets: doc.sheets.map((s) =>
        s === tab ? { ...s, experiments: experiments.length ? experiments : undefined } : s,
      ),
    }
    try {
      serialize(next)
      commit(next)
      return true
    } catch {
      error('saveError')
      return false
    }
  }
  function save() {
    const config = estimate.plan?.o
    if (!config || atLimit) return
    if (store(chosen ? saved.map((e) => (e === chosen ? config : e)) : [...saved, config])) {
      mark(false)
      set(config)
      error(undefined)
    }
  }
  function remove() {
    const next = saved.filter((e) => e.id !== o.id)
    if (store(next)) load(next[0] ?? create())
  }
  function start(baseline = false) {
    if (worker.current || (!baseline && !estimate.plan)) return
    error(undefined)
    record(undefined)
    count({
      done: 0,
      total: baseline ? 1 : estimate.plan!.count,
      run: 1,
      runs: baseline ? 1 : estimate.plan!.runs,
    })
    try {
      const client = workbenchWorker()
      worker.current = client
      client.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (client !== worker.current) return
        if (data.progress) {
          count(data.progress)
          return
        }
        stop()
        if (data.error) error(data.error)
        if (data.baseline) {
          load({ ...data.baseline, name: (o.name + ' · ' + t('baselineAction')).slice(0, 128) }, true)
          view('experimentChecks')
        }
        if (data.report) {
          record(data.report)
          view('experimentResults')
        }
      }
      client.onerror = () => {
        if (client === worker.current) {
          stop()
          error('unsupported')
        }
      }
      const lib = library(
        closure(tab.circuit, l).map((d) => ({ ...d, experiments: undefined, image: undefined })),
      )
      client.postMessage({ sheet: { ...tab, experiments: undefined }, lib, config: o, baseline })
    } catch {
      stop()
      error('unsupported')
    }
  }
  const amounts = [0, o.events.length, o.signals.length, o.checks.length, o.axes.length, 0]
  const common = { o, options, update }
  const warning = issue ?? estimate.issue
  const runs = o.axes.reduce(
    (n, a) => n * (a.range.kind === 'list' ? a.range.values.length : a.range.count),
    1,
  )
  const tabsLabel = t('experiments') + ' · ' + t('activeSheet') + ' · ' + tab.name
  return (
    <Dialog title={tabsLabel} t={t} close={() => protect(close)}>
      <div className="experiments">
        {confirm && (
          <div className="row expConfirm">
            <strong>{t(confirm.message)}</strong>
            <span className="grow" />
            <button className="secondary" onClick={() => ask(undefined)}>
              {t('cancel')}
            </button>
            <button
              className="primary"
              onClick={() => {
                ask(undefined)
                confirm.run()
              }}
            >
              {t('done')}
            </button>
          </div>
        )}
        <fieldset disabled={!!confirm || !!progress}>
          <div className="row experimentHead">
            {saved.length > 0 && (
              <select
                aria-label={t('expSource')}
                value={chosen?.id ?? ''}
                onChange={(e) => {
                  const target = saved.find((v) => v.id === e.target.value)!
                  protect(() => load(target))
                }}
              >
                {!chosen && (
                  <option value="" disabled>
                    {t('newExperiment')}
                  </option>
                )}
                {saved.map((v, i) => (
                  <option value={v.id} key={v.id}>
                    {i + 1}. {v.name}
                  </option>
                ))}
              </select>
            )}
            <Button title={t('newExperiment')} onClick={() => protect(() => load(create()))}>
              <FilePlus />
            </Button>
            <Button
              title={t('duplicate')}
              onClick={() => load({ ...o, id: uid(), name: (o.name + ' (2)').slice(0, 128) }, true)}
            >
              <Copy />
            </Button>
            <Button
              title={t('delete')}
              disabled={!chosen}
              onClick={() => ask({ message: 'removeExperiment', run: remove })}
            >
              <Trash2 />
            </Button>
            <input
              className="grow"
              aria-label={t('name')}
              maxLength={128}
              value={o.name}
              onChange={(e) => {
                mark(true)
                set({ ...o, name: e.target.value })
              }}
            />
            <button
              className="secondary"
              disabled={atLimit || !!estimate.issue || (!dirty && !!chosen)}
              onClick={save}
            >
              {!dirty && chosen ? t('saved') : t('saveExperiment')}
            </button>
          </div>
          <div className="responseTabs expTabs">
            {tabs.map((k, i) => (
              <button
                className={k === pane ? 'current' : ''}
                key={k}
                disabled={k === 'experimentResults' && !report}
                onClick={() => view(k)}
              >
                {t(k)}
                {amounts[i] > 0 && <span> · {amounts[i]}</span>}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="expRun">
          <span>
            {t('experimentCount')} · <b>{Number.isFinite(runs) ? runs : '—'}</b>　{t('plotSamples')} ·{' '}
            <b>
              {estimate.plan?.count ??
                (Number.isFinite(runs * (stepsOf(o) + 1)) ? runs * (stepsOf(o) + 1) : '—')}
            </b>
            {estimate.plan && estimate.plan.checks > 0
              ? '　' + t('experimentChecks') + ' · ' + estimate.plan.checks * runs
              : ''}
          </span>
          <span className="grow" />
          {progress ? (
            <>
              <progress value={progress.done} max={progress.total} />
              <b>
                {progress.run}/{progress.runs}
              </b>
              <button
                className="secondary"
                onClick={() => {
                  stop()
                  error('cancelledRun')
                }}
              >
                {t('cancel')}
              </button>
            </>
          ) : (
            <button className="primary" disabled={!!estimate.issue || !!confirm} onClick={() => start()}>
              <Play size={15} />
              {t('runExperiment')}
            </button>
          )}
        </div>
        {warning && (
          <p className="warn" role="alert">
            {errorText(t, warning)}
          </p>
        )}
        {atLimit && <p className="warn">{t('expLimit')}</p>}
        {o.baseline && <p className="baselineNote">{t('baselineHelp')}</p>}
        <fieldset className="experimentBody" disabled={!!confirm || !!progress} key={o.id}>
          {pane === 'experimentSetup' && (
            <Setup {...common} modeChange={changeMode} capture={() => protect(() => start(true))} />
          )}
          {pane === 'experimentEvents' && <Events {...common} />}
          {pane === 'experimentSignals' && <Signals {...common} />}
          {pane === 'experimentChecks' && <Checks {...common} />}
          {pane === 'experimentAxes' && <Axes {...common} />}
          {pane === 'experimentResults' && report && (
            <ExperimentResults o={o} report={report} options={options} />
          )}
        </fieldset>
      </div>
    </Dialog>
  )
}
