import { wirePalette } from './currentAppearance'
import { useBoardWheel } from './boardWheel'
import { rewire, type WireSide } from '../core/rewire'
import { drawDefinition, isDrawBlock } from '../core/drawBlocks'
import { contactPositions, contactSwitches } from '../core/contactSwitch'
import { Overview, overviewHit } from './Overview'
import { Regions } from './Regions'
import { dragSymbol } from '../core/sizing'
import { canExtendPins, changePinLead } from '../core/pinLeads'
import { clickGround, fittedPlacement, leadPlacement, usesExactLeadSpan } from '../core/leadPlacement'
import {
  planPlacement,
  attachPlacement,
  wireHit,
  placementHit,
  type Placement,
} from '../core/wirePlacement'
import { reconcile } from '../core/drawnWire'
import { Overlay, useAnalysis } from './Lab'
import { params, widthOf, specs } from '../core/devices'
import { useState, useMemo, useEffect, type PointerEvent, type MouseEvent, type RefObject } from 'react'
import {
  type Circuit,
  type Lib,
  geometry,
  area,
  reference,
  part,
  partSize,
  pinsFor,
  route,
  wireSegmentKey,
} from '../core/model'
import {
  bearing,
  wrapTurn,
  type View,
  type Point,
  type Size,
  sub,
  unproject,
  bounds,
  snapped,
  midpoint,
} from '../core/geometry'
import { alignPart, alignWire, finishWire, magnetic, connect, type Target } from '../core/magnet'
import { remove, move, expand, modify } from '../core/edit'
import { type Signals } from '../simulation/digital'
import { type Key, type Translate } from '../locales/catalog'
import { RotationHandle, SymbolView, WireView, pathD } from './symbols'
import { Grid, Nav, type Pref } from './base'
export type SegmentTarget = { wire: string; key: string }
export type Tool = 'pan' | 'select' | 'wire' | 'text' | 'region'
type Props = {
  locked?: boolean
  runningIds?: Set<string>
  idleValues?: Signals
  container: RefObject<HTMLDivElement | null>
  size: Size
  view: View
  setView: (v: View) => void
  c: Circuit
  l: Lib
  ids: string[]
  select: (ids: string[]) => void
  edit: (c: Circuit, ids?: string[]) => void
  tool: Tool
  setTool: (t: Tool) => void
  placing?: string
  place: (point: Point, type?: string, placement?: Placement) => void
  notify: (k: Key) => void
  values: Signals
  t: Translate
  pref: Pref
  open: (id: string) => void
  menu: (e: MouseEvent, ids: string[], segment?: SegmentTarget) => void
  load: (file: File) => void
  action: (k: Key) => void
}
type Drag = {
  kind: 'pan' | 'move' | 'box' | 'bend' | 'region' | 'resize' | 'place' | 'rewire' | 'lead' | 'rotate'
  start: Point
  where: Point
  view: View
  ids: string[]
  toggle: boolean

  side?: WireSide
  bend?: number
  id?: string
  lead?: string
  freeAngle?: boolean
  anchor?: Point
}
type Drawing = { a: Target; via: Point[]; held?: Point; direct?: boolean; fromWire?: boolean }
const noPinCurrents: ReadonlyMap<string, number> = new Map()
const toggleSelection = (prev: string[], ids: string[]) => [
  ...prev.filter((id) => !ids.includes(id)),
  ...ids.filter((id) => !prev.includes(id)),
]
export function Board({
  locked,
  runningIds,
  idleValues,
  container,
  size,
  view: v,
  setView,
  c,
  l,
  ids,
  select,
  edit,
  tool,
  setTool,
  placing,
  place,
  notify,
  values,
  t,
  pref,
  open,
  menu,
  load,
  action,
}: Props) {
  const [drag, setDrag] = useState<Drag>(),
    [pointer, point] = useState<Point>(),
    [drawing, draw] = useState<Drawing>(),
    [bypass, setBypass] = useState(false)
  const [angleKey, setAngleKey] = useState(false)
  const [space, hold] = useState(false)
  const g = useMemo(() => geometry(c, l), [c, l])
  const step = pref.snap ? pref.step : 0
  const magnet = (free: boolean) => (free ? 0 : pref.magnet)
  const grid = (p: Point, free: boolean) => snapped(p, free ? 0 : step)
  const supply = placing || (tool === 'text' ? 'text' : undefined)
  const placementLibrary = useMemo(() => {
    if (!supply || !isDrawBlock(supply) || l.has(supply)) return l
    return new Map(l).set(supply, drawDefinition(supply, t))
  }, [l, supply, t])
  const visible = {
    x: v.x - size.w / 2 / v.z,
    y: v.y - size.h / 2 / v.z,
    w: size.w / v.z,
    h: size.h / v.z,
  }
  const wirePoint = (at: Point, free: boolean) => {
    const anchor = drawing && (drawing.via.at(-1) ?? drawing.a.point)
    return anchor ? alignWire(at, grid(at, free), anchor, v.z, magnet(free)) : grid(at, free)
  }
  const partPosition = (at: Point, type: string, free: boolean) =>
    alignPart(
      g,
      type === supply ? placementLibrary : l,
      part(type, at, ''),
      at,
      grid(at, free),
      v.z,
      magnet(free),
    )
  const placement =
    supply && pointer && supply !== 'package' ? partPosition(pointer, supply, bypass) : undefined
  const snapRadius = (free: boolean) => (free ? 0 : Math.min(12, pref.magnet) / v.z)
  const anchorAt = (at: Point, free: boolean) =>
    placementHit(g, at, snapRadius(free))?.at ?? grid(at, free)
  const directional = (at: Point, free: boolean) => {
    if (drag?.kind !== 'place' || !drag.anchor || !supply) return
    const motion = sub(at, drag.start)
    if (Math.hypot(motion.x, motion.y) * v.z <= 5)
      return supply === 'ground' ? clickGround(drag.anchor) : undefined
    const angled = drag.freeAngle || angleKey
    const end = angled ? (placementHit(g, at, snapRadius(free))?.at ?? at) : anchorAt(at, free)
    if (usesExactLeadSpan(supply)) return leadPlacement(drag.anchor, end, motion, angled)
    const p = part(supply, drag.anchor, '')
    const pins = pinsFor(p, placementLibrary)
    return fittedPlacement(drag.anchor, end, motion, pins, partSize(p, placementLibrary, pins).w, angled)
  }
  function placementAt(at: Point, type: string, free: boolean, drop = false) {
    const shape = drop ? undefined : directional(at, free)
    const click = drop || !drag ? at : drag.start
    const original = shape ?? (type === 'ground' ? clickGround(anchorAt(click, free)) : undefined)
    const lib =
      type === supply
        ? placementLibrary
        : isDrawBlock(type) && !l.has(type)
          ? new Map(l).set(type, drawDefinition(type, t))
          : l
    const p = { ...part(type, original ?? partPosition(click, type, free).point, ''), ...original }
    return planPlacement(
      c,
      g,
      lib,
      p,
      click,
      snapRadius(free),
      shape && drag && Math.hypot(at.x - click.x, at.y - click.y) * v.z > 5 ? 'drag' : 'click',
    )
  }
  function put(plan: Placement, type: string) {
    if (plan.blocked) {
      setTool('select')
      return notify('incompatibleWire')
    }
    place(plan.shape, type, plan)
  }
  function dragPreview(at: Point | undefined, free: boolean) {
    if (!drag || !at) return { next: c, guides: [] }
    if (drag.kind === 'rotate' && drag.id) {
      const p = c.parts.find((o) => o.id === drag.id)
      if (!p || Math.hypot(at.x - drag.start.x, at.y - drag.start.y) * v.z < 3)
        return { next: c, guides: [] }
      const base = sub(drag.start, p)
      const turn = wrapTurn(
        Math.hypot(base.x, base.y) * v.z < 4
          ? bearing(sub(at, p))
          : p.turn + bearing(sub(at, p)) - bearing(base),
      )
      return { next: modify(c, [p.id], (o) => ({ ...o, turn })), guides: [] }
    }
    if (drag.kind === 'resize' && drag.id)
      return { next: dragSymbol(c, drag.ids, drag.id, drag.start, at, drag.toggle), guides: [] }
    if (drag.kind === 'lead' && drag.id && drag.lead) {
      const p = c.parts.find((o) => o.id === drag.id)
      const q = p && g.layout(p).find((pin) => pin.id === drag.lead)
      if (!p || !q) return { next: c, guides: [] }
      const next = changePinLead(p, q, sub(at, drag.start), free ? 0 : step)
      return { next: next === p ? c : modify(c, [p.id], () => next), guides: [] }
    }
    if (drag.kind === 'move') {
      const d = sub(at, drag.start)
      if (Math.hypot(d.x, d.y) * v.z <= 2) return { next: c, guides: [] }
      let delta = grid(d, free)
      const anchor = c.parts.find((p) => p.id === drag.id)
      if (anchor) {
        const raw = { x: anchor.x + d.x, y: anchor.y + d.y }
        const aligned = alignPart(
          g,
          l,
          anchor,
          raw,
          {
            x: anchor.x + delta.x,
            y: anchor.y + delta.y,
          },
          v.z,
          magnet(free),
          new Set(drag.ids),
        )
        if (
          drag.ids.length === 1 &&
          anchor.type !== 'junction' &&
          !c.wires.some((w) => w.a.id === anchor.id || w.b.id === anchor.id)
        ) {
          const snap = planPlacement(
            c,
            g,
            l,
            { ...anchor, ...aligned.point },
            raw,
            snapRadius(free),
            'move',
          )
          if (snap.contacts.length && !snap.blocked) {
            const shifted = move(c, drag.ids, sub(snap.shape, anchor))
            return { next: attachPlacement(shifted, l, anchor.id, snap), guides: [], snap }
          }
        }
        delta = sub(aligned.point, anchor)
        return { next: delta.x || delta.y ? move(c, drag.ids, delta) : c, guides: aligned.guides }
      }
      return { next: delta.x || delta.y ? move(c, drag.ids, delta) : c, guides: [] }
    }
    if (drag.kind === 'bend') {
      if (Math.hypot(at.x - drag.start.x, at.y - drag.start.y) * v.z <= 2) return { next: c, guides: [] }
      return {
        guides: [],
        next: modify(
          c,
          [drag.id!],
          (p) => p,
          (w) => {
            const line = g.routes.get(w.id)!
            const index = (drag.bend ?? 0) + 1
            const left = line[index - 1],
              right = line[Math.min(index + 1, line.length - 1)]
            const elbow = alignWire(
              at,
              alignWire(at, grid(at, free), left, v.z, magnet(free)),
              right,
              v.z,
              magnet(free),
            )
            return {
              ...w,
              via:
                line.length === 2
                  ? [elbow]
                  : line.slice(1, -1).map((p, i) => (i === drag.bend ? elbow : p)),
            }
          },
        ),
      }
    }
    return { next: c, guides: [] }
  }
  const {
    next: preview,
    guides,
    snap: moveSnap,
  } = useMemo(
    () => dragPreview(pointer, bypass),
    [c, l, g, drag, pointer, bypass, v.z, step, pref.magnet],
  )
  const temp = useMemo(() => (preview === c ? g : geometry(preview, l)), [preview, c, g, l])
  const analysis = useAnalysis()
  const electricalSample = analysis.mode === 'analog' ? analysis.now?.elec : undefined
  const leadCurrents = useMemo(() => {
    if (!electricalSample) return noPinCurrents
    const out = new Map(electricalSample.pinCurrents)
    const attached = new Map<string, string | null>()
    for (const w of c.wires) {
      for (const pin of [w.a, w.b]) {
        const k = pin.id + '.' + pin.pin
        attached.set(k, attached.has(k) ? null : w.id)
      }
    }
    for (const [pin, wire] of attached) {
      if (wire === null) continue
      const flow = electricalSample.flow.get(wire)
      if (flow == null) out.delete(pin)
      else out.set(pin, flow)
    }
    return out
  }, [c.wires, electricalSample])
  const palette = wirePalette(pref)
  const wirePaint = useMemo(() => {
    const {currentTint, signalTint, voltageTint} = palette
    if(!analysis.locked && !pref.colorVoltage) return undefined
    const volts = analysis.mode === 'analog' ? electricalSample?.nodes : analysis.volts
    return (w: Circuit['wires'][number]) => {
      if (runningIds && !runningIds.has(w.id)) return
      const address = w.a.id + '.' + w.a.pin
      const voltage = volts?.get(address)
      if (pref.colorVoltage && voltage != null) return voltageTint(voltage)
      if (analysis.mode === 'analog') return currentTint(electricalSample?.flow.get(w.id))
      return signalTint(analysis.levels.get(address))
    }
  },[palette,analysis.mode,analysis.locked,analysis.levels,analysis.volts,electricalSample,pref.colorVoltage,runningIds])
  const picked = useMemo(() => new Set(ids), [ids])
  const areaRect =
    drag && pointer && ['box', 'region'].includes(drag.kind) ? bounds([drag.start, pointer]) : null
  const rect = (e: MouseEvent) => {
    const r = container.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const world = (e: MouseEvent) => unproject(rect(e), v, size)
  const hit = (e: MouseEvent) => {
    const el =
      e.type === 'dblclick'
        ? (document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element))
        : (e.target as Element)
    const id =
      el.closest('[data-rotate-handle]')?.getAttribute('data-rotate-handle') ??
      el.closest('[data-id]')?.getAttribute('data-id') ??
      (compact ? overviewHit(temp, world(e), v.z) : undefined)
    const pin = el.closest('[data-pin]')?.getAttribute('data-pin')
    const bend = el.getAttribute('data-bend')
    const side = el.closest('[data-wire-end]')?.getAttribute('data-wire-end') as WireSide | null
    return { id, side: side ?? undefined, end: id && pin ? { id, pin } : undefined, bend: bend === null ? undefined : +bend }
  }
  const hitSegment = (id: string | undefined, at: Point): SegmentTarget | undefined => {
    const line = id ? temp.routes.get(id) : undefined
    if (!id || !line) return
    let best = 6.5 ** 2
    let key: string | undefined
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const length2 = dx * dx + dy * dy
      if (length2 === 0) continue
      const u = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length2))
      const d2 = (at.x - a.x - dx * u) ** 2 + (at.y - a.y - dy * u) ** 2
      if (d2 <= best && (key === undefined || d2 < best)) {
        best = d2
        key = wireSegmentKey(a, b)
      }
    }
    return key === undefined ? undefined : { wire: id, key }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        document.querySelector('dialog')
      )
        return
      if (e.code === 'Space') {
        hold(true)
        e.preventDefault()
      }
      if (e.key === 'Control' || e.key === 'Shift') setAngleKey(true)
      if (e.key === 'Alt') setBypass(true)
      if (e.key === 'Escape') {
        draw(undefined)
        setDrag(undefined)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') hold(false)
      if (e.key === 'Control' || e.key === 'Shift') setAngleKey(e.ctrlKey || e.shiftKey)
      if (e.key === 'Alt') setBypass(false)
    }
    const blur = () => {
      draw(undefined)
      hold(false)
      setAngleKey(false)
      setBypass(false)
      setDrag(undefined)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
  useEffect(() => {
    draw(undefined)
    setDrag(undefined)
  }, [c, tool, placing])
  const near = (p: Point) => magnetic(g, c, p, v.z, pref.magnet)
  const directNear = (p: Point, free: boolean) => magnetic(g, c, p, v.z, free ? 3 : Math.min(8, pref.magnet))
  const directEnd = (p: Point, free: boolean, start?: Target): Target => {
    const pin = directNear(p, free)
    if (pin) return pin
    const anchor = drawing?.via.at(-1) ?? start?.point
    const fallback = grid(p, free)
    const point = anchor ? alignWire(p, fallback, anchor, v.z, free ? 0 : Math.min(8, pref.magnet)) : fallback
    return { point, domain: start?.domain ?? (analysis.mode === 'analog' ? 'analog' : 'digital') }
  }
  const target =
    pointer && (drawing || tool === 'wire')
      ? drawing?.direct || tool === 'wire'
        ? directNear(pointer, bypass)
        : near(pointer)
      : undefined
  const invalidTarget =
    target && drawing && (drawing.a.end || drawing.a.segment) && !reconcile(c, drawing.a, target)
  const [deleting, setDeleting] = useState(false)
  function finish(b: Target, free: boolean) {
    if (!drawing) return
    const first = drawing.a
    const fromBlank = !first.end && !first.segment
    const direct = !!drawing.direct || (!b.end && !b.segment)
    const via = direct ? drawing.via : finishWire(drawing.via, b.point, v.z, magnet(free))
    const next = connect(c, l, fromBlank ? { ...first, domain: b.domain } : first, b, via, direct)
    draw(undefined)
    if (next !== c) edit(next, [])
    else if (first.domain !== b.domain) notify('incompatibleWire')
    if (!drawing.direct || next === c) setTool('select')
  }
  const overLibrary = (e: PointerEvent) => {
    const box = document.querySelector('.library')?.getBoundingClientRect()
    return (
      !!box &&
      box.width > 0 &&
      e.clientX > box.left + 10 &&
      e.clientX < box.right - 10 &&
      e.clientY > box.top + 10 &&
      e.clientY < box.bottom - 10
    )
  }
  useEffect(() => {
    const el = document.querySelector('.library')
    el?.classList.toggle('deleting', !!drag && deleting)
    return () => el?.classList.remove('deleting')
  }, [drag, deleting])
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button === 2) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    e.preventDefault()
    const start = world(e),
      where = rect(e),
      toggle = e.shiftKey || e.ctrlKey || e.metaKey
    point(start)
    setBypass(e.altKey)
    const { id, end, bend, side } = hit(e)
    const w = c.wires.find((k) => k.id === id)
    const begin = (kind: Drag['kind'], sel = ids) => {
      // Virtualized symbols and wires can leave the render tree mid-drag.
      // The canvas remains mounted until the end of the gesture.
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({ kind, start, where, view: v, ids: sel, toggle, id, bend, side })
    }
    if (e.button === 1 || space || tool === 'pan') return begin('pan')
    if (locked && supply) return
    if (supply === 'region') return begin('region')
    if (supply && supply !== 'package' && supply !== 'text') {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({
        kind: 'place',
        start,
        where,
        view: v,
        ids,
        toggle: false,
        freeAngle: e.ctrlKey || e.shiftKey,
        anchor: anchorAt(start, e.altKey),
      })
      return
    }
    if (supply)
      return place(supply === 'package' ? start : partPosition(start, supply, e.altKey).point, supply)
    const lead = (e.target as Element).closest('[data-pin-grip]')?.getAttribute('data-pin-grip')
      ?? (e.shiftKey && end && picked.has(end.id) ? end.pin : undefined)
    if (lead && id && tool === 'select' && !drawing && !locked) {
      const p = c.parts.find((o) => o.id === id)
      if (p && canExtendPins(p) && g.layout(p).some((q) => q.id === lead)) {
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag({ kind: 'lead', start, where, view: v, ids: [id], id, lead, toggle: false })
        return
      }
    }
    if (tool === 'region') return begin('region')
    if (side && w && tool === 'select' && !drawing && !locked) return begin('rewire', [w.id])
    if (id && !drawing && tool === 'select' && (e.target as Element).hasAttribute('data-corner')) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag({ kind: 'resize', start, where, view: v, ids, toggle: e.shiftKey, id })
      return
    }
    if (
      id &&
      !drawing &&
      !locked &&
      tool === 'select' &&
      picked.has(id) &&
      ((e.target as Element).closest('[data-rotate-handle]') ||
        (!end && (e.ctrlKey || e.shiftKey) && c.parts.some((p) => p.id === id && p.type !== 'junction')))
    )
      return begin('rotate', [id])
    if (tool === 'wire') {
      if (locked || e.button !== 0) return
      if (drawing?.direct) {
        if (e.shiftKey) {
          if (drawing.via.length < 1024) draw({ ...drawing, via: [...drawing.via, directEnd(start, e.altKey, drawing.a).point] })
          return
        }
        return finish(directEnd(start, e.altKey, drawing.a), e.altKey)
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      draw({ a: directEnd(start, e.altKey), held: start, via: [], direct: true })
      return
    }
    if (drawing) {
      if (e.shiftKey) {
        if (drawing.via.length < 1024)
          draw({ ...drawing, via: [...drawing.via, wirePoint(start, e.altKey)] })
        return
      }
      return finish(
        near(start) ?? { point: wirePoint(start, e.altKey), domain: drawing.a.domain },
        e.altKey,
      )
    }
    if (!toggle && end && !locked && c.parts.some((p) => p.id === end.id && p.looseEnd)) {
      const wire = c.wires.find((o) => o.a.id === end.id || o.b.id === end.id)
      if (wire) {
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag({
          kind: 'rewire',
          start,
          where,
          view: v,
          ids: [wire.id],
          id: wire.id,
          side: wire.a.id === end.id ? 'a' : 'b',
          toggle: false,
          anchor: start,
        })
        return
      }
    }
    if (!toggle && !locked && (end || !id)) {
      const b = near(start)
      if (b && (end || b.end)) {
        e.currentTarget.setPointerCapture(e.pointerId)
        draw({ a: b, held: start, via: [] })
        return
      }
    }
    if (!id) {
      begin('box')
      if (!toggle) select([])
      return
    }
    if (bend !== undefined) return begin('bend')
    const group = expand(c, [id])
    const next = toggle ? toggleSelection(ids, group) : picked.has(id) ? ids : group
    select(next)
    if (!toggle && w && !locked && next.length === 1) {
      const hit = wireHit(g, start, Math.min(12, pref.magnet) / v.z)
      if (hit && !hit.side && hit.w.id === w.id) {
        e.currentTarget.setPointerCapture(e.pointerId)
        draw({
          a: { point: hit.at, segment: w.id, domain: hit.domain },
          held: start,
          via: [],
          fromWire: true,
        })
      }
    }
    if (!toggle && (!w || next.length > 1)) begin('move', next)
  }
  const rewired = drag?.kind === 'rewire' ? c.wires.find((w) => w.id === drag.id) : undefined
  function rewirePoint(w: NonNullable<typeof rewired>, side: WireSide, at: Point, free: boolean) {
    const from = g.pins.get(w[side].id + '.' + w[side].pin)!
    const target = magnetic(g, c, at, v.z, pref.magnet, undefined, (id) => id !== w.id)
    const resolved = target && reconcile(c, { end: w[side], domain: from.domain ?? 'digital' }, target)
    return {
      point: target ? target.point : grid(at, free),
      target,
      valid: !!resolved,
      base: resolved?.c ?? c,
    }
  }
  function up(e: PointerEvent) {
    const at = world(e)
    if (drawing?.direct && drawing.held) {
      const screen = rect(e)
      if (screen.x < 0 || screen.y < 0 || screen.x > size.w || screen.y > size.h) {
        draw(undefined)
        return
      }
      const d = sub(at, drawing.held)
      if (Math.hypot(d.x, d.y) * v.z > 4) return finish(directEnd(at, e.altKey, drawing.a), e.altKey)
      draw({ ...drawing, held: undefined })
      return
    }
    if (drawing?.held) {
      const d = sub(at, drawing.held),
        b = near(at)
      const screen = rect(e)
      if (screen.x < 0 || screen.y < 0 || screen.x > size.w || screen.y > size.h) return draw(undefined)
      if (Math.hypot(d.x, d.y) * v.z > 4)
        return finish(b ?? { point: wirePoint(at, e.altKey), domain: drawing.a.domain }, e.altKey)
      draw(drawing.fromWire ? undefined : { ...drawing, held: undefined })
    }
    if (!drag) return
    if (drag.kind === 'rewire') {
      const screen = rect(e)
      setDrag(undefined)
      if (
        !rewired ||
        !drag.side ||
        screen.x < 0 ||
        screen.y < 0 ||
        screen.x > size.w ||
        screen.y > size.h
      )
        return
      if (Math.hypot(at.x - drag.start.x, at.y - drag.start.y) * v.z < 4) {
        const a = drag.anchor && near(drag.anchor)
        if (a) draw({ a, via: [] })
        return
      }
      const end = rewirePoint(rewired, drag.side, at, e.altKey)
      if (end.target && !end.valid) return notify('incompatibleWire')
      const next = rewire(
        end.base,
        l,
        end.base === c ? g : geometry(end.base, l),
        rewired.id,
        drag.side,
        end.point,
        end.target?.end ?? (end.target?.segment ? { wire: end.target.segment } : undefined),
      )
      if (next !== end.base) edit(next, [rewired.id])
      return
    }
    if (drag.kind === 'place') {
      setDrag(undefined)
      if (!supply) return
      return put(placementAt(at, supply, e.altKey), supply)
    }
    if (
      drag.kind === 'move' &&
      overLibrary(e) &&
      Math.hypot(e.clientX - drag.where.x, e.clientY - drag.where.y) > 12
    ) {
      edit(remove(c, drag.ids), [])
      setDrag(undefined)
      setDeleting(false)
      return
    }
    setDeleting(false)
    if (drag.kind === 'rotate' && drag.id) {
      const { next } = dragPreview(at, e.altKey)
      if (next !== c) edit(next)
      else if (drag.toggle) select(toggleSelection(ids, [drag.id]))
      else edit(modify(c, [drag.id], (p) => ({ ...p, turn: wrapTurn(p.turn + 1) })))
    } else if (drag.kind === 'lead') {
      const { next } = dragPreview(at, e.altKey)
      if (next !== c) edit(next)
    } else if (drag.kind === 'resize' && drag.id) {
      const result = dragSymbol(c, drag.ids, drag.id, drag.start, at, drag.toggle)
      if (result !== c) edit(result)
    } else if (drag.kind === 'box') {
      const contents = area(g, bounds([drag.start, at]))
      const found = expand(c, contents)
      if (Math.hypot(at.x - drag.start.x, at.y - drag.start.y) * v.z > 3)
        select(drag.toggle ? toggleSelection(drag.ids, found) : found)
    } else if (drag.kind === 'region') {
      const box = bounds([snapped(drag.start, step), snapped(at, step)])
      const p = part('region', midpoint(box), reference(c, 'region'), t('region'))
      if (box.w > 20 && box.h > 20) {
        p.w = Math.min(100000, box.w)
        p.h = Math.min(100000, box.h)
      }
      edit({ ...c, parts: [...c.parts, p] }, [p.id])
      setTool('select')
    } else if (drag.kind === 'move' || drag.kind === 'bend') {
      const { next } = dragPreview(at, e.altKey)
      if (next !== c) edit(next)
      else if (drag.kind === 'move' && drag.id && drag.ids.length === 1) {
        const p = c.parts.find((o) => o.id === drag.id)
        if (p?.type === 'switcher')
          edit(
            modify(c, [p.id], (o) => ({
              ...o,
              params: { ...o.params, closed: 1 - params(o, 'closed') },
            })),
          )
        if (p && contactSwitches.includes(p.type))
          edit(
            modify(c, [p.id], (o) => ({
              ...o,
              params: {
                ...o.params,
                switchPosition: (params(o, 'switchPosition') + 1) % contactPositions(o.type),
              },
            })),
          )
        if (p?.type === 'input' && widthOf(p) === 1)
          edit(modify(c, [p.id], (p) => ({ ...p, level: p.level ? 0 : 1 })))
      }
    }
    setDrag(undefined)
  }
  const handleMove = (e: PointerEvent) => {
    setBypass(e.altKey)
    if (pref.crosshair) {
      const r = rect(e)
      e.currentTarget.parentElement?.style.setProperty('--cursor-x', r.x + 'px')
      e.currentTarget.parentElement?.style.setProperty('--cursor-y', r.y + 'px')
    }
    if (drag?.kind === 'move') setDeleting(overLibrary(e))
    if (drag?.kind === 'pan') {
      const d = sub(rect(e), drag.where)
      setView({ ...drag.view, x: drag.view.x - d.x / v.z, y: drag.view.y - d.y / v.z })
    } else if (drawing || placing || drag || tool === 'wire') point(world(e))
    const pos = world(e),
      out = document.getElementById('coords')
    if (out) out.textContent = 'X  ' + Math.round(pos.x) + '    Y  ' + Math.round(pos.y)
  }
  const transform = `translate(${size.w / 2} ${size.h / 2}) scale(${v.z}) translate(${-v.x} ${-v.y})`
  const nearby = useMemo(() => temp.visible(visible), [temp, visible.x, visible.y, visible.w, visible.h])
  const frame = useMemo(() => {
    if (!drag?.id || nearby.parts.some((p) => p.id === drag.id)) return nearby
    const part = preview.parts.find((p) => p.id === drag.id)
    return part ? { parts: [...nearby.parts, part], wires: nearby.wires } : nearby
  }, [nearby, drag?.id, preview])
  const compact = v.z < 0.18 && frame.parts.length + frame.wires.length >= 300
  const wiredParts = useMemo(() => {
    const degree = new Map<string, number>()
    for (const w of c.wires) {
      degree.set(w.a.id, (degree.get(w.a.id) ?? 0) + 1)
      degree.set(w.b.id, (degree.get(w.b.id) ?? 0) + 1)
    }
    return degree
  }, [c.wires])
  // Mark directly mated pins even when there is no visible wire length.
  const touchingPins = useMemo(() => {
    const pins = new Set<string>()
    for (const w of frame.wires) {
      const line = temp.routes.get(w.id)
      if (!line || line.length !== 2 || Math.hypot(line[0].x - line[1].x, line[0].y - line[1].y) > 1e-7)
        continue
      for (const end of [w.a, w.b]) pins.add(end.id + '.' + end.pin)
    }
    return pins
  }, [temp, frame.wires])
  const renderParts = (region: boolean) =>
    frame.parts
      .filter(
        (p) => (p.type === 'region') === region && (!compact || (picked.size <= 40 && picked.has(p.id))),
      )
      .map((p) => (
        <SymbolView
          key={p.id}
          p={p}
          l={l}
          selected={picked.has(p.id)}
          touchingPins={touchingPins}
          leadHandles={picked.size === 1 && picked.has(p.id) && tool === 'select' && !locked && !drawing && !placing}
          connected={(wiredParts.get(p.id) ?? 0) >= (p.type === 'junction' ? 2 : 1)}
          pinLevels={analysis.mode==='digital' && wirePaint ? analysis.levels : undefined}
          measuredVolts={electricalSample?.readings.get(p.id)?.v}
          pinVolts={pref.colorVoltage ? (analysis.mode==='analog' ? electricalSample?.nodes : analysis.volts) : undefined}
          pinCurrents={analysis.mode === 'analog' ? leadCurrents : undefined}
          strokeFraction={
            p.type === 'solenoid' && !p.impl && electricalSample
              ? (electricalSample.readings.get(p.id)?.displacement ?? 0) / params(p, 'plungerTravel')
              : undefined
          }
          inactive={!!runningIds && !runningIds.has(p.id) && analysis.target?.region !== p.id && !(analysis.target?.region && p.type==='text')}
          values={runningIds && !runningIds.has(p.id) && idleValues ? idleValues : values}
          z={v.z}
          t={t}
        />
      ))
  const from = drawing?.a.point
  const snapPlan = pointer && supply && placement ? placementAt(pointer, supply, bypass) : moveSnap
  const placementShape = snapPlan?.shape
  const ghost =
    supply && placement && !(supply === 'region' && drag)
      ? { ...part(supply, placementShape ?? placement.point, reference(c, supply)), ...placementShape }
      : undefined
  const activeGuides =
    snapPlan?.contacts.length || drag?.kind === 'place' ? [] : (placement?.guides ?? guides)
  const chosenWire =
    !drawing && !supply && !locked && tool === 'select' && ids.length === 1
      ? frame.wires.find((w) => w.id === ids[0])
      : undefined
  const endpointPreview =
    rewired && drag?.side && pointer ? rewirePoint(rewired, drag.side, pointer, bypass) : undefined
  const board = useBoardWheel(v, size, setView, {
    panAll: pref.panWheel,
    sensitivity: pref.sensitivity,
    dragging: !!drag || !!drawing?.held,
    mouseValue: (e) => {
      if (!pref.wheelValues || !e.deltaY || locked) return false
      const el = e.target as Element
      const id = el.closest('[data-id]')?.getAttribute('data-id')
      const p = c.parts.find((part) => part.id === id)
      if (!p) return false
      const spec = specs(p.type)
      const name = ['resistance', 'capacitance', 'inductance', 'dc', 'freq', 'gain'].find((k) => k in spec)
      if (!name) return false
      const old = params(p, name), s = spec[name]
      const delta = (Math.abs(old) || 1) * (e.shiftKey ? 0.01 : 0.1)
      const value = Math.min(s.max, Math.max(s.min, Number((old - Math.sign(e.deltaY) * delta).toPrecision(8))))
      if (value !== old)
        edit(modify(c, [p.id], (part) => ({ ...part, params: { ...part.params, [name]: value } })), [p.id])
      return true
    },
  })
  return (
    <div
      ref={board}
      className={
        'board ' +
        (space || tool === 'pan' ? 'hand' : drawing || placing || tool !== 'select' ? 'drawing' : '')
      }

      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (file) load(file)
        else {
          const type = e.dataTransfer.getData('application/x-ewb')
          if (!locked && type && document.querySelector('[data-kind="' + CSS.escape(type) + '"]'))
            put(placementAt(world(e), type, e.altKey, true), type)
        }
      }}
    >
      {pref.crosshair && <div className="crossHair" />}
      <Grid view={v} size={size} pref={pref} />
      <svg
        width="100%"
        height="100%"
        className="canvas"
        onPointerDown={down}
        onPointerUp={up}
        onPointerMove={handleMove}
        onPointerCancel={() => {
          setDrag(undefined)
          draw(undefined)
          setDeleting(false)
        }}
        onPointerLeave={() => {
          if (!drag) point(undefined)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (drawing || placing) {
            draw(undefined)
            setDrag(undefined)
            setTool('select')
            return
          }
          const target = e.target as Element
          const underHandle = target.closest('[data-wire-end]')
            ? document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest('.wire')).find(Boolean)?.getAttribute('data-id')
            : undefined
          const id = underHandle ?? hit(e).id
          const sel = id && !ids.includes(id) ? expand(c, [id]) : ids
          select(sel)
          menu(e, sel, hitSegment(id, world(e)))
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest('[data-rotate-handle]')) return
          const { id } = hit(e)
          if (!id) return
          if (!c.wires.some((w) => w.id === id)) open(id)
        }}
      >
        <g transform={transform}>
          <Regions
            visible={visible}
            z={v.z}
            active={tool === 'select' && !drawing && !placing && !space && !drag}
          />
          {compact && (
            <Overview runningIds={runningIds} g={temp} frame={frame} paint={wirePaint} picked={picked} />
          )}
          {renderParts(true)}
          {frame.wires
            .filter((w) => !compact || (picked.size <= 40 && picked.has(w.id)))
            .map((w) => (
              <WireView
                key={w.id}
                w={w}
                tint={wirePaint?.(w)}
                coloring={pref.colorVoltage ? 'voltage' : analysis.mode==='digital' ? 'signal':'current'}
                g={temp}
                selected={picked.has(w.id)}
                inactive={!!runningIds && !runningIds.has(w.id)}
                values={runningIds && !runningIds.has(w.id) && idleValues ? idleValues : values}
              />
            ))}
          {renderParts(false)}
          {!locked && tool === 'select' && !supply && !drawing && picked.size === 1 &&
            frame.parts.filter((p) => picked.has(p.id)).map((p) => (
              <RotationHandle key={p.id} p={p} l={l} z={v.z} t={t} />
            ))}
          {chosenWire && (['a', 'b'] as const).map((side) => {
            const points = temp.routes.get(chosenWire.id)
            if (!points || points.length < 2) return null
            const ordered = side === 'a' ? points : [...points].reverse()
            const length = ordered.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - ordered[i].x, p.y - ordered[i].y), 0)
            let remaining = Math.min(13 / v.z, length * .28)
            let handle = ordered[0]
            for (let i = 1; i < ordered.length; i++) {
              const a = ordered[i - 1], b = ordered[i]
              const len = Math.hypot(a.x - b.x, a.y - b.y)
              if (len >= remaining) {
                const fraction = remaining / (len || 1)
                handle = { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction }
                break
              }
              remaining -= len
            }
            return <rect key={side} data-id={chosenWire.id} data-wire-end={side}
              aria-label={t('wireDragEnd')} x={handle.x - 5 / v.z} y={handle.y - 5 / v.z}
              width={10 / v.z} height={10 / v.z} rx={2 / v.z} fill="var(--bg)"
              stroke="var(--blue)" strokeWidth={2 / v.z} style={{ cursor: 'grab' }}>
              <title>{t('wireDragEnd')}</title>
            </rect>
          })}
          {endpointPreview && rewired && drag?.side && (() => {
            const side = drag.side
            const fixed = rewired[side === 'a' ? 'b' : 'a']
            const fixedPoint = g.pins.get(fixed.id + '.' + fixed.pin)!
            const { point, target, valid } = endpointPreview
            const first = side === 'a' ? point : fixedPoint, last = side === 'a' ? fixedPoint : point
            const line = rewired.drawn ? [first, ...rewired.via, last] : route(first, last, rewired.via)
            const color = target ? (valid ? 'var(--green)' : 'var(--warn)') : 'var(--blue)'
            return <g pointerEvents="none"><path d={pathD(line)} fill="none" stroke={color}
              strokeWidth={2.8 / v.z} strokeDasharray={`${6 / v.z} ${4 / v.z}`} />
              <circle cx={point.x} cy={point.y} r={7 / v.z} stroke={color} fill="var(--bg)" strokeWidth={2 / v.z} /></g>
          })()}
          <Overlay g={temp} c={frame} />
          {locked && electricalSample && frame.parts.map((p) => {
            if (p.type !== 'junction' || p.looseEnd || (wiredParts.get(p.id) ?? 0) < 2) return null
            const pin = temp.pins.get(p.id + '.J')
            return pin && <circle key={p.id} cx={pin.x} cy={pin.y} r={5}
              fill="#ffffff" stroke="#555e68" strokeWidth={1.15} pointerEvents="none" />
          })}
          {activeGuides.map(({ axis, at, from, to }) => {
            const lo = Math.min(from, to) - 12 / v.z
            const hi = Math.max(from, to) + 12 / v.z
            return (
              <line
                key={axis}
                data-align-guide={axis}
                x1={axis === 'x' ? at : lo}
                x2={axis === 'x' ? at : hi}
                y1={axis === 'y' ? at : lo}
                y2={axis === 'y' ? at : hi}
                stroke="var(--blue)"
                strokeOpacity=".8"
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )
          })}
          {areaRect && (
            <rect
              x={areaRect.x}
              y={areaRect.y}
              width={areaRect.w}
              height={areaRect.h}
              fill="var(--blue)"
              fillOpacity=".09"
              stroke="var(--blue)"
              strokeWidth={1.2 / v.z}
            />
          )}
          {drawing && from && pointer && (
            <path
              d={pathD(
                drawing.direct
                  ? [from, ...drawing.via, directEnd(pointer, bypass, drawing.a).point]
                  : route(from, target?.point ?? wirePoint(pointer, bypass),
                      target ? finishWire(drawing.via, target.point, v.z, magnet(bypass)) : drawing.via),

              )}
              className="wire-preview"
              stroke="var(--blue)"
              fill="none"
              strokeDasharray={drawing.direct ? undefined : "6 4"}
              vectorEffect="non-scaling-stroke"
              strokeWidth={2.4}
              pointerEvents="none"
            />
          )}
          {target && (
            <circle
              className="magnetic"
              cx={target.point.x}
              cy={target.point.y}
              r={10 / v.z}
              stroke={invalidTarget ? 'var(--warn)' : 'var(--green)'}
              strokeWidth={2 / v.z}
              fill={invalidTarget ? 'var(--warn)' : 'var(--green)'}
              fillOpacity={0.19}
              pointerEvents="none"
            />
          )}
          {snapPlan?.contacts.map((h) => (
            <circle
              key={h.pin}
              data-placement-contact={h.pin}
              cx={h.at.x}
              cy={h.at.y}
              r={10 / v.z}
              stroke={snapPlan.blocked ? 'var(--warn)' : 'var(--green)'}
              strokeWidth={2.4 / v.z}
              fill="none"
              pointerEvents="none"
            />
          ))}
          {ghost && (
            <g opacity=".6" pointerEvents="none">
              <SymbolView
                p={ghost}
                connected={false}
                l={placementLibrary}
                z={v.z}
                t={t}
                selected={false}
                values={new Map()}
                preview
              />
            </g>
          )}
        </g>
      </svg>
      {drag?.kind === 'rotate' ? (
        <div className="hint">
          {+((preview.parts.find((o) => o.id === drag.id)?.turn ?? 0) * 90).toFixed(1)}°
        </div>
      ) : (
        (placing || drawing || tool === 'wire') && (
          <div className="hint">
            {placing && !['package', 'region', 'text'].includes(placing)
              ? drag?.kind === 'place' && placementShape
                ? +(placementShape.turn * 90).toFixed(1) + '°'
                : t('placeAngle')
              : t(placing ? 'loading' : 'wireHelp')}
          </div>
        )
      )}
      <Nav
        view={v}
        set={setView}
        size={size}
        t={t}
        fit={() => action('fit')}
        selection={ids.length ? () => action('fitSelection') : undefined}
      />
    </div>
  )
}
