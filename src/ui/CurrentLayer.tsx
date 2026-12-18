import { wirePalette } from './currentAppearance'
import { Motion, dotRate, markers, LeadMarkers } from './FlowMarkers'
import { key, wireReadoutSegments, type Geometry, type Circuit, type Lib } from '../core/model'
import { eng, params, sourceV, sourceI } from '../core/devices'
import type { AnalogState } from '../simulation/analog'
import type { Pref } from './base'
import { pathD } from './symbols'

export function CurrentLayer({
  g,
  c,
  l,
  sample,
  playing,
  pref,
  overlay,
}: {
  g: Geometry
  c: Circuit
  l: Lib
  sample: AnalogState
  playing: boolean
  pref: Pref
  overlay: string
}) {
  const { currentTint, voltageTint } = wirePalette(pref)
  const multiplier = pref.currentSpeed * (pref.conventional ? 1 : -1)
  const marks = (id: string, d: string, i?: number) =>
    pref.showCurrent ? markers(id, d, dotRate(i), i) : null
  return (
    <Motion playing={playing} multiplier={pref.showCurrent ? multiplier : 0}>
      {c.wires.map((w) => {
        const route = g.routes.get(w.id),
          v = sample.nodes.get(key(w.a)),
          i = sample.flow.get(w.id)
        if (!route || !Number.isFinite(v)) return null
        const d = pathD(route)
        return (
          <g key={w.id} data-trace={w.id} data-volts={v} data-wire-current={i}>
            <path
              d={d}
              data-wire-color={pref.colorVoltage ? 'voltage' : 'current'}
              stroke={pref.colorVoltage ? voltageTint(v!) : currentTint(i)}
              strokeWidth={3.6}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
            {marks(w.id, d, i)}
          </g>
        )
      })}
      {c.parts.map((p) => {
        const r = sample.readings.get(p.id)
        if (!r) return null
        const a = g.pins.get(p.id + '.P'),
          b = g.pins.get(p.id + '.N')
        const conductor =
          p.type === 'resistor' || p.type === 'ammeter' || (p.type === 'switcher' && params(p, 'closed'))
        const supply = sourceV.includes(p.type) || sourceI.includes(p.type)
        const heat = Math.min(1, Math.sqrt(Math.abs(r.p)))
        return (
          <g key={p.id}>
            {pref.showPower && Number.isFinite(heat) && heat > 1e-4 && (
              <circle
                data-power={r.p}
                cx={p.x}
                cy={p.y}
                r={31}
                fill={r.p < 0 ? '#31de71' : '#ff4b30'}
                opacity={0.14 + 0.54 * heat}
              />
            )}
            {a && b && conductor ? marks('part:' + p.id, pathD([a, b]), r.i) : null}
            {supply &&
              pref.showCurrent &&
              pref.showValues &&
              overlay !== 'off' &&
              Number.isFinite(r.i) &&
              overlay !== 'current' && (
                <text
                  data-supply-current={p.id}
                  x={p.x + 64}
                  y={p.y - 89}
                  fontSize={16}
                  fontWeight={600}
                  textAnchor="middle"
                  stroke="var(--paper)"
                  strokeWidth={4}
                  paintOrder="stroke"
                  fill="var(--text)"
                >
                  {eng(Math.abs(r.i), 'A', 3)}
                </text>
              )}
          </g>
        )
      })}
      {pref.showCurrent && <LeadMarkers g={g} c={c} l={l} amps={sample.pinCurrents} />}
    </Motion>
  )
}

export function WireReadoutLayer({
  g,
  c,
  sample,
  unavailable,
  digitalVolts,
  localVoltage,
}: {
  g: Geometry
  c: Circuit
  sample?: AnalogState | null
  unavailable: string
  digitalVolts?: ReadonlyMap<string, number>
  localVoltage: string
}) {
  const labels = c.wires.flatMap((wire) => {
    const route = g.routes.get(wire.id)
    if (!route || !wire.readouts) return []
    const v = sample?.nodes.get(key(wire.a)) ?? digitalVolts?.get(key(wire.a))
    const i = sample?.flow.get(wire.id)
    const volts = v !== undefined && Number.isFinite(v) ? v : undefined
    const amps = i !== undefined && Number.isFinite(i) ? i : undefined
    return wireReadoutSegments(wire, route).map(({ a, b, segment, flags }) => {
      const x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2
      const label = [
        ...(flags.voltage ? ['V: ' + (volts === undefined ? '— V' : eng(volts, 'V', 3))] : []),
        ...(flags.current ? ['I: ' + (amps === undefined ? '— A' : eng(amps, 'A', 3))] : []),
      ].join(' · ')
      const pending = (flags.voltage && volts === undefined) || (flags.current && amps === undefined)
      const local = flags.voltage && sample?.localVoltageReferences?.has(key(wire.a))
      return (
        <text
          key={wire.id + ':' + segment}
          data-wire-readout={wire.id}
          data-readout-segment={segment}
          data-readout-current={flags.current ? amps : undefined}
          data-readout-voltage={flags.voltage ? volts : undefined}
          data-readout-pending={pending || undefined}
          aria-label={pending ? label + ' · ' + unavailable : local ? label + ' · ' + localVoltage : undefined}
          x={x}
          y={y - 10}
          textAnchor="middle"
        >
          {local && <title>{localVoltage}</title>}
          {label}
        </text>
      )
    })
  })
  return labels.length ? (
    <g
      pointerEvents="none"
      fill="var(--text)"
      stroke="var(--paper)"
      strokeWidth={4}
      strokeLinejoin="round"
      paintOrder="stroke"
      fontSize={14}
      fontWeight={700}
    >
      {labels}
    </g>
  ) : null
}
