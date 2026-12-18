import { useRef, useState } from 'react'
import { type Port } from '../core/model'
import {
  defaultSymbol,
  edges,
  pinPlacement,
  symbolGeometry,
  type SymbolSpec,
  type Edge,
} from '../core/symbol'
import type { Translate, Key } from '../locales/catalog'
import { CustomSymbol } from './CustomSymbol'
import { NumberField } from './Models'

export function SymbolEditor({
  symbol,
  set,
  ports,
  image,
  name,
  color,
  t,
}: {
  symbol?: SymbolSpec
  set: (spec?: SymbolSpec) => void
  ports: Port[]
  image?: string
  name: string
  color?: string
  t: Translate
}) {
  const [active, choose] = useState('')
  const [tab, page] = useState<'boxSymbol' | 'icon' | 'pinRegion' | 'pinPosition'>('boxSymbol')
  const drag = useRef<string>('')
  const spec = symbol ?? defaultSymbol()
  const { w, h, pins, valid } = symbolGeometry(spec, ports)
  const q = pins.find((q) => q.id === active) ?? pins[0]
  const override = q && Object.hasOwn(spec.pins, q.id)
  const change = (v: Partial<SymbolSpec>) => set({ ...spec, ...v })
  const edgeSelect = (value: Edge, onChange: (edge: Edge) => void, label: string) => (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Edge)}>
        {edges.map((edge) => (
          <option key={edge} value={edge}>
            {t(edge)}
          </option>
        ))}
      </select>
    </label>
  )
  const check = (label: Key, on: boolean, set: (v: boolean) => void) => (
    <label className="check">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      {t(label)}
    </label>
  )
  const number = (
    k: 'width' | 'height' | 'pitch' | 'imageWidth' | 'imageHeight' | 'alignX' | 'alignY',
    label: Key,
    min = 0,
    max = 100,
    unit = '%',
  ) => (
    <NumberField
      label={t(label)}
      value={spec[k]}
      unit={unit}
      min={min}
      max={max}
      set={(v) => change({ [k]: v })}
    />
  )
  function move(id: string, edge: Edge, at: number) {
    change({ pins: { ...spec.pins, [id]: { edge, at } } })
  }
  return (
    <details className="modelFields symbolEditor" key={image ? 'image' : 'none'} open={!!image}>
      <summary>{t('symbolEditor')}</summary>
      {!spec.artwork && check('symbolCustomize', !!symbol, (next) => set(next ? defaultSymbol() : undefined))}
      {symbol && (
        <div className="symbolTools">
          <div>
            <div className="symbolStage">
              <svg
                viewBox={[-w / 2 - 20, -h / 2 - 20, w + 40, h + 40].join(' ')}
                color={color || 'var(--symbol)'}
                fill="currentColor"
                fontWeight={600}
                textAnchor="middle"
                onPointerMove={(e) => {
                  const id = drag.current,
                    m = e.currentTarget.getScreenCTM()
                  if (!id || !m || spec.artwork) return
                  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
                  const { edge, at } = pinPlacement(p.x, p.y, w, h)
                  move(id, edge, at)
                }}
                onLostPointerCapture={() => {
                  drag.current = ''
                }}
              >
                <CustomSymbol name={name || t('name')} ports={ports} symbol={spec} image={image} color={color} />
                {pins.map((p) => (
                  <circle
                    key={p.id}
                    data-pin-demo={p.id}
                    cx={p.x}
                    cy={p.y}
                    r={p === q ? 5.5 : 4.3}
                    stroke="var(--blue)"
                    strokeWidth={2}
                    fill={p === q ? 'var(--blue)' : 'var(--paper)'}
                    onPointerDown={(e) => {
                      if (spec.artwork) return
                      e.preventDefault()
                      drag.current = p.id
                      choose(p.id)
                      page('pinPosition')
                      e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId)
                    }}
                  >
                    <title>{p.name}</title>
                  </circle>
                ))}
              </svg>
            </div>
            <div className="row">
              <small>
                {spec.artwork?.w ?? +w.toFixed(2)} × {spec.artwork?.h ?? +h.toFixed(2)} px
              </small>
              <span className="grow" />
              {!spec.artwork && (
                <button className="linkRow" onClick={() => set(defaultSymbol())}>
                  {t('symbolReset')}
                </button>
              )}
            </div>
            {!spec.artwork && <p>{t('pinDragHint')}</p>}
          </div>
          {spec.artwork ? (
            <div className="symbolInputs">{check('showPinNames', spec.labels, (v) => change({ labels: v }))}</div>
          ) : <div className="symbolInputs">
            <div className="editorTabs">
              {(
                ['boxSymbol', ...(image ? ['icon'] : []), 'pinRegion', 'pinPosition'] as (typeof tab)[]
              ).map((key) => (
                <button
                  key={key}
                  data-symbol-tab={key}
                  aria-pressed={tab === key}
                  onClick={() => page(key)}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            {(tab === 'boxSymbol' || (!image && tab === 'icon')) && (
              <>
                {number('width', 'symbolWidth', 100, 4000, 'px')}
                {number('height', 'symbolHeight', 80, 4000, 'px')}
                {check('symbolExpand', spec.expand, (v) => change({ expand: v }))}
                {spec.expand && number('pitch', 'symbolPitch', 16, 80, 'px')}
                {check('showSymbolName', spec.showName, (v) => change({ showName: v }))}
                {check('showPinNames', spec.labels, (v) => change({ labels: v }))}
              </>
            )}
            {tab === 'icon' && image && (
              <>
                {number('imageWidth', 'imageWidth', 5)}
                {number('imageHeight', 'imageHeight', 5)}
                {check('imageAspect', spec.aspect, (v) => change({ aspect: v }))}
                {number('alignX', 'imageAlignX')}
                {number('alignY', 'imageAlignY')}
              </>
            )}
            {tab === 'pinRegion' &&
              (['in', 'out'] as const).map((dir) => {
                const lane = spec[dir]
                const update = (v: Partial<typeof lane>) => change({ [dir]: { ...lane, ...v } })
                return (
                  <div className="laneFields" key={dir}>
                    {edgeSelect(
                      lane.edge,
                      (edge) => update({ edge }),
                      t(dir === 'in' ? 'input' : 'output'),
                    )}
                    <div className="row">
                      {(['start', 'end'] as const).map((k) => (
                        <NumberField
                          key={k}
                          label={t(k === 'start' ? 'laneStart' : 'laneEnd')}
                          min={0}
                          max={100}
                          value={lane[k]}
                          set={(v) => update({ [k]: v })}
                          unit="%"
                        />
                      ))}
                    </div>
                  </div>
                )
              })}
            {tab === 'pinPosition' &&
              (q ? (
                <>
                  <label>
                    {t('pinPosition')}
                    <select data-select-pin="" value={q.id} onChange={(e) => choose(e.target.value)}>
                      {pins.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {check('autoPin', !override, (on) => {
                    if (on) {
                      const next = { ...spec.pins }
                      delete next[q.id]
                      change({ pins: next })
                    } else move(q.id, q.edge, q.at)
                  })}
                  {edgeSelect(q.edge, (edge) => move(q.id, edge, q.at), t('symbolEdge'))}
                  <NumberField
                    label={t('symbolPosition')}
                    min={0}
                    max={100}
                    unit="%"
                    value={q.at}
                    set={(v) => move(q.id, q.edge, v)}
                  />
                  <input
                    type="range"
                    aria-label={t('symbolPosition') + ' %'}
                    min={0}
                    max={100}
                    step={0.5}
                    value={q.at}
                    onChange={(e) => move(q.id, q.edge, +e.target.value)}
                  />
                </>
              ) : (
                <p>{t('noPorts')}</p>
              ))}
          </div>}
        </div>
      )}
      {symbol && !valid && (
        <p role="alert" className="warn">
          {t('badSymbol')}
        </p>
      )}
    </details>
  )
}
