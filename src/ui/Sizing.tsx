import { Appearance } from './Appearance'
import { partSize } from '../core/model'
import { scalable, scaleOf, scaleSymbols } from '../core/sizing'
import { useAnalysis } from './Lab'
import { NumberField } from './Models'

export function Sizing() {
  const { c, ids, t, l, patch } = useAnalysis()
  const picked = new Set(ids),
    ps = c.parts.filter((p) => picked.has(p.id) && scalable(p)),
    p = ps[0]
  if (!p) return null
  const g = scaleOf(p),
    size = partSize(p, l),
    locked = g.locked
  const apply = (axis: 'x' | 'y', v: number) =>
    patch({
      circuit: scaleSymbols(c, ids, (o) => {
        if (!locked) return { ...o, [axis]: v, locked }
        const r = Math.min(8 / Math.max(o.x, o.y), Math.max(0.3 / Math.min(o.x, o.y), v / o[axis]))
        return { x: Math.max(0.3, Math.min(8, o.x * r)), y: Math.max(0.3, Math.min(8, o.y * r)), locked }
      }),
    })
  return (
    <details className="modelFields sizing">
      <summary>
        {t('symbolSize')} · {+(g.x * 100).toFixed(1)}% × {+(g.y * 100).toFixed(1)}%
      </summary>
      <Appearance parts={ps} />
      {ps.length > 1 && <p>{t('bulkSize')}</p>}
      <label className="check">
        <input
          type="checkbox"
          checked={locked}
          onChange={() => patch({ circuit: scaleSymbols(c, ids, (o) => ({ ...o, locked: !locked })) })}
        />
        {t('keepRatio')}
      </label>
      {(['x', 'y'] as const).map((k) => (
        <NumberField
          key={k}
          label={t(k === 'x' ? 'scaleX' : 'scaleY')}
          unit="%"
          min={30}
          max={800}
          value={g[k] * 100}
          set={(v) => apply(k, v / 100)}
        />
      ))}
      {ps.length === 1 &&
        (['x', 'y'] as const).map((k) => {
          const dim = k === 'x' ? size.w : size.h
          return (
            <NumberField
              key={k}
              label={t(k === 'x' ? 'symbolWidth' : 'symbolHeight')}
              min={dim * 0.3}
              max={dim * 8}
              value={g[k] * dim}
              set={(v) => apply(k, v / dim)}
            />
          )
        })}
      <p>{t('sizeHelp')}</p>
      <button
        className="secondary"
        onClick={() => patch({ circuit: scaleSymbols(c, ids, () => undefined) })}
      >
        {t('resetSymbol')}
      </button>
    </details>
  )
}
