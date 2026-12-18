import { useMemo, useState, type PointerEvent } from 'react'
import { type Sheet, geometry } from '../core/model'
import { type Box, type Point, intersects, add, sub } from '../core/geometry'
import { frameBox, host, onCanvas, origin, relocate, world } from '../core/spatial'
import { useWorkspace } from './Workspace'
import { SymbolView, pathD } from './symbols'
import { ArrowUpLeft, PanelTopOpen, Move } from 'lucide-react'
import { Button } from './base'
const blank = new Map()
function Preview({ s, z, visible }: { s: Sheet; z: number; visible: Box }) {
  const { l, t } = useWorkspace()
  const c = s.circuit
  const g = useMemo(() => geometry(c, l), [c, l])
  const small = z < 0.12 || c.parts.length > 600
  const { parts, wires } = g.visible(visible)
  return (
    <g opacity=".45" pointerEvents="none">
      <path
        d={wires.map((w) => pathD(g.routes.get(w.id)!)).join('')}
        stroke="var(--muted)"
        strokeWidth={1.6}
        fill="none"
      />
      {small ? (
        <path
          fill="var(--muted)"
          d={parts
            .map((p) => {
              const b = g.boxes.get(p.id)!
              return 'M' + b.x + ' ' + b.y + 'h' + b.w + 'v' + b.h + 'h-' + b.w + 'Z'
            })
            .join('')}
        />
      ) : (
        parts.map((p) => (
          <SymbolView preview key={p.id} p={p} t={t} selected={false} values={blank} l={l} z={z} />
        ))
      )}
    </g>
  )
}
type Drag = { id: string; at: Point; d: Point }
export function Regions({ visible, z, active }: { visible: Box; z: number; active: boolean }) {
  const { doc, tab, t, l, go, commit } = useWorkspace()
  const [drag, move] = useState<Drag>()
  const entries = onCanvas(doc, tab)
  if (entries.length < 2 && !tab.placement) return null
  return (
    <g className="regionFrames" data-world-x={world(tab).x} data-world-y={world(tab).y}>
      {entries.map((s) => {
        const selected = s === tab
        if (selected && !s.placement) return null
        const box = frameBox(s, l, tab)
        const inMotion = drag?.id === s.id
        if (!inMotion && !intersects(visible, box)) return null
        const delta = inMotion ? drag.d : { x: 0, y: 0 }
        const position = add(sub(origin(s), origin(tab)), delta)
        const header = Math.max(29, Math.min(150, 26 / z))
        const change = (e: PointerEvent) => ({
          x: (e.clientX - drag!.at.x) / z,
          y: (e.clientY - drag!.at.y) / z,
        })
        return (
          <g key={s.id} data-region={s.id} className={selected ? 'focusedRegion' : ''}>
            {!selected && (
              <g transform={'translate(' + position.x + ' ' + position.y + ')'}>
                <Preview s={s} z={z} visible={{ ...visible, ...sub(visible, position) }} />
              </g>
            )}
            <g
              transform={'translate(' + (box.x + delta.x) + ' ' + (box.y + delta.y) + ')'}
              color={selected ? 'var(--blue)' : 'var(--muted)'}
              pointerEvents={active ? 'auto' : 'none'}
            >
              <rect
                width={box.w}
                height={box.h}
                fill="none"
                rx={12}
                stroke="currentColor"
                strokeDasharray={selected ? '' : '8 5'}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              <g
                className="regionTitle"
                style={{ cursor: !selected && s.placement ? 'grab' : 'pointer' }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  if (!selected) go(s)
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || !active) return
                  e.stopPropagation()
                  if (!selected && s.placement) {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    move({ id: s.id, at: { x: e.clientX, y: e.clientY }, d: { x: 0, y: 0 } })
                  }
                }}
                onPointerMove={(e) => {
                  if (inMotion) {
                    e.stopPropagation()
                    move({ ...drag, d: change(e) })
                  }
                }}
                onPointerUp={(e) => {
                  e.stopPropagation()
                  if (inMotion) {
                    const d = change(e)
                    move(undefined)
                    if (Math.hypot(d.x, d.y) * z >= 3) commit(relocate(doc, s.id, add(origin(s), d)))
                  }
                }}
                onPointerCancel={() => move(undefined)}
              >
                <title>{t('newRegionHint')}</title>
                <rect
                  width={box.w}
                  height={header}
                  rx={7}
                  fill="var(--bg)"
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                />
                {!selected && s.placement && (
                  <Move x={8} y={header * 0.2} width={header * 0.55} height={header * 0.55} />
                )}
                <text
                  fill="currentColor"
                  x={header + 6}
                  y={header * 0.68}
                  fontWeight={650}
                  fontSize={Math.min(header * 0.58, (box.w / Math.max(s.name.length, 4)) * 1.3)}
                >
                  {s.name.slice(0, 42)}
                </text>
              </g>
            </g>
          </g>
        )
      })}
    </g>
  )
}
export function RegionTools() {
  const { doc, tab, go, commit, t, action } = useWorkspace()
  const list = onCanvas(doc, tab)
  if (!tab.placement && list.length === 1) return null
  return (
    <details className="modelFields regionList" open={!!tab.placement}>
      <summary>
        {t('canvasRegion')} · {list.length}
      </summary>
      <p>{t('newRegionHint')}</p>
      {list.map((o) => (
        <div className="row" key={o.id}>
          <button className="secondary" disabled={o === tab} data-goto={o.id} onClick={() => go(o)}>
            {o.name}
          </button>
          {o === tab ? (
            <Button title={t('renameSheet')} onClick={() => action('renameSheet')}>
              ✎
            </Button>
          ) : (
            <Button title={t('internals')} onClick={() => go(o)}>
              <ArrowUpLeft />
            </Button>
          )}
        </div>
      ))}
      <button className="secondary" onClick={() => action('regionFit')}>
        {t('regionFit')}
      </button>
      {tab.placement && (
        <>
          <div className="row">
            {(['x', 'y'] as const).map((k) => (
              <label key={k}>
                {k.toUpperCase()}
                <input
                  aria-label={'Δ' + k}
                  type="number"
                  defaultValue={tab.placement![k]}
                  key={tab.id + tab.placement![k]}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                  onBlur={(e) => {
                    const v = e.target.valueAsNumber
                    if (Number.isFinite(v) && Math.abs(v) <= 1e12 && v !== tab.placement![k])
                      commit(relocate(doc, tab.id, { ...origin(tab), [k]: v }))
                    else e.target.value = String(tab.placement![k])
                  }}
                />
              </label>
            ))}
          </div>
          <button className="secondary" onClick={() => commit(relocate(doc, tab.id))}>
            <PanelTopOpen />
            {t('toTab')}
          </button>
          <button className="secondary" onClick={() => action('removeSheet')}>
            {t('removeSheet')}
          </button>
        </>
      )}
    </details>
  )
}
export function regionTarget(s: Sheet, tab: Sheet) {
  return s.id === host(tab)
}
