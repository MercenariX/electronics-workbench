import { useMemo, useState } from 'react'
import { Expand, ZoomIn, ZoomOut, Scan } from 'lucide-react'
import { eng } from '../core/devices'
import {
  colors,
  coordinates,
  domain,
  envelope,
  lines,
  lowerBound,
  nearest,
  ordinate,
  csvText,
  type PlotData,
  type Reading,
} from '../core/plot'
import type { Translate } from '../locales/catalog'
import { Button, Dialog } from './base'

export function csv(name: string, headers: string[], rows: (Reading | string | null)[][]) {
  const blob = new Blob([csvText(headers, rows)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.download = name + '.csv'
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function valueText(v: Reading, unit: string) {
  return typeof v === 'string' ? v : eng(v ?? NaN, unit, 6)
}
type Props = { t: Translate; data: PlotData }
export function Inspect({ t, make }: { t: Translate; make: () => PlotData }) {
  // Freeze a coherent frame so live simulator updates do not move the cursors.
  const [capture, set] = useState<PlotData>()
  return (
    <>
      <Button title={t('viewPlot')} onClick={() => set(make())}>
        <Expand />
      </Button>
      {capture && (
        <Dialog title={t('viewPlot')} t={t} close={() => set(undefined)}>
          <Plot data={capture} t={t} />
        </Dialog>
      )}
    </>
  )
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export function Plot({ t, data }: Props) {
  const { axis, name, unit, channels, log } = data
  const [a, move] = useState(axis.length - 1),
    [b, reference] = useState(0),
    [held, hold] = useState(false)
  const [zoom, setZoom] = useState(1),
    [pan, scroll] = useState(0.5)
  const [hidden, hide] = useState<number[]>([])
  const ordered = useMemo(() => axis.every((v, i) => !i || axis[i - 1] < v), [axis])
  const xvals = useMemo(() => coordinates(axis, log), [axis, log])
  const first = xvals[0],
    last = xvals.at(-1) ?? 0,
    span = (last - first) / zoom
  const start = first + (last - first - span) * pan,
    end = start + span
  const x = (i: number) => (span ? (1000 * (xvals[i] - start)) / span : 500)
  const A = clamp(a, 0, axis.length - 1),
    B = clamp(b, 0, axis.length - 1)
  const render = useMemo(
    () =>
      channels.map(({ data, digital }, i) => {
        if (hidden.includes(i)) return
        const { min, max } = domain(data, digital)
        if (max < min) return
        const y = (v: number) => (min === max ? 45 : 80 - (70 * (v - min)) / (max - min))
        const keep = envelope(xvals, data, start, end, 1000)
        const groups = lines(data, keep, x, y, digital)
        return { min, max, y, groups }
      }),
    [channels, xvals, start, end, hidden],
  )
  const label = (i: number) => valueText(axis[i], unit)
  function changeZoom(next: number) {
    const n = clamp(next, 1, Math.max(1, axis.length / 2))
    const center = xvals[A] >= start && xvals[A] <= end ? xvals[A] : (start + end) / 2
    const range = (last - first) / n
    scroll(n === 1 ? 0.5 : clamp((center - range / 2 - first) / (last - first - range), 0, 1))
    setZoom(n)
  }
  function choose(i: number, fn: (n: number) => void) {
    fn(i)
    if (zoom > 1 && (xvals[i] < start || xvals[i] > end))
      scroll(clamp((xvals[i] - first - span / 2) / (last - first - span), 0, 1))
  }
  if (!axis.length) return <p>{t('noSamples')}</p>
  const axisTick = (i: number) => {
    const v = start + (span * i) / 4
    return ordered ? eng(log ? 10 ** v : v, unit, 4) : '#' + (Math.round(v) + 1)
  }
  const snap = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return nearest(xvals, start + span * clamp((e.clientX - rect.left) / rect.width, 0, 1))
  }
  const left = lowerBound(xvals, start),
    right = Math.min(axis.length - 1, lowerBound(xvals, end))
  return (
    <div className="measurePlot">
      <div className="row plotTools">
        <strong>{name}</strong>
        <span>
          {t('plotSamples')} · {axis.length}
        </span>
        {log && ordered && <span>{t('logAxis')}</span>}
        {!ordered && <span>{t('xByIndex')}</span>}
        <span className="grow" />
        <Button title={t('zoomOut')} disabled={zoom <= 1} onClick={() => changeZoom(zoom / 2)}>
          <ZoomOut />
        </Button>
        <span title={t('plotZoom')}>{+zoom.toPrecision(3)}×</span>
        <Button
          title={t('zoomIn')}
          disabled={zoom >= axis.length / 2}
          onClick={() => changeZoom(zoom * 2)}
        >
          <ZoomIn />
        </Button>
        <Button title={t('fit')} onClick={() => changeZoom(1)}>
          <Scan />
        </Button>
        {zoom > 1 && (
          <input
            type="range"
            aria-label={t('pan')}
            min={0}
            max={1}
            step={0.001}
            value={pan}
            onChange={(e) => scroll(+e.target.value)}
          />
        )}
        <button
          className="secondary"
          title={t('traceCSV')}
          onClick={() =>
            csv(
              'traces',
              [
                name + ' [' + unit + ']',
                ...channels.map((q) => q.name + (q.unit ? ' [' + q.unit + ']' : '')),
              ],
              axis.map((v, i) => [v, ...channels.map((q) => q.data[i])]),
            )
          }
        >
          CSV ↓
        </button>
      </div>
      <div className="plotLegend">
        {channels.map((q, i) => (
          <label key={i} style={{ color: colors[i % colors.length] }} title={q.name}>
            <input
              type="checkbox"
              checked={!hidden.includes(i)}
              onChange={(e) => hide(e.target.checked ? hidden.filter((k) => k !== i) : [...hidden, i])}
            />
            {q.name}
          </label>
        ))}
      </div>
      <div className="chartRows">
        {channels.map((q, i) => {
          if (hidden.includes(i)) return null
          const g = render[i],
            color = colors[i % colors.length]
          if (!g)
            return (
              <p key={i} className="warn">
                {q.name} · {t('noSamples')}
              </p>
            )
          const v = q.data[A],
            w = q.data[B]
          return (
            <div className={'measureRow' + (q.digital ? ' digitalPlot' : '')} key={i}>
              <div className="plotLabel">
                <strong title={q.name} style={{ color }}>
                  {q.name}
                </strong>
                <span>A · {valueText(v, q.unit)}</span>
                <span>B · {valueText(w, q.unit)}</span>
                {typeof v === 'number' && typeof w === 'number' && (
                  <span>Δ · {valueText(v - w, q.unit)}</span>
                )}
              </div>
              <svg
                viewBox="0 0 1000 90"
                aria-label={q.name}
                preserveAspectRatio="none"
                onPointerMove={(e) => {
                  if (!held && e.pointerType !== 'touch') move(snap(e))
                }}
                onPointerDown={(e) => {
                  if (e.shiftKey) reference(snap(e))
                  else {
                    move(snap(e))
                    hold(!held)
                  }
                }}
              >
                {g.min < 0 && g.max > 0 && (
                  <path d={'M0 ' + g.y(0) + 'h1000'} stroke="var(--low)" strokeDasharray="4 4" />
                )}
                {g.groups.map((p, k) => (
                  <polyline
                    key={k}
                    points={p}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {[B, A].map(
                  (n, j) =>
                    n >= left - 1 &&
                    n <= right && (
                      <g key={j}>
                        <path
                          d={'M' + x(n) + ' 0v90'}
                          stroke={j ? color : 'var(--muted)'}
                          strokeDasharray={j ? undefined : '4 4'}
                          vectorEffect="non-scaling-stroke"
                        />
                        {Number.isFinite(ordinate(q.data[n])) && (
                          <circle
                            cx={x(n)}
                            cy={g.y(ordinate(q.data[n]))}
                            r={4}
                            fill={j ? color : 'var(--muted)'}
                          />
                        )}
                      </g>
                    ),
                )}
              </svg>
              <div className="plotScale">
                {q.digital ? (
                  <>
                    <span>1</span>
                    <span>X</span>
                    <span>Z</span>
                    <span>0</span>
                  </>
                ) : (
                  <>
                    <span>{eng(g.max, q.unit, 4)}</span>
                    <span>{eng(g.min, q.unit, 4)}</span>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="plotTicks" aria-label={t('plotView')}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i}>{axisTick(i)}</span>
        ))}
      </div>
      <div className="plotCursors">
        <label>
          A · {label(A)}
          <input
            aria-label={t('cursor') + ' A'}
            type="range"
            min={0}
            max={axis.length - 1}
            value={A}
            onChange={(e) => {
              choose(+e.target.value, move)
              hold(true)
            }}
          />
        </label>
        <label>
          B · {label(B)}
          <input
            aria-label={t('cursor') + ' B'}
            type="range"
            min={0}
            max={axis.length - 1}
            value={B}
            onChange={(e) => choose(+e.target.value, reference)}
          />
        </label>
        <label>
          <input type="checkbox" checked={held} onChange={(e) => hold(e.target.checked)} />
          {t('holdA')}
        </label>
        <b>Δ · {valueText(axis[A] - axis[B], unit)}</b>
      </div>
      <small>{t('plotTip')}</small>
    </div>
  )
}
