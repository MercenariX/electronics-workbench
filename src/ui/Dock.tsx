import { type ReactNode } from 'react'
import { Pin, PinOff, X } from 'lucide-react'
import { Button, type usePrefs } from './base'
import { type Translate } from '../locales/catalog'
export function Dock({
  right = false,
  wide,
  t,
  pref,
  update,
  children,
}: { right?: boolean; wide: boolean; t: Translate; children: ReactNode } & ReturnType<typeof usePrefs>) {
  const visible = !wide && (right ? pref.showRight : pref.showLeft)
  const pinned = right ? pref.pinRight : pref.pinLeft
  const width = right ? pref.right : pref.left
  return (
    <div
      className={'side ' + (right ? 'east' : 'west') + (pinned ? '' : ' float')}
      style={{ display: visible ? 'flex' : 'none', width }}
      data-drop={t('dropDelete')}
    >
      {children}
      <div className="docktools">
        <Button
          title={t(pinned ? 'float' : 'dock')}
          onClick={() => update(right ? { pinRight: !pinned } : { pinLeft: !pinned })}
        >
          {pinned ? <Pin /> : <PinOff />}
        </Button>
        <Button
          title={t('hide')}
          onClick={() => update(right ? { showRight: false } : { showLeft: false })}
        >
          <X />
        </Button>
      </div>
      <div
        className="resize"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const n = ((right ? innerWidth - e.clientX : e.clientX) * 100) / pref.uiScale
          update(
            right
              ? { right: Math.min(480, Math.max(218, n)) }
              : { left: Math.min(460, Math.max(184, n)) },
          )
        }}
      />
    </div>
  )
}
