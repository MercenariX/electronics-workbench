import { useEffect, useState, useRef, useLayoutEffect, useMemo, type ReactNode } from 'react'
import {positionPanel} from './uiScale'
import { defaults } from './keys'
import { Attribution } from '../Region'
import { basic, part, pinsFor } from '../core/model'
import { activeField } from '../core/parameters'
import { domain, specs } from '../core/devices'
import { messages, type Translate, type Key } from '../locales/catalog'
import { title } from './symbols'
import { Dialog, type Pref } from './base'
import { Search, ArrowRight } from 'lucide-react'
import './handbook.css'
declare const __GUIDE__: string[]

const pages = __GUIDE__.flatMap((doc) =>
  doc
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [name, ...lines] = section.trim().split('\n')
      return { name, text: lines.join('\n').trim() }
    }),
)
const clean = (s: string) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|`/g, '')
function Article({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n')
    if (block.startsWith('|'))
      blocks.push(
        <table key={blocks.length}>
          <tbody>
            {lines
              .filter((line) => line.startsWith('|') && !/^\|\s*---/.test(line))
              .map((row, i) => (
                <tr key={i}>
                  {row
                    .split('|')
                    .slice(1, -1)
                    .map((cell, j) => (
                      <td key={j}>{clean(cell)}</td>
                    ))}
                </tr>
              ))}
          </tbody>
        </table>,
      )
    else if (/^[-*] /.test(block))
      blocks.push(
        <ul key={blocks.length}>
          {lines.map((line, j) => (
            <li key={j}>{clean(line.replace(/^[-*] /, ''))}</li>
          ))}
        </ul>,
      )
    else if (block.startsWith('```'))
      blocks.push(<pre key={blocks.length}>{lines.slice(1, -1).join('\n')}</pre>)
    else blocks.push(<p key={blocks.length}>{clean(block)}</p>)
  }
  return <>{blocks}</>
}
export function Handbook({
  t,
  close,
  tour,
  shortcuts,
}: {
  t: Translate
  close: () => void
  tour: () => void
  shortcuts: Partial<Record<Key, string>>
}) {
  const [query, search] = useState(''),
    [choice, pick] = useState(1)
  const sections = useMemo(() => {
    const keys = Object.entries(shortcuts)
      .map(([k, s]) => '| ' + t(k as Key) + ' | ' + s + ' |')
      .join('\n')
    const lib = new Map()
    const components = basic
      .filter((type) => domain(type) !== 'thermal')
      .map((type) => {
        const model = part(type, { x: 0, y: 0 }, type)
        const name = title(type, t, lib)
        const pins = pinsFor(model, lib)
          .map((p) => p.name || p.id)
          .join(', ')
        const fields = Object.entries(specs(type))
          .filter(([k]) => activeField(k))
          .map(
            ([k, v]) =>
              '| ' +
              (Object.hasOwn(messages, k) ? t(k as Key) : k) +
              ' | ' +
              v.default +
              ' ' +
              v.unit +
              ' | ' +
              v.min +
              ' … ' +
              v.max +
              ' |',
          )
          .join('\n')
        return {
          name: name + ' · ' + type,
          text:
            (pins ? 'Pins · ' + pins + '\n\n' : '') +
            (fields
              ? '| Parameter | Default | Range |\n' + fields
              : 'Fixed function or configured in Properties. See the component group for behavior and limitations.'),
        }
      })
    return [{ name: t('shortcuts'), text: keys }, ...pages, ...components]
  }, [t, shortcuts])
  const ids = sections
    .map((_, i) => i)
    .filter((i) =>
      (sections[i].name + ' ' + sections[i].text).toLowerCase().includes(query.trim().toLowerCase()),
    )
  const active = ids.includes(choice) ? choice : ids[0]
  const page = sections[active]
  return (
    <Dialog t={t} title={t('guide')} close={close}>
      <div className="guideTools">
        <label>
          <Search size={16} />
          <input
            type="search"
            placeholder={t('guideSearch')}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              pick(-1)
            }}
          />
        </label>
        <button className="secondary" onClick={tour}>
          {t('tour')} <ArrowRight size={14} />
        </button>
      </div>
      <div className="guideBody">
        <div className="guideTopics">
          {ids.map((i) => (
            <button key={i} aria-current={i === active ? 'page' : undefined} onClick={() => pick(i)}>
              {sections[i].name}
            </button>
          ))}
        </div>
        {page ? (
          <article key={active}>
            <h2>{page.name}</h2>
            <Article text={page.text} />
            <p className="guideNotice">
              <Attribution />
            </p>
          </article>
        ) : (
          <p>{t('noResults')}</p>
        )}
      </div>
    </Dialog>
  )
}

