import { useId, type ComponentPropsWithoutRef } from 'react'

/**
 * Map source luminance to shades of the symbol color; restore the original
 * alpha after tinting so transparent and antialiased pixels stay intact.
 * The stored bitmap, dimensions and placement are not modified.
 */
export function SymbolArtwork({ color, ...props }: ComponentPropsWithoutRef<'image'>) {
  const id = 'symbol-artwork-' + useId().replace(/[^A-Za-z0-9_-]/g, '')
  return (
    <>
      <defs>
        <filter id={id} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values=".14882 .50064 .05054 0 .3 .14882 .50064 .05054 0 .3 .14882 .50064 .05054 0 .3 0 0 0 0 1"
            result="tone"
          />
          <feFlood floodColor={color ?? 'var(--artwork-neutral)'} result="tint" />
          <feComposite in="tone" in2="tint" operator="arithmetic" k1="1" result="colored" />
          <feComposite in="colored" in2="SourceAlpha" operator="in" />
        </filter>
      </defs>
      <image {...props} filter={`url(#${id})`} data-symbol-artwork="" />
    </>
  )
}
