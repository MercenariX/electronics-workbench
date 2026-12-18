import {
  bipolar,
  fet,
  diodes,
  caps,
  coils,
  sourceI,
  sourceV,
  metering,
  params,
  tuned,
  eng,
  specs,
  ac,
} from '../core/devices'
import { contactSwitches, throwClosed } from '../core/contactSwitch'
import type { Standard } from '../core/appearance'
import type { Part } from '../core/model'
export const simple = (k: string) =>
  [
    ...bipolar,
    ...fet,
    'pot',
    'transformer',
    'coupled',
    'analogPort',
    'logicDrive',
    'logicSense',
    'vcvs',
    'vccs',
    'opamp',
    'comparator',
    'relay',
    'aswitch',
    'currentLimit',
    ...diodes,
    ...caps,
    ...coils,
    ...sourceI,
    ...sourceV,
    ...metering,
    'ohmmeter',
    'ground',
    'resistor',
    'rheostat',
    'ldr',
    'ntc',
    'switcher',
    ...contactSwitches,
    'button',
    'ammeter',
  ].includes(k)
export const valueText = (p: Part) => {
  if (p.type === 'acv' || p.type === 'aci')
    return eng(params(p, 'amplitude'), p.type === 'acv' ? 'V' : 'A') + ' ∿'
  if (p.type === 'buzzer' && params(p, 'activeBuzzer')) return eng(params(p, 'toneHz'), 'Hz')
  if (p.type === 'varcap' || p.type === 'varind')
    return p.type === 'varcap' ? eng(tuned(p, 'capacitance'), 'F') : eng(tuned(p, 'inductance'), 'H')
  const specsByType = specs(p.type)
  const field = [
    'resistance',
    'capacitance',
    'inductance',
    'dc',
    'freq',
    'forward',
    'power',
    'gain',
  ].find((k) => k in specsByType)
  return field ? eng(params(p, field), specsByType[field].unit) : ''
}
const letters: Record<string, string> = {
  ohmmeter: 'Ω',
  voltmeter: 'V',
  frequencyMeter: 'Hz',
  ammeter: 'A',
  probe: 'V',
  logicDrive: 'D',
  logicSense: 'Q',
  currentLimit: 'I',
  demux: '1:2',
  decode2: '2:4',
  encode4: '4:2',
  compare: '≶',
  count9316: '9316',
  count74177: '74177',
  count74192: '74192',
  count74193: '74193',
  countDir: '±CTR',
  countDec: '÷10',
  ring4: 'RING',
  johnson4: 'JHN',
  shift4: '↔',
  sequence16: 'SEQ',
  sram16: 'RAM',
  td4: 'TD4',
  program16: 'ROM',
  hexDecoder: '7SEG',
  segLED: 'LED',
  digit10: '10',
  instruction: 'OP',
  ledArray: '4×4',
  transceiver4: 'BUS',
  split8: '8:4',
  reg4: 'REG',
  count4: 'CTR',
  rom4: 'ROM',
  analyzer: 'LA',
  sampleHold: 'S/H',
  timer555: '555',
  regulator: 'REG',
  wattmeter: 'W',
  dci: '←',
  dcv: '±',
  battery: '±',
  motor: 'M',
  speaker: '♫',
  buzzer: 'B',
}
export function Glyph({
  type: k,
  closed = false,
  switchPosition = 0,
  mirrored = false,
  standard = 'classic',
  groundSpan,
  strokeFraction = 0,
}: {
  type: string
  closed?: boolean
  switchPosition?: number
  mirrored?: boolean
  standard?: Standard
  groundSpan?: number
  strokeFraction?: number
}) {
  const circle = [
    'logicDrive',
    'logicSense',
    'currentLimit',
    'motor',
    'speaker',
    'buzzer',
    'ammeter',
    'ohmmeter',
    ...metering,
    ...sourceI,
    ...sourceV,
  ].includes(k)
  const groundBar = groundSpan == null ? 0 : groundSpan / 2
  return (
    <g
      data-convention={standard}
      stroke="currentColor"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {k === 'sevenSegment' ? (
        <>
          <rect x="-30" y="-40" width="60" height="80" rx="7" />
          <path d="M-52 -24H-30M-52 -8H-30M-52 8H-30M-52 24H-30 M-12 -24H12M-12 0H12M-12 24H12 M-14 -19V-5M14 -19V-5M-14 5V19M14 5V19" />
        </>
      ) : bipolar.includes(k) ? (
        <>
          <path d="M-60 0H-9M-9 -18V18M-9 -9L14 -24H26V-15H60M-9 9L14 24H26V15H60" />
          <path
            fill="currentColor"
            stroke="none"
            d={k === 'pnp' ? 'M-8 9L6 11L0 20Z' : 'M15 25L1 23L7 14Z'}
          />
        </>
      ) : fet.includes(k) ? (
        <>
          <path d="M-60 0H-14M-14 -17V17M-5 -16H19V-15H60M-5 16H19V15H60" />
          {k === 'jfet' ? (
            <path d="M-5 -21V21M-11 -5l6 5-6 5" />
          ) : (
            <>
              <path d="M-5 -21V-11M-5 -5V5M-5 11V21M-5 0H19V16" />
              <path
                fill="currentColor"
                stroke="none"
                d={k === 'pmos' ? 'M17 0L5 -6V6Z' : 'M-4 0L8 -6V6Z'}
              />
            </>
          )}
        </>
      ) : k === 'pot' ? (
        <>
          <path
            d={
              standard === 'iec'
                ? 'M-60 -15H-34V-32H-12V-24 M-22 -24H-2V24H-22Z M-12 24V32H-34V15H-60 M60 0H-2l9 -7M-2 0l9 7'
                : 'M-60 -15H-30V-27H-12L-21 -20L-3 -10L-21 0L-3 10L-21 20L-12 27H-30V15H-60 M60 0H-6l9 -7M-6 0l9 7'
            }
          />
        </>
      ) : k === 'transformer' || k === 'coupled' ? (
        <>
          {[-1, 1].map((n) => (
            <g key={n} transform={'scale(' + n + ' 1)'}>
              <path d="M60 -15H36V-24H21a11 6 0 0 0 0 12a11 6 0 0 0 0 12a11 6 0 0 0 0 12a11 6 0 0 0 0 12H36V15H60" />
              <circle cx={29} cy={-16} r={2} fill="currentColor" />
            </g>
          ))}
          {k === 'transformer' && <path d="M-3 -26V26M3 -26V26" />}
        </>
      ) : k === 'analogPort' ? (
        <>
          <path d="M-60 0H-29L-12 -17H35V17H-12L-29 0Z" />
          <circle cx={-12} r={3} fill="currentColor" />
        </>
      ) : k === 'opamp' || k === 'comparator' ? (
        <>
          <path d="M-60 -15H-25M-60 15H-25M-25 -28V28L29 0Z M29 0H38V-15H60M0 15V25H38V15H60" />
          <path d="M-21 -11h10m-5 -5v10M-21 11h10" />
          {k === 'comparator' && <path d="M-9 5H0V-5H8" />}
        </>
      ) : k === 'vcvs' || k === 'vccs' ? (
        <>
          <path d="M-60 -15H-33M-60 15H-33M-25 -15h9m-4.5 -4.5v9M-25 15h9M12 -25L34 0L12 25L-10 0Z M12 -25H40V-15H60M12 25H40V15H60" />
          <path d={k === 'vcvs' ? 'M7 -9h10m-5 -5v10M7 10h10' : 'M12 -12V12l6 -6m-6 6l-6 -6'} />
        </>
      ) : k === 'aswitch' || k === 'relay' ? (
        <>
          <path d="M-60 -15H-30V-23H-8V23H-30V15H-60M60 -15H27V-20L10 15M27 20V15H60" />
          <circle cx={27} cy={17} r={3} />
          <path strokeDasharray="4 5" d="M-7 0H19" />
          {k === 'relay' && <path d="M-30 -15q14 5 0 10q14 5 0 10q14 5 0 10" />}
        </>
      ) : k === 'voltageRail' ? (
        <path d="M60 0H0V-13M-12 -13H12M-8 -20H8" />
      ) : k === 'acRail' || k === 'squareRail' ? (
        <>
          <path d="M23 0H60" />
          <circle r="23" fill="var(--paper)" />
          <path d={k === 'squareRail' ? 'M-16 7h7V-8H6V7h10' : 'M-17 0Q-8 -19 0 0T17 0'} />
        </>
      ) : k === 'ground' ? (
        <>
          <path data-ground-stem="" d={`M${groundSpan == null ? -60 : -groundBar} 0H${groundBar}`} />
          <path
            data-ground-bars=""
            d={`M${groundBar} -20V20M${groundBar + 7} -13V13M${groundBar + 14} -6V6`}
          />
        </>
      ) : k === 'battery' ? (
        <path d="M-60 0H-15M-15 -23V23M-5 -12V12M5 -23V23M15 -12V12M15 0H60" />
      ) : circle ? (
        <>
          <path d="M-60 0H-23M23 0H60" />
          <circle r="23" fill="var(--paper)" />
          {k === 'dcv' ? (
            <path d="M-16 0H-4M-10 -6V6M10 -6V6" />
          ) : k === 'dci' ? (
            <path d="M14 0H-14l9 -7M-14 0l9 7" />
          ) : k === 'scope' || k === 'pulse' ? (
            <path d="M-16 7h7V-8H6V7h10" />
          ) : ['amSource', 'fmSource', 'noiseSource'].includes(k) ? (
            <text
              transform={mirrored ? 'scale(-1 1)' : undefined}
              stroke="none"
              fontSize="15"
              fontWeight="650"
              textAnchor="middle"
              dominantBaseline="middle"
              fill="currentColor"
            >
              {k === 'amSource' ? 'AM' : k === 'fmSource' ? 'FM' : 'N'}
            </text>
          ) : ac.includes(k) ? (
            <path d="M-17 0Q-8 -19 0 0T17 0" />
          ) : (
            <text
              transform={mirrored ? 'scale(-1 1)' : undefined}
              stroke="none"
              fontSize="20"
              fontWeight="600"
              fill="currentColor"
              y={7}
            >
              {letters[k]}
            </text>
          )}
        </>
      ) : caps.includes(k) ? (
        <>
          <path
            d={
              standard === 'ansi'
                ? 'M-60 0H-6M-6 -24V24M13 -24Q-1 0 13 24M6 0H60'
                : 'M-60 0H-6M-6 -24V24M6 -24V24M6 0H60'
            }
          />
          {k === 'polar' && <path d="M-25 -15h10m-5 -5v10" />}
          {k === 'varcap' && <path d="M-24 22L24 -22h-12M24 -22v12" />}
        </>
      ) : coils.includes(k) ? (
        <>
          {k === 'solenoid' && (
            <g>
              <path d="M-32 6H32M-32 20H32" strokeWidth={2} />
              <rect
                data-plunger={strokeFraction}
                x={-46 + 17 * strokeFraction}
                y={10}
                width={56}
                height={6}
                rx={1}
                stroke="none"
                fill="currentColor"
              />
            </g>
          )}
          {k === 'varind' && <path d="M-22 20L22 -23h-11m11 0v11" />}
          <path d="M-60 0H-32a8 13 0 0 1 16 0a8 13 0 0 1 16 0a8 13 0 0 1 16 0a8 13 0 0 1 16 0H60" />
        </>
      ) : diodes.includes(k) ? (
        <>
          <path d="M-60 0H-14M-14 -16V16L14 0Z M14 -16V16 M14 0H60" />
          {k === 'schottky' && <path d="M14 -16h-10v5M14 16h10v-5" />}
          {k === 'zener' && <path d="M4 -21L14 -16M14 16l10 5" />}
          {['led', 'photodiode'].includes(k) && (
            <path
              transform={k === 'photodiode' ? 'rotate(180 24 -20)' : undefined}
              d="M14 -23l10 -10v6m0 -6h-6 M22 -15l10 -10v6m0 -6h-6"
            />
          )}
        </>
      ) : contactSwitches.includes(k) ? (
        <>
          {(k === 'dpdt' || k === 'crossSwitch' ? [-15, 15] : [0]).map((y, pole) => {
            const ends =
              k === 'dpdt'
                ? pole
                  ? [15, 45]
                  : [-45, -15]
                : k === 'crossSwitch' && pole
                  ? [15, -15]
                  : [-15, 15]
            return (
              <g key={pole}>
                <path d={`M-60 ${y}H-21`} />
                {ends.map((end, side) => (
                  <g key={side}>
                    {(!pole || k !== 'crossSwitch') && (
                      <>
                        <path d={`M21 ${end}H60`} />
                        <circle cx={21} cy={end} r={3} />
                      </>
                    )}
                    {throwClosed(k, switchPosition, side) && <path d={`M-21 ${y}L21 ${end}`} />}
                  </g>
                ))}
                <circle cx={-21} cy={y} r={3} />
              </g>
            )
          })}
        </>
      ) : k === 'switcher' || k === 'button' ? (
        <>
          <path d={'M-60 0H-20L20 ' + (closed ? 0 : -20) + 'M20 0H60'} />
          <circle cx="-20" r="3" />
          <circle cx="20" r="3" />
        </>
      ) : simple(k) ? (
        <>
          <path
            d={
              standard === 'iec'
                ? 'M-60 0H-30M-30 -12H30V12H-30Z M30 0H60'
                : 'M-60 0H-34L-27 -13L-14 13L0 -13L14 13L27 -13L34 0H60'
            }
          />
          {k === 'rheostat' && <path d="M-22 22L22 -22h-12 M22 -22v12" />}
          {k === 'ntc' && <path d="M-32 22h14L23 -22" />}
          {k === 'ldr' && <path d="M-27 -30l12 12h-8m8 0v-8M-6 -30l12 12h-8m8 0v-8" />}
        </>
      ) : (
        <>
          <rect x="-38" y="-32" width="76" height="64" rx="6" />
          <path d="M-60 -18h22m0 36h-22M60 -18h-22m0 36h22" />
          <text
            transform={mirrored ? 'scale(-1 1)' : undefined}
            y={8}
            fontSize={22}
            fill="currentColor"
            stroke="none"
          >
            {letters[k] ?? k.slice(0, 4).toUpperCase()}
          </text>
        </>
      )}
    </g>
  )
}
