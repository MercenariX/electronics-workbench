import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { key, pinsFor, transform, type Geometry, type Circuit, type Lib } from '../core/model'
import { pathD } from './symbols'
import { hasResolvedCurrent } from './currentAppearance'

// Screen markers encode direction and relative magnitude. Their speed is a
// display scale, independent of the solver clock and of electron drift speed.
export function dotRate(amps?: number) {
  if (!hasResolvedCurrent(amps)) return 0
  return Math.sign(amps) * (6 + 72 * Math.asinh(Math.abs(amps) / 0.004))
}
const spacing = 26
export function markers(id: string, d: string, rate: number, amps?: number) {
  if (!rate) return null
  return (
    <path
      key={id}
      data-flow={amps === undefined ? undefined : id}
      data-signal={amps === undefined ? id : undefined}
      data-amps={amps}
      data-rate={rate}
      d={d}
      fill="none"
      stroke="#ffdf43"
      strokeWidth={5.4}
      vectorEffect="non-scaling-stroke"
      strokeLinecap="round"
      strokeDasharray={'0.3 ' + (spacing - 0.3)}
    />
  )
}

// One animation loop per visible simulation. Keep phase across snapshots,
// changes of direction, and pauses. No React render is needed on each frame.
export function Motion({
  playing,
  multiplier,
  children,
}: {
  playing: boolean
  multiplier: number
  children: ReactNode
}) {
  const group = useRef<SVGGElement>(null)
  const phases = useRef(new Map<string, number>())
  const dots = useRef<{ id: string; node: SVGPathElement; rate: number }[]>([])
  useLayoutEffect(() => {
    dots.current = Array.from(
      group.current!.querySelectorAll<SVGPathElement>('path[data-rate]'),
      (node) => {
        const id = node.dataset.flow ?? node.dataset.signal!
        node.style.strokeDashoffset = String(-(phases.current.get(id) ?? 0))
        return { id, node, rate: Number(node.dataset.rate) }
      },
    )
  })
  useLayoutEffect(() => {
    if (!playing || !multiplier) return
    let stamp = performance.now(),
      handle = 0
    function step(t: number) {
      const dt = Math.min(0.05, Math.max(0, (t - stamp) / 1000))
      stamp = t
      for (const { id, node, rate } of dots.current) {
        // Stay below half a marker interval so fast motion cannot appear reversed.
        const limit = spacing * 0.42
        const dx = limit * Math.tanh((rate * multiplier * dt) / limit)
        const next = ((phases.current.get(id) ?? 0) + dx) % spacing
        phases.current.set(id, next)
        node.style.strokeDashoffset = String(-next)
      }
      handle = requestAnimationFrame(step)
    }
    handle = requestAnimationFrame(step)
    return () => cancelAnimationFrame(handle)
  }, [playing, multiplier])
  return (
    <g
      ref={group}
      pointerEvents="none"
      stroke="none"
      data-animation={playing ? 'running' : 'paused'}
      data-motion={multiplier}
    >
      {children}
    </g>
  )
}

type View = { g: Geometry; c: Circuit; l: Lib }
export function LeadMarkers({
  g,
  c,
  l,
  amps,
  signals,
}: { amps?: Map<string, number>; signals?: Set<string> } & View) {
  return c.parts.map(
    (p) =>
      p.pinLeads &&
      pinsFor(p, l).map((pin) => {
        if (!p.pinLeads?.[pin.id]) return null
        const id = p.id + '.' + pin.id
        const tip = g.pins.get(id)
        if (!tip) return null
        // Stamped current is signed into the device, so orient from tip to body.
        const i = amps?.get(id)
        const speed = signals?.has(id) ? (pin.dir === 'out' ? -86 : 86) : dotRate(i)
        return markers('lead:' + id, pathD([tip, transform(p, pin)]), speed, i)
      }),
  )
}

export function SignalLayer({
  g,
  c,
  l,
  paths,
  playing,
  speed,
}: View & {
  paths: Map<string, number>
  playing: boolean
  speed: number
}) {
  const pins = new Set<string>()
  const traces = c.wires.map((w) => {
    const direction = paths.get(w.id)
    const route = g.routes.get(w.id)
    if (!direction || !route) return null
    pins.add(key(w.a))
    pins.add(key(w.b))
    return markers(w.id, pathD(route), direction * 86)
  })
  return (
    <Motion playing={playing} multiplier={speed}>
      {traces}
      <LeadMarkers c={c} g={g} l={l} signals={pins} />
    </Motion>
  )
}