const steps = [
  [
    '.library',
    'library',
    'Open a component group or search by name. Click a part, then click the board to place it.',
    'Відкрийте групу або знайдіть компонент. Натисніть на нього, потім на поле. Приклади відкриваються на новій вкладці.',
    '部品を選び、キャンバスをクリックして配置します。作例は別シートに開きます。',
    'Choisissez un composant puis cliquez sur la feuille. Les exemples ouvrent une nouvelle feuille.',
  ],
  [
    '.toolbar',
    'wire',
    'Press {wire} and drag from one pin to another. For bends, click to start, Shift-click each corner and click to finish. Esc cancels.',
    'Натисніть {wire} і протягніть провід між виводами. Для згинів клацніть на початку, додайте кути через Shift + клік і клацніть у кінці. Esc скасовує дію.',
    '{wire} を押して端子間をドラッグします。折れ線は始点をクリックし、Shift＋クリックで各角を追加して終点をクリックします。Esc で取り消します。',
    'Appuyez sur {wire} et reliez les broches par glissement. Pour un tracé coudé, cliquez au départ, puis utilisez Maj+clic aux angles et cliquez à l’arrivée. Échap annule.',
  ],
  [
    '.inspector',
    'properties',
    'Select a part to change its value or inspect its pins. Click an input or switch to toggle it.',
    'Виділіть компонент для зміни параметрів. Клацніть на вході або вимикачі для перемикання.',
    '部品を選ぶと値や端子を確認できます。入力やスイッチはクリックで切り替えます。',
    'Sélectionnez un composant pour régler sa valeur. Cliquez sur une entrée pour la commuter.',
  ],
  [
    '.toolbar .run',
    'simulate',
    'Select a part to run its connected circuit. Use {run} to run or pause, {step} for one step. The first slider sets simulation speed. The second moves the dots.',
    'Виділіть компонент, щоб запустити з’єднану з ним схему. {run} — запуск або пауза, {step} — один крок. Перший повзунок задає швидкість симуляції, другий — рух точок.',
    '部品を選ぶと接続中の回路が対象になります。{run} で実行・一時停止、{step} で1ステップ進めます。上のスライダーは計算速度、下は点の動きを調節します。',
    'Sélectionnez un composant pour simuler son circuit. {run} lance ou suspend la simulation, {step} avance d’un pas. Le premier curseur règle la simulation, le second anime les points.',
  ],
  [
    '[data-native-examples]',
    'circuits',
    'Try Circuits → Basics → Resistor network and press {run}. Click a switch to change the current. In Digital logic the yellow dots show signal direction.',
    'Відкрийте «Схеми → Основи → Мережа резисторів» і натисніть {run}. Перемкніть вимикач, щоб змінити струм. У цифровому режимі жовті точки показують напрямок сигналу.',
    '「回路例 → 基本 → 抵抗回路」を開き、{run} で実行します。スイッチを切り替えると電流が変化します。デジタル論理では黄色い点は信号の向きです。',
    'Ouvrez Circuits → Bases → Réseau de résistances et appuyez sur {run}. Actionnez un interrupteur pour changer le courant. En logique numérique, les points jaunes indiquent le sens du signal.',
  ],
  [
    'header .btn:last-child',
    'settings',
    'Customize part shortcuts in Settings. Save your project as .ewb. Open Help to search the guide or replay this tour.',
    'Налаштуйте клавіші вставлення компонентів. Збережіть проєкт як .ewb. У довідці доступні інструкції та повторне ознайомлення.',
    '設定でショートカットを変更できます。.ewb で保存します。ヘルプからガイドを再生できます。',
    'Personnalisez vos raccourcis dans les réglages. Enregistrez le projet en .ewb. Retrouvez cette visite dans Aide.',
  ],
] as const
export function Tour({ t, pref, finish }: { t: Translate; pref: Pref; finish: () => void }) {
  const [index, go] = useState(0)
  const card = useRef<HTMLDivElement>(null)
  const [selector, label, ...body] = steps[index]
  const instructions = body[pref.lang].replace(
    /\{(wire|run|step)\}/g,
    (_, key: string) => pref.keys[key] || defaults[key as Key] || t(key as Key),
  )
  useLayoutEffect(() => {
    const el = card.current!
    const target = document.querySelector<HTMLElement>(selector)
    const place = () => {
      const rect = target?.getBoundingClientRect()
      const width=el.getBoundingClientRect().width
      const sides = rect && rect.height > 200
      const x =
        !rect || !rect.width
          ? (innerWidth - width) / 2
          : sides
            ? rect.left < 50
              ? rect.right + 14
              : rect.left - width - 14
            : rect.left
      const y = rect?.width ? (sides ? rect.top + 25 : rect.bottom + 13) : 110
      positionPanel(el,x,y,8)
    }
    place()
    target?.classList.add('tourFocus')
    window.addEventListener('resize', place)
    return () => {
      target?.classList.remove('tourFocus')
      window.removeEventListener('resize', place)
    }
  }, [index, selector])
  useEffect(() => {
    const dismiss = (e: Event) => {
      if (!card.current?.contains(e.target as Node)) finish()
    }
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        finish()
      } else if (!['Tab', 'Enter', 'Shift'].includes(e.key)) dismiss(e)
    }
    document.addEventListener('pointerdown', dismiss, true)
    // Library capture can consume Escape before the tour and canvas shortcuts.
    document.addEventListener('keydown', cancel)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', cancel)
    }
  }, [finish])
  return (
    <div role="region" aria-label={t('tour')} className="tourCard" ref={card}>
      <div>
        <strong>{t(label)}</strong>
        <small>
          {index + 1} / {steps.length}
        </small>
      </div>
      <p aria-live="polite">{instructions}</p>
      <div>
        <button onClick={finish}>{t('tourSkip')}</button>
        <span className="grow" />
        {index > 0 && <button onClick={() => go(index - 1)}>{t('tourPrev')}</button>}
        <button
          className="primary"
          onClick={() => (index === steps.length - 1 ? finish() : go(index + 1))}
        >
          {t(index === steps.length - 1 ? 'done' : 'tourNext')}
        </button>
      </div>
    </div>
  )
}
