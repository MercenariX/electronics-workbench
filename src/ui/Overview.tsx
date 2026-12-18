import { useMemo } from 'react'
import { type Geometry, type Circuit } from '../core/model'
import { type Point } from '../core/geometry'
import { pathD } from './symbols'
import { neutralCurrent } from './currentAppearance'

// Only drawing changes at small on-screen sizes. All hit tests stay in
// schematic coordinates, and remain independent of the simulation state.
export function overviewHit(g: Geometry, p: Point, z: number) {
  const tolerance = Math.max(6.5, 0.9 / z)
  const { parts, wires } = g.visible({
    x: p.x - tolerance,
    y: p.y - tolerance,
    w: 2 * tolerance,
    h: 2 * tolerance,
  })
  let region: string | undefined
  for (let i = parts.length - 1; i >= 0; i--) {
    const o = parts[i],
      b = g.boxes.get(o.id)!
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      if (o.type !== 'region') return o.id
      region ??= o.id
    }
  }
  let hit: string | undefined,
    best = tolerance ** 2
  for (const w of wires) {
    const route = g.routes.get(w.id)!
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i],
        dx = b.x - a.x,
        dy = b.y - a.y
      const f = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      )
      const distance = (p.x - a.x - f * dx) ** 2 + (p.y - a.y - f * dy) ** 2
      if (distance <= best) {
        hit = w.id
        best = distance
      }
    }
  }
  return hit ?? region
}
export function Overview({
  runningIds,
  paint,
  g,
  frame,
  picked,
}: {
  g: Geometry
  runningIds?: Set<string>
  frame: Circuit
  paint?: (w:Circuit['wires'][number]) => string|undefined
  picked: Set<string>
}) {
  const paths = useMemo(() => {
    const groups = () => new Map<string, string[]>()
    const regions = groups(),
      wires = groups(),
      parts = groups()
    const add = (group: Map<string, string[]>, color: string, d: string) => {
      const items = group.get(color)
      if (items) items.push(d)
      else group.set(color, [d])
    }
    for (const w of frame.wires) {
      const d = pathD(g.routes.get(w.id)!)
      add(wires, runningIds && !runningIds.has(w.id) ? 'var(--line)' : (paint?.(w) ?? w.color ?? neutralCurrent), d)
    }
    for (const p of frame.parts) {
      const b = g.boxes.get(p.id)!
      const d = 'M' + b.x + ' ' + b.y + 'h' + b.w + 'v' + b.h + 'h-' + b.w + 'Z'
      const io = ['high', 'low', 'clock', 'input', 'output'].includes(p.type)
      add(
        p.type === 'region' ? regions : parts,
        runningIds && !runningIds.has(p.id)
          ? 'var(--line)'
          : (p.color ?? (io ? neutralCurrent : 'var(--symbol)')),
        d,
      )
    }
    const emit = (items: Map<string, string[]>, fill: boolean, width: number) =>
      [...items].map(([color, commands]) => (
        <path
          key={color}
          d={commands.join('')}
          fill={fill ? color : 'none'}
          stroke={fill ? 'none' : color}
          strokeWidth={width}
          vectorEffect="non-scaling-stroke"
        />
      ))
    return (
      <>
        <g opacity=".13">{emit(regions, true, 0)}</g>
        <g>{emit(wires, false, 0.72)}</g>
        <g opacity=".88">{emit(parts, true, 0)}</g>
      </>
    )
  }, [frame, g, runningIds, paint])
  const highlighted = useMemo(() => {
    if (picked.size <= 40) return null
    const commands: string[] = []
    for (const p of frame.parts)
      if (picked.has(p.id)) {
        const b = g.boxes.get(p.id)!
        commands.push('M' + b.x + ' ' + b.y + 'h' + b.w + 'v' + b.h + 'h-' + b.w + 'Z')
      }
    for (const w of frame.wires) if (picked.has(w.id)) commands.push(pathD(g.routes.get(w.id)!))
    return (
      <path
        fill="none"
        stroke="var(--blue)"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        d={commands.join('')}
      />
    )
  }, [g, frame, picked])
  return (
    <g
      pointerEvents="none"
      data-visible-parts={frame.parts.length}
      data-visible-wires={frame.wires.length}
    >
      {paths}
      {highlighted}
    </g>
  )
}
