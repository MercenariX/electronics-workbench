import { SymbolArtwork } from './SymbolArtwork'
import { type Port } from '../core/model'
import { type SymbolSpec, opposite, vertical, pngSize, symbolGeometry, artworkLead } from '../core/symbol'
const trim = (s: string, n: number) => (s.length <= n ? s : s.slice(0, Math.max(1, n - 1)) + '…')

export function CustomSymbol({
  symbol,
  ports,
  name,
  image,
  color,
  flip = false,
  selected = false,
  detail = true,
}: {
  symbol: SymbolSpec
  ports: Port[]
  name: string
  image?: string
  color?: string
  flip?: boolean
  selected?: boolean
  detail?: boolean
}) {
  const { box, pins, has } = symbolGeometry(symbol, ports)
  if (symbol.artwork) {
    const { w, h } = symbol.artwork
    return (
      <g data-custom-symbol="" data-artwork-body="">
        {image && <SymbolArtwork href={image} color={color} x={-w / 2} y={-h / 2} width={w} height={h} preserveAspectRatio="none" />}
        {pins.map((p) => {
          const x = flip ? -p.x : p.x
          const toward = x > 0 ? -1 : 1
          return (
            <g key={p.id}>
              <path data-artwork-lead={p.id} d={`M${x} ${p.y}h${toward * artworkLead}`} stroke="currentColor" strokeWidth={2.3} />
              {detail && symbol.labels && (
                <text data-port-label={p.id} x={x + toward * artworkLead} y={p.y - 5}
                  fontSize={11} textAnchor={x > 0 ? 'start' : 'end'}>
                  {p.name}
                </text>
              )}
            </g>
          )
        })}
      </g>
    )
  }
  const x = flip ? -box.x - box.w : box.x,
    y = box.y
  const sign = flip ? -1 : 1
  const side = (side: (typeof pins)[number]['edge']) => has(side) && symbol.labels
  const marginH = Math.min(42, 0.29 * box.w),
    marginV = Math.min(38, 0.24 * box.h)
  const left = side(flip ? 'rightEdge' : 'leftEdge') ? marginH : 6
  const right = side(flip ? 'leftEdge' : 'rightEdge') ? marginH : 6
  const top = side('topEdge') ? marginV : 4,
    bottom = side('bottomEdge') ? marginV : 4
  const head = symbol.showName ? 18 : 0
  const width = box.w - left - right,
    height = Math.max(2, box.h - top - bottom - head)
  let iw = (width * symbol.imageWidth) / 100,
    ih = (height * symbol.imageHeight) / 100
  if (image && symbol.aspect) {
    const d = pngSize(image),
      ratio = Math.min(iw / d.w, ih / d.h)
    iw = ratio * d.w
    ih = ratio * d.h
  }
  const align = (area: number, size: number, percent: number) => ((area - size) * percent) / 100
  const labelWidth = (v: number) => Math.max(2, Math.floor((v - 6) / 6))
  return (
    <g data-custom-symbol="">
      <rect
        x={x}
        y={y}
        rx={7}
        width={box.w}
        height={box.h}
        stroke="currentColor"
        strokeWidth={2.3}
        fill={selected ? 'var(--tint)' : 'var(--bg)'}
      />
      {detail && symbol.showName && (
        <text fontSize={13} x={x + box.w / 2} y={y + top + 13}>
          {trim(name, Math.floor((box.w - 10) / 7.5))}
        </text>
      )}
      {detail && image && (
        <SymbolArtwork
          href={image}
          color={color}
          preserveAspectRatio="none"
          x={x + left + align(width, iw, symbol.alignX)}
          y={y + top + head + align(height, ih, symbol.alignY)}
          width={iw}
          height={ih}
        />
      )}
      {pins.map((p) => {
        const edge = flip ? opposite(p.edge) : p.edge
        const vert = vertical(edge)
        const dx = edge === 'leftEdge' ? 1 : edge === 'rightEdge' ? -1 : 0
        const dy = edge === 'topEdge' ? 1 : edge === 'bottomEdge' ? -1 : 0
        const xx = sign * p.x,
          tx = xx + dx * 23,
          ty = p.y + dy * 23
        const limit = image
          ? vert
            ? marginH
            : marginV
          : vert
            ? box.w * 0.46
            : Math.min(marginV, box.h * 0.39)
        return (
          <g key={p.id}>
            <path
              stroke="currentColor"
              strokeWidth={2.3}
              d={'M' + xx + ' ' + p.y + 'l' + dx * 18 + ' ' + dy * 18}
            />
            {detail && symbol.labels && (
              <text
                data-port-label={p.id}
                fontSize={11}
                textAnchor={dx + dy > 0 ? 'start' : 'end'}
                transform={'translate(' + tx + ' ' + ty + ')' + (!vert ? ' rotate(90)' : '')}
                y={3.5}
              >
                {trim(p.name, labelWidth(limit))}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}
