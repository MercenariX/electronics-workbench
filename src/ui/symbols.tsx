import { useContext } from 'react'
import { DisplayContext } from './DisplayOptions'
import { useStyle } from './Appearance'
import { familyView } from '../core/families'
import { CustomSymbol } from './CustomSymbol'
import { SymbolArtwork } from './SymbolArtwork'
import { instructionText, lanes } from '../core/logicChips'
import { decodeHex, numberOf } from '../simulation/logic'
import { scaleOf, scalable } from '../core/sizing'
import { canExtendPins, leadEnd, localLeadAxis } from '../core/pinLeads'
import { neutralCurrent, wirePalette } from './currentAppearance'
import { groupOf, widthOf, params, eng } from '../core/devices'
import { Glyph, valueText, simple } from './Glyph'
import {
  type Part,
  type Lib,
  partSize,
  isGate,
  pinsFor,
  isSource,
  isNote,
  groups,
  type Kind,
  type Wire,
  type Geometry,
  key,
} from '../core/model'
import { type Translate, type Key, messages } from '../locales/catalog'
import { type Bit, type Signals } from '../simulation/digital'
import { type Point } from '../core/geometry'
export function title(type: string, t: Translate, l: Lib) {
  return (
    l.get(type)?.name ??
    (Object.hasOwn(messages, type)
      ? t(type as Key)
      : (({ buf: 'BUF', tri: 'TRI', dff: 'D-FF', tff: 'T-FF' } as Record<string, string>)[type] ??
        type.toUpperCase()))
  )
}
export const ink = (value?: Bit) =>
  value === '1'
    ? 'var(--blue)'
    : value === 'X'
      ? 'var(--warn)'
      : value === '0'
        ? 'var(--wire)'
        : 'var(--low)'
