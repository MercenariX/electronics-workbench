import { useMemo, useState } from 'react'
import { axisValues, summaryUnit, token, units } from '../core/experiments'
import type { Experiment } from '../core/experimentSchema'
import { statusOf, type ExperimentResult } from '../simulation/experiments'
import { eng } from '../core/devices'
import { type PlotData } from '../core/plot'
import { Plot, csv, valueText } from './Plot'
import { errorText, Pick, type Choices } from './ExperimentFields'

export function ExperimentResults({
  o,
  report,
  options,
}: {
  o: Experiment
  report: ExperimentResult
  options: Choices
}) {
  const { t, byKey, label, signalName } = options
  const { runs } = report
  const [selected, select] = useState(
    Math.max(
      0,
      runs.findIndex((r) => r.error || r.failed),
    ),
  )
  const [sweep, plot] = useState(!!o.axes.length)
  const r = runs[selected]
  const axes = o.axes.map((a) => byKey.get(token(a))!)
  const results = o.signals.map((q) => signalName(q) + ' · ' + t(q.reduce))
  const settings = r.settings.map((v, i) => label(axes[i]) + ' = ' + eng(v.value, axes[i].unit, 6))
  const first = o.axes[0] && axisValues(o.axes[0].range)
  const second = o.axes[1] && axisValues(o.axes[1].range)
  const row = first ? Math.floor(selected / first.length) : 0
  const data: PlotData = useMemo(() => {
    if (sweep && first) {
      const series = runs.slice(row * first.length, (row + 1) * first.length)
      return {
        axis: first,
        unit: axes[0].unit,
        name: label(axes[0]),
        log: o.axes[0].range.kind === 'log',
        channels: o.signals.map((q, j) => ({
          name: results[j],
          unit: summaryUnit(q),
          digital: q.kind === 'logic',
          data: series.map((k) => k.summary[j]),
        })),
      }
    }
    return {
      axis: r.samples[0].map((_, j) => j * o.dt),
      unit: 's',
      name: t('timeAxis'),
      channels: o.signals.map((q, j) => ({
        name: signalName(q),
        unit: units[q.kind],
        digital: q.kind === 'logic',
        data: r.samples[j],
      })),
    }
  }, [o, report, sweep, row, selected, options])
  const exportAll = () =>
    csv(
      'experiments',
      [
        t('simNumber'),
        ...axes.map(label),
        ...results.map((n, i) => n + ' [' + summaryUnit(o.signals[i]) + ']'),
        t('experimentResults'),
        t('experimentChecks'),
        t('testFail'),
        t('runError'),
      ],
      runs.map((k, i) => [
        i + 1,
        ...k.settings.map((a) => a.value),
        ...o.signals.map((_, j) => k.summary[j]),
        t(statusOf(k)),
        k.checked,
        k.failed,
        k.error ? errorText(t, k.error) : '',
      ]),
    )
  return (
    <div className="expReport">
      <div className="row expVerdict" role="status">
        <b className={statusOf(report)}>{t(statusOf(report))}</b>
        <span>
          {t('experimentCount')} · {runs.length}
        </span>
        <span>
          {t('experimentChecks')} · {report.checked}
        </span>
        <span>
          {t('testFail')} · {report.failed}
        </span>
        <span>
          {t('runError')} · {report.errors}
        </span>
        <span className="grow" />
        <button className="secondary" onClick={exportAll}>
          {t('expResultsCsv')} ↓
        </button>
      </div>
      {runs.length > 1 && (
        <div className="expLine">
          <Pick
            label={t('simNumber')}
            value={String(selected)}
            items={runs.map((k, i) => ({
              k: String(i),
              label:
                '#' +
                (i + 1) +
                ' · ' +
                k.settings.map((a, n) => eng(a.value, axes[n].unit, 6)).join(' / ') +
                ' · ' +
                t(statusOf(k)),
            }))}
            onSelect={(k) => select(+k)}
          />
          {second && (
            <Pick
              label={label(axes[1])}
              value={String(row)}
              items={second.map((v, i) => ({ k: String(i), label: eng(v, axes[1].unit, 6) }))}
              onSelect={(k) => select(+k * first.length + (selected % first.length))}
            />
          )}
          <div className="responseTabs">
            <button className={sweep ? 'current' : ''} onClick={() => plot(true)}>
              {t('experimentAxes')}
            </button>
            <button className={!sweep ? 'current' : ''} onClick={() => plot(false)}>
              {t('expTraces')}
            </button>
          </div>
        </div>
      )}
      {settings.length > 0 && <small>{settings.join(' · ')}</small>}
      {r.error && (
        <p className="warn">
          {errorText(t, r.error)}
          {r.errorAt != null ? ' · ' + t('step') + ' ' + r.errorAt : ''}
        </p>
      )}
      {r.warnings.map((k) => (
        <p className="warn" key={k}>
          {errorText(t, k)}
        </p>
      ))}
      {r.failures.length > 0 && (
        <div className="expFailures">
          {r.failed > r.failures.length && <small>{t('firstFailures')}</small>}
          {r.failures.map(({ criterion, actual, at }, n) => {
            const check = o.checks[criterion],
              signal = o.signals[check.signal]
            const unit = at == null ? summaryUnit(signal) : units[signal.kind]
            return (
              <div className="failureItem" key={n}>
                <b>
                  {at == null ? t('checkSummary') : t('step') + ' ' + at + ' · ' + eng(at * o.dt, 's')}
                </b>
                <span>
                  {signalName(signal)}
                  {at == null ? ' · ' + t(signal.reduce) : ''}
                </span>
                <span>
                  {t('expectedValue')} {check.op} {valueText(check.target, unit)}
                  {check.tolerance ? ' ± ' + eng(check.tolerance, unit) : ''}
                </span>
                <b>
                  {t('measuredValue')} · {valueText(actual, unit)}
                </b>
              </div>
            )
          })}
        </div>
      )}
      {r.summary.length > 0 && (
        <div className="readingList">
          {r.summary.map((value, j) => (
            <div key={j}>
              <span>{results[j]}</span>
              <b>{valueText(value, summaryUnit(o.signals[j]))}</b>
            </div>
          ))}
        </div>
      )}
      {(data.axis.length > 1 || sweep) && (
        <Plot key={sweep ? 's' + row : 't' + selected} data={data} t={t} />
      )}
    </div>
  )
}
