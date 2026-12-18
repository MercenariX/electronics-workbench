// Signed conventional current is relative to the stored wire start → end.
// Unknown and sub-nanoampere currents stay neutral on every canvas.
export const neutralCurrent = '#808080'
export const hasResolvedCurrent = (amps?: number): amps is number =>
  typeof amps === 'number' && Number.isFinite(amps) && Math.abs(amps) >= 1e-9

function palette(light: boolean) {
  const forward = light ? '#007137' : '#42ff72'
  const reverse = light ? '#c52039' : '#ff354b'
  const positive = light ? [0, 100, 94] : [0, 231, 158]
  const negative = light ? [181, 12, 82] : [255, 64, 99]
  const currentTint = (amps?: number) =>
    !hasResolvedCurrent(amps) ? neutralCurrent : amps > 0 ? forward : reverse

  // Voltage is a node quantity, including on open branches. Distinct hues
  // and a compressed magnitude scale keep the voltage option recognizable.
  function voltageTint(v?: number) {
    if (v == null || !Number.isFinite(v) || Math.abs(v) <= 1e-6) return neutralCurrent
    const f = 0.36 + 0.64 * Math.sqrt(Math.min(1, Math.abs(v) / 5))
    const rgb = v < 0 ? negative : positive
    return 'rgb(' + rgb.map((c) => Math.round(128 + (c - 128) * f)).join(',') + ')'
  }
  function signalTint(level?: string, voltage?: number) {
    if (level === 'X') return light ? '#a85100' : '#ef961e'
    if (voltage !== undefined) return voltageTint(voltage)
    return level === '1' ? forward : neutralCurrent
  }
  return { currentTint, voltageTint, signalTint }
}

const lightPaper = palette(true)
const darkPaper = palette(false)
export function wirePalette(pref?: { dark: boolean; black: boolean }) {
  return pref?.black || pref?.dark ? darkPaper : lightPaper
}
