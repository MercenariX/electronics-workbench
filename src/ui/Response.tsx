import { csv, Inspect } from './Plot'
import { useMemo, useState } from 'react'
import { type Circuit, type Lib, key, pinsFor, partDomain } from '../core/model'
import { eng, sourceI, sourceV } from '../core/devices'
import { operatingPoint, acSweep, type Bias } from '../simulation/frequency'
import { type Key, type Translate } from '../locales/catalog'
import { NumberField } from './Models'
import { Dialog } from './base'

const errors = [
  'groundNeeded',
  'needAnalog',
  'complex',
  'ohmError',
  'singular',
  'badRange',
  'noBias',
  'needSweep',
  'sameNode',
  'differentReference',
]
const errorKey = (e: unknown) =>
  (e instanceof Error && errors.includes(e.message) ? e.message : 'unsupported') as Key

type Props = { c: Circuit; l: Lib; t: Translate; ids: string[]; close: () => void }
export function Response({ c, l, t, ids, close }: Props) {
  const [view, select] = useState<'dcPoint' | 'transfer'>('dcPoint')
  const state = useMemo(() => {
    try {
      return { bias: operatingPoint(c, l) }
    } catch (e) {
      return { error: errorKey(e) }
    }
  }, [c, l])
  const bias = state.bias
  return (
    <Dialog title={t('measurements')} close={close} t={t}>
      <div className="responseTabs">
        {(['dcPoint', 'transfer'] as const).map((k) => (
          <button key={k} className={view === k ? 'current' : ''} onClick={() => select(k)}>
            {t(k)}
          </button>
        ))}
      </div>
      {state.error && <p className="warn">{t(state.error)}</p>}
      {bias &&
        (view === 'transfer' ? (
          <Sweep bias={bias} c={c} l={l} ids={ids} t={t} />
        ) : (
          <>
            <p>{t('dcHelp')}</p>
            {!!bias.network.references.size && <p>{t('localAnalogReference')}</p>}
            <div className="dcScroll">
              <table>
                <thead>
                  <tr>
                    <th>{t('ref')}</th>
                    <th>ΔV</th>
                    <th>I</th>
                    <th>P</th>
                    <th>{t('heat')}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.parts.map((p) => {
                    const reading = bias.result.readings.get(p.id)
                    if (!reading) return null
                    return (
                      <tr key={p.id}>
                        <td>{p.ref}</td>
                        <td>{eng(reading.v, 'V')}</td>
                        <td>{eng(reading.i, 'A')}</td>
                        <td>{eng(reading.watts ?? reading.p, 'W')}</td>
                        <td>{eng(reading.heat, 'W')}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <details className="modelFields">
              <summary>{t('pinVoltage')}</summary>
              <div className="dcScroll">
                <table>
                  <tbody>
                    {c.parts
                      .filter((p) => partDomain(p, l) === 'analog')
                      .flatMap((p) =>
                        pinsFor(p, l).map((q) => (
                          <tr key={p.id + '.' + q.id}>
                            <td>
                              {p.ref} · {q.name}
                            </td>
                            <td>{eng(bias.result.nodes.get(p.id + '.' + q.id) ?? NaN, 'V', 7)}</td>
                          </tr>
                        )),
                      )}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ))}
    </Dialog>
  )
}
function Sweep({ bias, c, l, t, ids }: Omit<Props, 'close'> & { bias: Bias }) {
  const ns = bias.network
  const drives = ns.parts.filter((p) => sourceV.includes(p.type) || sourceI.includes(p.type))
  const options = c.parts
    .filter((p) => partDomain(p, l) === 'analog')
    .flatMap((p) =>
      pinsFor(p, l).map((q) => ({
        id: p.id + '.' + q.id,
        title: p.ref + ' · ' + q.name,
        part: p,
        terminal: q.id,
      })),
    )
  const scope = options.find((o) => o.part.type === 'scope')?.part
  const chosen =
    options.find((o) => ids.includes(o.part.id) && pinsFor(o.part, l).length > 1)?.part ?? scope
  const selected = c.wires.find((w) => ids.includes(w.id))
  const leads = options.filter((o) => o.part === chosen)
  const [lo, start] = useState(10),
    [hi, end] = useState(1e6)
  const [drive, setDrive] = useState(drives[0]?.id ?? '')
  const [pos, positive] = useState(
    selected
      ? key(selected.a)
      : (leads.find((o) => o.terminal === 'P')?.id ?? leads[0]?.id ?? options[0]?.id ?? ''),
  )
  const [neg, negative] = useState(
    leads.find((o) => o.terminal === 'N')?.id ??
      leads[1]?.id ??
      options.find((o) => o.part.type === 'ground')?.id ??
      '',
  )
  const [at, pick] = useState(60)
  const state = useMemo(() => {
    try {
      return { points: acSweep(bias, drive, pos, neg, lo, hi) }
    } catch (e) {
      return { error: errorKey(e) }
    }
  }, [bias, drive, pos, neg, lo, hi])
  const pts = state.points
  const current = sourceI.includes(drives.find((o) => o.id === drive)?.type ?? '')
  const unit = current ? 'dBΩ' : 'dB'
  const node = options.map((o) => (
    <option key={o.id} value={o.id}>
      {o.title}
    </option>
  ))
  const ref = (k: string) => c.parts.find((p) => p.id === k)?.ref ?? k
  return (
    <>
      <p>{t('smallSignal')}</p>
      <div className="sweepControls">
        <label>
          {t('excitation')}
          <select value={drive} onChange={(e) => setDrive(e.target.value)}>
            {drives.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id.includes('/') ? ref(p.id.split('/')[0]) + ' / ' : ''}
                {p.ref}
              </option>
            ))}
          </select>
        </label>
        <label>
          V+
          <select value={pos} onChange={(e) => positive(e.target.value)}>
            {node}
          </select>
        </label>
        <label>
          V−
          <select value={neg} onChange={(e) => negative(e.target.value)}>
            {node}
          </select>
        </label>
      </div>
      <div className="sweepBounds">
        <NumberField label={t('startHz')} unit="Hz" value={lo} min={1e-6} max={1e12} set={start} />
        <NumberField label={t('endHz')} unit="Hz" value={hi} min={1e-6} max={1e12} set={end} />
      </div>
      {state.error && <p className="warn">{t(state.error)}</p>}
      {pts && (
        <>
          <div className="sweepPlots">
            {['magnitude', 'phase'].map((k, i) => {
              const values = pts.map((o) => (i ? o.phase : 20 * Math.log10(o.gain)))
              const valid = values.filter(Number.isFinite)
              const top = i ? 180 : Math.ceil(Math.max(0, ...valid) / 10) * 10
              const bottom = i ? -180 : Math.min(top - 10, Math.floor(Math.min(0, ...valid) / 10) * 10)
              const y = (v: number) => 10 + (96 * (top - v)) / (top - bottom)
              const points = values
                .map((s, j) => j * 5 + ',' + y(Number.isFinite(s) ? s : bottom))
                .join(' ')
              const color = i ? 'var(--green)' : 'var(--blue)'
              return (
                <div key={k} className="sweepPlot">
                  <div className="row">
                    <b style={{ color }}>{t(k as Key)}</b>
                    <strong>
                      {values[at] === -Infinity ? '−∞ ' + unit : eng(values[at], i ? '°' : unit, 5)}
                    </strong>
                  </div>
                  <div className="row">
                    <div className="sweepAxis">
                      <span>{top}</span>
                      <span>{bottom}</span>
                    </div>
                    <svg
                      viewBox="0 0 600 116"
                      preserveAspectRatio="none"
                      onPointerMove={(e) => {
                        if (e.pointerType === 'touch' && !e.buttons) return
                        const rect = e.currentTarget.getBoundingClientRect()
                        pick(
                          Math.max(
                            0,
                            Math.min(120, Math.round((120 * (e.clientX - rect.left)) / rect.width)),
                          ),
                        )
                      }}
                    >
                      {[10, 34, 58, 82, 106].map((y) => (
                        <path key={y} stroke="var(--line)" d={'M0 ' + y + 'h600'} />
                      ))}
                      {Array.from({ length: 11 }, (_, n) => (
                        <path key={n} stroke="var(--line)" d={'M' + 60 * n + ' 10v96'} />
                      ))}
                      <polyline fill="none" strokeWidth="2" stroke={color} points={points} />
                      <path stroke="var(--muted)" strokeDasharray="4 2" d={'M' + at * 5 + ' 0v116'} />
                      {Number.isFinite(values[at]) && (
                        <circle cx={at * 5} cy={y(values[at])} r={4} fill={color} />
                      )}
                    </svg>
                  </div>
                </div>
              )
            })}
            <div className="row sweepFreq">
              {[0, 30, 60, 90, 120].map((j) => (
                <span key={j}>{eng(pts[j].hz, 'Hz', 3)}</span>
              ))}
            </div>
          </div>
          <div className="row">
            <strong>{eng(pts[at].hz, 'Hz', 6)}</strong>
            <Inspect
              t={t}
              make={() => ({
                axis: pts.map((o) => o.hz),
                name:
                  t('freq') +
                  ' · ' +
                  ref(drive) +
                  ' → ' +
                  (options.find((q) => q.id === pos)?.title ?? pos) +
                  ' − ' +
                  (options.find((q) => q.id === neg)?.title ?? neg),
                unit: 'Hz',
                log: true,
                channels: [
                  { name: t('magnitude'), unit, data: pts.map((o) => 20 * Math.log10(o.gain)) },
                  { name: t('phase'), unit: '°', data: pts.map((o) => (o.gain ? o.phase : NaN)) },
                  {
                    name: current ? 'Z' : '|H|',
                    unit: current ? 'Ω' : 'V/V',
                    data: pts.map((o) => o.gain),
                  },
                ],
              })}
            />
            <input
              className="grow"
              aria-label={t('cursor')}
              type="range"
              min={0}
              max={120}
              value={at}
              onChange={(e) => pick(+e.target.value)}
            />
            <b>{eng(pts[at].gain, current ? 'Ω' : 'V/V', 5)}</b>
            <button
              className="secondary"
              onClick={() =>
                csv(
                  'frequency',
                  ['Hz', current ? 'ohm' : 'V_per_V', 'phase_deg', 'real', 'imaginary'],
                  pts.map((o) => [o.hz, o.gain, o.phase, o.real, o.imag]),
                )
              }
            >
              CSV ↓
            </button>
          </div>
        </>
      )}
    </>
  )
}
