import { caps, coils, diodes, metering, sourceI, sourceV, groundedVoltage } from './devices'
import { bearing, wrapTurn, rotate, sub, type Point } from './geometry'
import type { Part, Pin } from './model'

const twoTerminal = new Set(
  [
    'resistor',
    'rheostat',
    'ldr',
    'ntc',
    'switcher',
    'button',
    'ohmmeter',
    'ammeter',
    ...caps,
    ...coils,
    ...diodes,
    ...metering,
    ...sourceI,
    ...sourceV,
  ].filter((type) => !groundedVoltage(type)),
)

export const usesExactLeadSpan = (type: string) => type === 'ground' || twoTerminal.has(type)
export type LeadPlacement = Point & Pick<Part, 'turn' | 'leadSpan' | 'graphic'>
export const maximumLeadSpan = 1e9

/** The chosen facing follows the dominant raw drag axis, independent of grid rounding. */
export function leadPlacement(
  start: Point,
  end: Point,
  motion: Point,
  freeAngle = false,
): LeadPlacement & { leadSpan: number } {
  if (freeAngle) {
    const delta = sub(end, start)
    return {
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
      turn: wrapTurn(bearing(delta)),
      leadSpan: Math.min(maximumLeadSpan, Math.max(1, Math.hypot(delta.x, delta.y))),
    }
  }
  const horizontal = Math.abs(motion.x) >= Math.abs(motion.y),
    axis = horizontal ? 'x' : 'y',
    sign = motion[axis] < 0 ? -1 : 1,
    span = Math.max(1, Math.min(maximumLeadSpan, Math.abs(end[axis] - start[axis]))),
    target = { ...start, [axis]: start[axis] + sign * span }
  return {
    x: start.x + (target.x - start.x) / 2,
    y: start.y + (target.y - start.y) / 2,
    turn: horizontal ? (sign > 0 ? 0 : 2) : sign > 0 ? 1 : 3,
    leadSpan: span,
  }
}

export function clickGround(start: Point): LeadPlacement {
  return leadPlacement(start, { x: start.x, y: start.y + 60 }, { x: 0, y: 60 })
}

/** Keep the first input (or sole/first available jack) anchored exactly.
 * Remaining pins move with the component, preserving their cross-axis spacing. */
export function fittedPlacement(
  start: Point,
  end: Point,
  motion: Point,
  pins: Pin[],
  width: number,
  freeAngle = false,
): LeadPlacement {
  const primary = pins.find((p) => p.dir === 'in') ?? pins[0]
  const anchor = primary ?? { x: -width / 2, y: 0 }
  const target =
    pins.find((p) => p !== primary && p.dir === 'out' && Math.abs(p.x - anchor.x) >= 1) ??
    pins.find((p) => p !== primary && Math.abs(p.x - anchor.x) >= 1)
  const widthAlongAxis = (target?.x ?? (anchor.x > 0 ? -width / 2 : width / 2)) - anchor.x
  const cardinal = leadPlacement(start, end, motion, freeAngle)
  if (freeAngle && target) {
    // Off-center ports need the vector between the actual pins, including their vertical offset.
    const dy = target.y - anchor.y
    const dx = Math.sqrt(Math.max(0, cardinal.leadSpan ** 2 - dy ** 2))
    const x = Math.max(0.3, Math.min(8, dx / Math.abs(widthAlongAxis)))
    const turn = wrapTurn(cardinal.turn - bearing({ x: x * widthAlongAxis, y: dy }))
    return {
      ...sub(start, rotate({ x: x * anchor.x, y: anchor.y }, turn)),
      turn,
      graphic: { x, y: 1, locked: false },
    }
  }
  const turn = ((cardinal.turn + (widthAlongAxis < 0 ? 2 : 0)) % 4) as Part['turn']
  const x = Math.max(0.3, Math.min(8, cardinal.leadSpan / Math.max(1, Math.abs(widthAlongAxis))))
  return {
    ...sub(start, rotate({ x: x * anchor.x, y: anchor.y }, turn)),
    turn,
    graphic: { x, y: 1, locked: false },
  }
}
