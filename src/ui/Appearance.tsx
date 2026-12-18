import { createContext, useContext, useMemo, useRef } from 'react'
import { DisplayContext } from './DisplayOptions'
import { caps, gates } from '../core/devices'
import { applies, styleOf, type Standard, sameCircuit, sameActiveLibrary } from '../core/appearance'
import type { Part, Circuit, Lib } from '../core/model'
import { useWorkspace } from './Workspace'

export const SymbolTheme = createContext<Standard>('classic')
export const useStyle = (p?: Part) => {
  const theme = useContext(SymbolTheme)
  return p ? styleOf(p, theme) : theme
}
export function useElectricalInput(c: Circuit, l: Lib) {
  const last = useRef({ c, l })
  return useMemo(() => {
    const prior = last.current
    if (sameCircuit(c, prior.c) && sameActiveLibrary(c, l, prior.l)) return prior
    return (last.current = { c, l })
  }, [c, l])
}
const family = (p: Part) =>
  gates.includes(p.type)
    ? 'gate'
    : caps.includes(p.type)
      ? 'cap'
      : p.type === 'ground'
        ? 'ground'
        : 'resistor'
export function Appearance({ parts }: { parts?: Part[] }) {
  const { t, doc, tab, commit, l } = useWorkspace()
  const pref = useContext(DisplayContext)
  const ps = parts?.filter((p) => applies(p) || l.get(p.type)?.symbol)
  if (ps && !ps.length) return null
  const custom = ps?.every((p) => l.has(p.type))
  if (ps && !custom && ps.some((p) => l.has(p.type))) return null
  if (ps && (ps.length !== parts?.length || ps.some((p) => family(p) !== family(ps[0])))) return null
  const kind = ps ? family(ps[0]) : undefined
  const labels =
    kind === 'resistor'
      ? (['rectangleStyle', 'zigzagStyle'] as const)
      : kind === 'cap'
        ? (['parallelStyle', 'curvedStyle'] as const)
        : kind === 'ground'
          ? (['earthStyle', 'triangleStyle'] as const)
          : (['styleIEC', 'styleANSI'] as const)
  const configured = kind === 'gate' ? pref?.iecGates : kind === 'resistor' ? pref?.euroRes : undefined
  const base = configured == null ? (doc.symbols ?? 'classic') : configured ? 'iec' : 'ansi'
  const resolve = (p: Part) => {
    if (custom) return p.appearance ?? ''
    const style = p.appearance ?? base
    if (style !== 'classic') return style
    return kind === 'ground' || kind === 'cap' ? 'iec' : 'ansi'
  }
  const value = ps
    ? ps.every((p) => resolve(p) === resolve(ps[0]))
      ? resolve(ps[0])
      : 'mixed'
    : (doc.symbols ?? 'classic')
  const label = t(ps ? 'localStyle' : 'drawingStyle')
  return (
    <>
      <label title={t('styleInfo')}>
        {label}
        <select
          aria-label={label}
          data-appearance={ps ? 'local' : 'project'}
          value={value}
          onChange={(e) => {
            const k = e.target.value as Part['appearance']
            if (!ps) return commit({ ...doc, symbols: k as Standard })
            const selected = new Set(ps)
            const circuit = {
              ...tab.circuit,
              parts: tab.circuit.parts.map((o) =>
                selected.has(o) ? { ...o, appearance: k || undefined } : o,
              ),
            }
            commit({ ...doc, sheets: doc.sheets.map((s) => (s === tab ? { ...s, circuit } : s)) })
          }}
        >
          {value === 'mixed' && (
            <option disabled value="mixed">
              —
            </option>
          )}
          {ps && custom && <option value="">{t('inherited')}</option>}
          {custom ? (
            <option value="plain">{t('stylePlain')}</option>
          ) : (
            <>
              {!ps && <option value="classic">{t('styleClassic')}</option>}
              <option value="iec">{t(labels[0])}</option>
              <option value="ansi">{t(labels[1])}</option>
            </>
          )}
        </select>
      </label>
      {!ps && <p>{t('styleInfo')}</p>}
    </>
  )
}