const shape = (type: string) => {
  const bubble = ['nand', 'nor', 'not', 'xnor'].includes(type)
  const xor = type === 'xor' || type === 'xnor'
  const or = type.includes('or')
  const tri = ['buf', 'not', 'tri'].includes(type)
  return (
    <g stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
      {tri ? (
        <path d="M-32 -41 L36 0 L-32 41Z" />
      ) : or ? (
        <path d="M-37 -41 Q14 -44 39 0 Q14 44 -37 41 Q-12 0 -37 -41Z" />
      ) : (
        <path d="M-35 -41H-4A41 41 0 0 1 -4 41H-35Z" />
      )}
      {xor && <path fill="none" d="M-46 -41 Q-21 0 -46 41" />}
      {bubble && <circle cx={or ? 45 : 43} cy={0} r={6} />}
    </g>
  )
}
function logicMark(type: string, n = 2) {
  if (type === 'xor' || type === 'xnor') return n > 2 ? '2k+1' : '=1'
  if (type.includes('or')) return '≥1'
  if (type.includes('and')) return '&'
  return type === 'tri' ? 'EN' : '1'
}
function RectGate({ type, h = 80 }: { type: string; h?: number }) {
  return (
    <g stroke="currentColor">
      <rect x={-35} y={-h / 2} width={70} height={h} />
      {['nand', 'nor', 'xnor', 'not'].includes(type) && <circle cx={41} cy={0} r={6} />}
      {type === 'schmitt' && <path fill="none" d="M-18 24H-3V9H18M4 9V24H-3" />}
    </g>
  )
}
export function Thumbnail({ type }: { type: string }) {
  const standard = useStyle()
  if (type === 'input' || type === 'output') {
    const input = type === 'input'
    return (
      <svg className="thumb" data-terminal-thumbnail={type} viewBox="0 0 40 30" aria-hidden="true">
        <path d={input ? 'M18 15H34' : 'M6 15H22'} fill="none" stroke="currentColor" strokeWidth="1.7" />
        <circle
          cx={input ? 34 : 6}
          cy={15}
          r={3}
          fill="var(--bg)"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <text
          x={input ? 12 : 28}
          y={15}
          fill="currentColor"
          fontSize="13"
          fontWeight="600"
          textAnchor="middle"
          dominantBaseline="central"
          stroke="none"
        >
          {input ? '1' : '0'}
        </text>
      </svg>
    )
  }
  if (groupOf(type) && type !== 'schmitt')
    return (
      <svg className="thumb" viewBox="-66 -48 132 96" textAnchor="middle" strokeWidth={5.5}>
        <Glyph type={type} standard={standard} />
      </svg>
    )
  let icon
  if (groups.gates.includes(type as Kind)) {
    icon = (
      <g strokeWidth="5.4" fill="var(--bg)" stroke="currentColor">
        {type === 'not' || type === 'buf' ? (
          <path d="M-64 0H-25" />
        ) : (
          <path d="M-64 -25H-20 M-64 25H-20" />
        )}
        <path d="M30 0H64" />
        {standard === 'iec' ? (
          <>
            <RectGate type={type} />
            <text fontSize={29} y={10} fill="currentColor" stroke="none" textAnchor="middle">
              {logicMark(type)}
            </text>
          </>
        ) : (
          shape(type)
        )}
      </g>
    )
  } else if (type === 'clock') icon = <path d="M3 22h4V8h9v14h9V8h9v14h3" />
  else if (type === 'junction')
    icon = (
      <>
        <path d="M20 4V26M6 15H34" />
        <circle cx="20" cy="15" r="3.5" fill="currentColor" />
      </>
    )
  else if (type === 'high' || type === 'low')
    icon = (
      <>
        <rect x="6" y="5" width="21" height="20" rx="3" />
        <path d="M27 15H36" />
        <text x="16" y="20" stroke="none" fontSize="14" fontWeight="600" fill="currentColor">
          {type === 'high' ? 1 : 0}
        </text>
      </>
    )
  else
    icon = (
      <>
        <rect x="9" y="4" width="22" height="22" rx="2.5" />
        <path d="M3 10H9 M3 20H9 M31 10H37 M31 20H37" />
        <text x="20" y="19" stroke="none" fontWeight="600" fill="currentColor">
          {({ dff: 'D', tff: 'T', latch: 'L', mux: 'M', adder: '+' } as Record<string, string>)[type] ||
            'IC'}
        </text>
      </>
    )
  return (
    <svg
      className="thumb"
      viewBox={groups.gates.includes(type as Kind) ? '-70 -53 140 106' : '0 0 40 30'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
      textAnchor="middle"
    >
      {icon}
    </svg>
  )
}
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
function TextDisplay({ p, values }: { p: Part; values: Signals }) {
  const dec = p.type === 'digit10'
  const value = numberOf(lanes('D', dec ? 4 : 8).map((k) => values.get(p.id + '.' + k) ?? 'Z'))
  const label = dec ? (Number.isFinite(value) ? String(value) : '—') : instructionText(value)
  return (
    <g transform={p.flip ? 'translate(-9 0)' : 'translate(9 0)'}>
      <rect x={-28} y={-22} width={56} height={44} rx={4} fill="#121924" />
      <text
        data-digit={label}
        y={dec ? 9 : 5}
        fill="#ff5949"
        fontWeight={600}
        fontSize={dec ? 27 : 12}
        opacity={dec ? params(p, 'brightness') / 100 : 1}
      >
        {label}
      </text>
    </g>
  )
}
function HexDigit({ p, values }: { p: Part; values: Signals }) {
  const direct = p.type === 'segLED'
  const ids = direct ? [...'abcdefg'] : lanes('D')
  const data = ids.map((k) => values.get(p.id + '.' + k))
  const half = (data.length - 1) * 15
  const { mask, label } = data.every((v) => v == null)
    ? { mask: 0, label: '–' }
    : direct
      ? { mask: data.reduce((mask, v, i) => (v === '1' ? mask | (1 << i) : mask), 0), label: 'segments' }
      : decodeHex(data.map((v) => v ?? 'Z'))
  return (
    <>
      <g transform={p.flip ? 'scale(-1 1)' : undefined} strokeWidth={2.5}>
        {data.map((_, i) => (
          <line
            key={i}
            x1={-60}
            x2={-44}
            y1={i * 30 - half}
            y2={i * 30 - half}
            stroke={neutralCurrent}
          />
        ))}
        <rect
          x={-44}
          y={-half - 17}
          width={88}
          height={2 * half + 34}
          rx={9}
          fill="#121924"
          stroke="currentColor"
        />
      </g>
      {data.map((_, i) => (
        <text key={i} fill="#c9d6ed" x={p.flip ? 32 : -32} y={i * 30 - half + 4} fontSize={11}>
          {ids[i]}
        </text>
      ))}
      <g
        data-digit={label}
        transform={p.flip ? 'translate(-9 0)' : 'translate(9 0)'}
        strokeLinecap="round"
        strokeWidth={6}
      >
        {[
          'M-14 -40H14',
          'M19 -34V-6',
          'M19 6V34',
          'M14 40H-14',
          'M-19 34V6',
          'M-19 -6V-34',
          'M-14 0H14',
        ].map((d, i) => {
          const lit = !!(mask & (1 << i))
          return (
            <path
              key={i}
              d={d}
              data-lit={lit ? 1 : 0}
              stroke={lit ? '#ff5949' : '#2d3745'}
              opacity={lit ? params(p, 'brightness') / 100 : 1}
            />
          )
        })}
        {!mask && (
          <text y={7} fill="#f9c45c" fontSize={20}>
            {label}
          </text>
        )}
      </g>
    </>
  )
}
// Keep the screen-sized control out of the measured symbol bounds.
export function RotationHandle({ p, l, z, t }: { p: Part; l: Lib; z: number; t: Translate }) {
  if (!scalable(p)) return null
  const { w, h } = partSize(p, l)
  const scale = scaleOf(p)
  const x = (w / 2 + 5) * scale.x + 21 / z
  const y = -(h / 2 + 5) * scale.y - 21 / z
  return (
    <g
      data-rotate-handle={p.id}
      cursor="grab"
      role="button"
      aria-label={t('freeRotate')}
      transform={`translate(${p.x} ${p.y}) rotate(${p.turn * 90}) translate(${x} ${y}) scale(${1/z})`}
      pointerEvents="all"
      stroke="var(--blue)"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{t('freeRotate')}</title>
      <circle r="12" fill="var(--bg)" />
      <path fill="none" d="M6 -1 A6 6 0 1 0 5 3 M6 -6 V-1 H1" />
    </g>
  )
}

export function SymbolView({
  inactive,
  connected,
  touchingPins,
  leadHandles,
  pinCurrents,
  strokeFraction,
  pinLevels,
  pinVolts,
  measuredVolts,
  preview = false,
  p,
  l,
  selected,
  values,
  z,
  t,
}: {
  inactive?: boolean
  connected?: boolean
  touchingPins?: ReadonlySet<string>
  leadHandles?: boolean
  pinCurrents?: ReadonlyMap<string, number>
  strokeFraction?: number
  pinLevels?: Signals
  pinVolts?: ReadonlyMap<string, number>
  measuredVolts?: number
  preview?: boolean
  p: Part
  l: Lib
  selected: boolean
  values: Signals
  z: number
  t: Translate
}) {
  const display = useContext(DisplayContext)
  const { currentTint, voltageTint, signalTint } = wirePalette(display)
  const configured = ['resistor', 'rheostat', 'ntc', 'ldr', 'pot'].includes(p.type)
    ? display?.euroRes
    : isGate(p)
      ? display?.iecGates
      : undefined
  const baseStyle = useStyle(p)
  const standard = !p.appearance && configured != null ? (configured ? 'iec' : 'ansi') : baseStyle,
    plain = p.appearance === 'plain'
  const { w, h } = partSize(p, l),
    type = p.type,
    gate = isGate(p),
    def = familyView(l.get(type), p),
    pins = pinsFor(p, l),
    io = isSource(p) || type === 'output',
    note = isNote(p)
  const bit = values.get(p.id + '.' + pins[0]?.id) ?? 'Z'
  const logicTerminal = (type === 'input' || type === 'output') && widthOf(p) === 1
  const terminalDirection = (type === 'input' ? 1 : -1) * (p.flip ? -1 : 1)
  const terminalState =
    type === 'output' && connected === false
      ? '0'
      : (values.get(p.id + '.' + pins[0]?.id) ?? (type === 'input' ? (p.level ? '1' : '0') : undefined))
  const terminalBit = terminalState ?? '–'
  const logicInk = (pin: string) => {
    const addr = p.id + '.' + pin
    return !inactive && pinLevels?.has(addr)
      ? signalTint(pinLevels.get(addr), pinVolts?.get(addr))
      : p.color || neutralCurrent
  }
  const electricalTerminal = logicTerminal && p.domain === 'analog'
  const terminalLabel = electricalTerminal
    ? type === 'input'
      ? eng(params(p, p.level ? 'vHigh' : 'vLow'), 'V')
      : measuredVolts == null
        ? '–'
        : eng(measuredVolts, 'V')
    : params(p, 'logicLetters')
    ? terminalBit === '1'
      ? 'H'
      : terminalBit === '0'
        ? 'L'
        : terminalBit
    : terminalBit
  const extended = groupOf(type) || widthOf(p) > 1 || params(p, 'inputs') > 2,
    bus = widthOf(p) > 1
  const scale = scaleOf(p),
    inv = 'scale(' + 1 / scale.x + ' ' + 1 / scale.y + ')',
    upright = `${inv} rotate(${-90 * p.turn})`,
    halfHeight =
      (Math.abs(Math.sin((p.turn * Math.PI) / 2)) * w * scale.x +
        Math.abs(Math.cos((p.turn * Math.PI) / 2)) * h * scale.y) /
      2
  const handle = Math.min(16, Math.max(5, 8 / z))
  const vertical = (p.turn === 1 || p.turn === 3) && simple(p.type)
  const bodyW = w
  const linearSpan = p.type !== 'ground' ? p.leadSpan : undefined
  const bodyScaleX = linearSpan == null ? 1 : Math.min(1, linearSpan / 120)
  const bits = bus
    ? pins
        .map((q) => values.get(p.id + '.' + q.id) ?? '–')
        .reverse()
        .join('')
    : ''
  const digits =
    !params(p, 'radix') || !/^[01]+$/.test(bits)
      ? bits
      : parseInt(bits, 2)
          .toString(params(p, 'radix') === 1 ? 10 : 16)
          .toUpperCase()
  const artworkColor = p.color || def?.color
  const color = artworkColor || (selected ? 'var(--blue)' : 'var(--symbol)')
  const sx = bodyW / 2 + 5,
    sy = h / 2 + 5
  return (
    <g
      transform={`translate(${p.x} ${p.y}) rotate(${p.turn * 90}) scale(${scale.x} ${scale.y})`}
      data-idle={inactive || undefined}
      data-symbol-style={plain ? 'plain' : standard}
      data-id={preview ? undefined : p.id}
      className={preview ? 'previewPart' : 'part ' + (type === 'input' ? 'switch' : '')}
      textAnchor="middle"
      color={color}
      fontWeight={600}
      fontSize={15}
      fill="currentColor"
    >
      <title>
        {p.ref} · {title(type, t, l)}
      </title>
      {io && (
        <rect
          data-terminal-hit=""
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill="transparent"
          pointerEvents="all"
        />
      )}
      {selected && (
        <g stroke="var(--blue)" strokeWidth={1.4}>
          <rect
            x={-sx}
            y={-sy}
            width={2 * sx}
            height={2 * sy}
            fill="var(--tint)"
            fillOpacity=".6"
            strokeDasharray="5 4"
            rx="5"
          />
          {scalable(p) &&
            [-sx, sx].flatMap((x) =>
              [-sy, sy].map((y) => (
                <rect
                  key={x + ',' + y}
                  data-corner={Math.sign(x) + ',' + Math.sign(y)}
                  cursor={x * y > 0 !== !!(p.turn % 2) ? 'nwse-resize' : 'nesw-resize'}
                  vectorEffect="non-scaling-stroke"
                  x={x - handle / scale.x / 2}
                  y={y - handle / scale.y / 2}
                  width={handle / scale.x}
                  height={handle / scale.y}
                  rx={1}
                  fill="var(--bg)"
                />
              )),
            )}
        </g>
      )}
      {type !== 'junction' && !note && z > 0.36 && (
        <text
          x={vertical ? -Math.max(24, (h * scale.y) / 2 + 4) : 0}
          textAnchor={vertical ? 'end' : 'middle'}
          transform={upright}
          y={vertical ? 5 : -halfHeight - (selected ? 17 : 12)}
          pointerEvents="none"
          fontSize={io ? 18 : 15}
          fill={selected ? 'var(--blue)' : io ? 'currentColor' : 'var(--muted)'}
        >
          {short(io ? p.label || p.ref : p.ref, 24)}
        </text>
      )}
      {def?.symbol ? (
        <CustomSymbol
          symbol={plain ? { ...def.symbol, showName: true, labels: true } : def.symbol}
          ports={def.ports}
          name={p.label || def.name}
          image={plain ? undefined : def.image}
          color={artworkColor}
          flip={p.flip}
          selected={selected}
          detail={z > 0.32}
        />
      ) : gate && standard === 'iec' ? (
        <g>
          <g
            transform={p.flip ? 'scale(-1 1)' : undefined}
            strokeWidth={2.6}
            fill={selected ? 'var(--tint)' : 'var(--bg)'}
          >
            {pins.map((q, i) => (
              <g key={q.id}>
                <path
                  d={'M' + q.x + ' ' + q.y + 'H' + (q.x < 0 ? -35 : 35)}
                  stroke={p.color || neutralCurrent}
                />
                {q.dir === 'in' && !p.impl && !p.rules && ((params(p, 'inverted') >> i) & 1) !== 0 && (
                  <circle cx={-40} cy={q.y} r={5} stroke="currentColor" />
                )}
              </g>
            ))}
            <RectGate type={type} h={h - 8} />
            {!p.impl && !p.rules && !!params(p, 'flipOut') && (
              <circle cx={51} cy={0} r={4} stroke="currentColor" />
            )}
          </g>
          <text y={5} fontSize={17} transform={upright}>
            {logicMark(type, pins.length - 1)}
          </text>
          {p.label && z > 0.32 && (
            <text y={h / 2 - 12} fontSize={11}>
              {short(p.label, 10)}
            </text>
          )}
        </g>
      ) : extended ? (
        <g>
          <rect x={-w / 2 + 5} y={-h / 2 + 4} width={w - 10} height={h - 8} fill="transparent" />
          {type === 'sevenSegment' || type === 'segLED' ? (
            <HexDigit p={p} values={values} />
          ) : gate && params(p, 'inputs') > 2 ? (
            <g
              transform={p.flip ? 'scale(-1 1)' : undefined}
              strokeWidth={2.6}
              fill={selected ? 'var(--tint)' : 'var(--bg)'}
            >
              {pins.map((q, i) => (
                <g key={q.id}>
                  <path
                    d={'M' + q.x + ' ' + q.y + 'H' + (q.x > 0 ? 28 : -17)}
                    stroke={p.color || neutralCurrent}
                  />
                  {q.dir === 'in' && !p.impl && !p.rules && ((params(p, 'inverted') >> i) & 1) !== 0 && (
                    <circle cx={-48} cy={q.y} r={4} stroke="currentColor" />
                  )}
                </g>
              ))}
              <g transform={'scale(1 ' + (h - 14) / 82 + ')'}>{shape(type)}</g>
            </g>
          ) : simple(type) ? (
            <>
              <g transform={p.flip ? 'scale(-1 1)' : undefined} strokeWidth={3}>
                {linearSpan != null && linearSpan > 120 && (
                  <path
                    data-lead-extension=""
                    d={`M${-linearSpan / 2} 0H-60M60 0H${linearSpan / 2}`}
                    fill="none"
                    stroke="currentColor"
                  />
                )}
                <g transform={bodyScaleX === 1 ? undefined : `scale(${bodyScaleX} 1)`}>
                  <Glyph
                    type={type}
                    standard={standard}
                    mirrored={p.flip}
                    closed={!!params(p, 'closed')}
                    switchPosition={params(p, 'switchPosition')}
                    groundSpan={p.leadSpan}
                    strokeFraction={strokeFraction}
                  />
                </g>
              </g>
              <text
                y={vertical ? 0 : -33}
                transform={upright}
                x={vertical ? Math.max(24, (h * scale.y) / 2 + 4) : 0}
                textAnchor={vertical ? 'start' : 'middle'}
                dy={vertical ? 5 : 0}
                fontSize={vertical ? 16 : 13}
              >
                {short(
                  p.label ||
                    (p.impl ? l.get(p.impl)?.name : '') ||
                    (display?.showValues === false
                      ? ''
                      : valueText(p).replace(/Ω$/, display?.ohmUnit === false ? '' : 'Ω')) ||
                    (type === 'analogPort' ? p.ref : ''),
                  16,
                )}
              </text>
              {[
                'dcv',
                'acv',
                'battery',
                'pulse',
                'functionGen',
                'amSource',
                'fmSource',
                'noiseSource',
                'voltmeter',
                'ammeter',
              ].includes(type) &&
                pins.length === 2 && (
                  <text x={p.flip ? 46 : -46} y={-9} fontSize={11}>
                    +
                  </text>
                )}
            </>
          ) : (
            <>
              <g stroke="currentColor" strokeWidth={2.5} fill="var(--bg)">
                {pins.map((q) => (
                  <path
                    key={q.id}
                    transform={p.flip ? 'scale(-1 1)' : undefined}
                    d={'M' + q.x + ' ' + q.y + 'H' + (q.x > 0 ? 44 : -44)}
                  />
                ))}
                <rect x={-44} y={-h / 2} width={88} height={h} rx={7} />
              </g>
              {type === 'ledArray' && (
                <g data-array="" transform={p.flip ? 'translate(-7 0)' : 'translate(7 0)'}>
                  {Array.from({ length: 16 }, (_, i) => {
                    const lit =
                      values.get(p.id + '.R' + (i >> 2)) === '1' &&
                      values.get(p.id + '.C' + (i % 4)) === '1'
                    return (
                      <circle
                        key={i}
                        cx={((i % 4) - 1.5) * 14}
                        cy={((i >> 2) - 1.5) * 14}
                        r={5.5}
                        data-lit={lit ? 1 : 0}
                        fill={lit ? '#ff5949' : neutralCurrent}
                        opacity={lit ? params(p, 'brightness') / 100 : 0.22}
                      />
                    )
                  })}
                </g>
              )}
              {(type === 'digit10' || type === 'instruction') && <TextDisplay p={p} values={values} />}
              <text y={bus ? 5 : -h / 2 + 16} fontSize={bus ? Math.min(15, 112 / digits.length) : 11.5}>
                {bus ? digits : short(p.label || title(type, t, l), 13)}
              </text>
              {pins.map((q) => (
                <text key={q.id} fontSize={10} x={(q.x < 0 !== p.flip ? -1 : 1) * 33} y={q.y + 4}>
                  {q.name}
                </text>
              ))}
            </>
          )}
        </g>
      ) : (
        <>
          <g transform={p.flip ? 'scale(-1 1)' : undefined}>
            {!note &&
              type !== 'junction' &&
              !logicTerminal &&
              pins.map((q) => (
                <path
                  key={q.id}
                  d={`M${q.x} ${q.y}H${io ? 0 : q.x > 0 ? 28 : -20}`}
                  stroke={logicInk(q.id)}
                  strokeWidth={2.7}
                  fill="none"
                />
              ))}
            <g stroke="currentColor" strokeWidth="2.6" fill={selected ? 'var(--tint)' : 'var(--bg)'}>
              {gate ? (
                shape(type)
              ) : logicTerminal ? (
                <g data-terminal={type}>
                  <path
                    d={`M${pins[0].x} 0H0`}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    stroke={logicInk(pins[0].id)}
                    fill="none"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ) : type === 'junction' ? null : type === 'region' ? (
                <rect
                  x={-w / 2}
                  y={-h / 2}
                  width={w}
                  height={h}
                  rx="10"
                  strokeDasharray="6 4"
                  strokeWidth="1.8"
                  fill="currentColor"
                  fillOpacity=".04"
                />
              ) : type === 'text' ? null : (
                <rect x={-(w - 34) / 2} y={-h / 2} width={w - 34} height={h} rx={7} />
              )}
            </g>
          </g>
          {!plain && def?.image && z > 0.32 && (
            <SymbolArtwork
              href={def.image}
              color={artworkColor}
              x={-23}
              y={-15}
              width={46}
              height={46}
            />
          )}
          {z > 0.32 && (
            <>
              {logicTerminal ? (
                <text
                  data-terminal-value=""
                  transform={`translate(${-terminalDirection * 23} 0) ${inv} rotate(${-90 * p.turn})`}
                  dominantBaseline="central"
                  fontSize={electricalTerminal ? Math.min(18, 97 / terminalLabel.length) : 27}
                  fill={p.color || ink(terminalState)}
                  pointerEvents="none"
                >
                  {terminalLabel}
                </text>
              ) : type === 'clock' ? (
                <path
                  stroke="currentColor"
                  strokeWidth={2.6}
                  fill="none"
                  d="M-23 9h6V-9h12V9H7V-9H19V9h6"
                />
              ) : isSource(p) ? (
                <text y="6" fontSize="18">
                  {bit}
                </text>
              ) : type === 'junction' ? null : note ? (
                <text y={type === 'region' ? -h / 2 + 23 : 6} fontSize="17">
                  {p.label || p.ref}
                </text>
              ) : (
                <text
                  y={def ? -h / 2 + 17 : 5}
                  x={type.includes('or') ? 3 : 0}
                  fontSize={def ? 13 : ['not', 'buf', 'tri'].includes(type) ? 11 : 14}
                  transform={`${['not', 'buf', 'tri'].includes(type) ? 'translate(-9 0) ' : ''}${upright}`}
                >
                  {short(p.label || title(type, t, l), def ? 16 : 6)}
                </text>
              )}
              {!gate &&
                !io &&
                !note &&
                type !== 'junction' &&
                pins.map((q) => {
                  const left = q.x < 0 !== p.flip
                  return (
                    <text
                      key={q.id}
                      fontSize={11}
                      x={(left ? -1 : 1) * (w / 2 - 22)}
                      textAnchor={left ? 'start' : 'end'}
                      y={q.y + 4}
                    >
                      {short(q.name, def ? (def.image ? 5 : 8) : 3)}
                    </text>
                  )
                })}
            </>
          )}
        </>
      )}
      {pins.map((q) => {
        const tip = leadEnd(p, q),
          x = p.flip ? -tip.x : tip.x,
          baseX = p.flip ? -q.x : q.x,
          axis = localLeadAxis(q),
          grip = 15 / z,
          hand = 4.7 / z,
          s = values.get(p.id + '.' + q.id),
          j = type === 'junction',
          joined = j && connected && !p.looseEnd,
          addr = p.id + '.' + q.id,
          pinColor = inactive
            ? neutralCurrent
            : pinVolts?.has(addr)
              ? voltageTint(pinVolts.get(addr))
              : pinLevels
                ? signalTint(pinLevels.get(addr))
                : pinCurrents && q.domain === 'analog'
                  ? currentTint(pinCurrents.get(addr))
                  : neutralCurrent
        return (
          <g key={q.id}>
            {(tip.x !== q.x || tip.y !== q.y) && (
              <path
                data-pin-lead={q.id}
                d={`M${baseX} ${q.y}L${x} ${tip.y}`}
                fill="none"
                stroke={pinCurrents || pinLevels ? pinColor : p.color || pinColor}
                strokeWidth="2.6"
              />
            )}
            <g
              transform={`translate(${x} ${tip.y}) ` + inv}
              data-pin={q.id}
              data-loose-end={p.looseEnd || undefined}
              className="pin"
            >
              <title>
                {q.name} · {s}
              </title>
              <circle
                r={j ? 5 : 4.5}
                data-joined-junction={joined || undefined}
                data-pin-contact={touchingPins?.has(addr) || undefined}
                stroke={joined ? '#555e68' : pinColor}
                fill={joined ? '#ffffff' : touchingPins?.has(addr) ? pinColor : 'var(--bg)'}
                strokeWidth={joined ? 1.15 : 2.3}
              />
              <circle r={11} fill="transparent" className="hit" />
              {z > 1.55 && !j && (
                <text y={-10} fontSize={10} fill={ink(s)}>
                  {q.name} · {s}
                </text>
              )}
              {leadHandles && canExtendPins(p) && (
                <g transform={`translate(${axis.y ? grip : 0} ${axis.x ? -grip : 0})`}>
                  <rect
                    data-pin-grip={q.id}
                    x={-hand}
                    y={-hand}
                    width={hand * 2}
                    height={hand * 2}
                    rx={1.6 / z}
                    stroke="var(--blue)"
                    strokeWidth={1.4 / z}
                    fill="var(--paper)"
                    cursor={(p.turn % 2 === 0) === !!axis.x ? 'ew-resize' : 'ns-resize'}
                  >
                    <title>
                      {t('extendPin')} · {q.name}
                    </title>
                  </rect>
                </g>
              )}
            </g>
          </g>
        )
      })}
    </g>
  )
}
export const pathD = (line: Point[]) => line.map(({ x, y }, i) => (i ? 'L' : 'M') + x + ' ' + y).join('')
export function WireView({
  tint,
  coloring,
  inactive,
  w,
  g,
  selected,
  values,
}: {
  inactive?: boolean
  tint?: string
  coloring?: string
  w: Wire
  g: Geometry
  selected: boolean
  values: Signals
}) {
  const line = g.routes.get(w.id)!,
    d = pathD(line),
    state = values.get(key(w.a)),
    color = tint ?? w.color ?? neutralCurrent
  const mid =
    line.length === 2
      ? { x: (line[0].x + line[1].x) / 2, y: (line[0].y + line[1].y) / 2 }
      : line[Math.floor(line.length / 2)]
  return (
    <g
      className="wire"
      data-idle={inactive || undefined}
      data-id={w.id}
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    >
      <path
        d={d}
        stroke={selected ? 'var(--blue)' : 'var(--paper)'}
        strokeOpacity={selected ? 0.26 : 1}
        strokeWidth={selected ? 10 : 6.5}
      />
      <path
        d={d}
        stroke={color}
        data-wire-color={tint ? coloring : undefined}
        vectorEffect={tint ? 'non-scaling-stroke' : undefined}
        strokeWidth={tint && color !== neutralCurrent ? 3.6 : 2.5}
        strokeDasharray={state === 'Z' ? '6 5' : state === 'X' ? '3 4' : undefined}
      />
      <path d={d} stroke="transparent" strokeWidth={13} />
      {w.label && (
        <text x={mid.x} y={mid.y - 9} textAnchor="middle" fill={color} fontWeight="600">
          {w.label}
        </text>
      )}
      {selected &&
        (line.length === 2 ? [mid] : line.slice(1, -1)).map((v, i) => (
          <circle
            key={i}
            data-bend={i}
            cx={v.x}
            cy={v.y}
            r={6}
            fill="var(--bg)"
            stroke="var(--blue)"
            strokeWidth={2}
          />
        ))}
    </g>
  )
}
