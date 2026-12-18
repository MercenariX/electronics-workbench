/**
 * First-order bipolar 555 macro model. Pin function and latch priority follow
 * the TI xx555 precision timer data sheet (https://www.ti.com/lit/ds/symlink/ne555.pdf).
 * Not intended to reproduce part-specific transient current, noise or slew.
 */
export const timer555Pins = ['GND', 'TRIG', 'OUT', 'RESET', 'CONT', 'THRES', 'DISCH', 'VCC'] as const
export type Timer555Pin = (typeof timer555Pins)[number]
type Read = (positive: Timer555Pin, negative: Timer555Pin) => number
type Stamp = (positive: Timer555Pin, negative: Timer555Pin, conductance: number) => number
export const timer555Defaults = {
  minimumSupply: 4.5,
  resetThreshold: 0.7,
  dividerResistance: 5000,
  outputHighResistance: 30,
  outputLowResistance: 15,
  dischargeResistance: 20,
  offResistance: 1e10,
}
export type Timer555Spec = typeof timer555Defaults

export function nextTimer555State(
  priorHigh: boolean,
  supply: number,
  reset: number,
  control: number,
  trigger: number,
  threshold: number,
  spec: Timer555Spec = timer555Defaults,
) {
  if (supply < spec.minimumSupply || reset <= spec.resetThreshold) return false
  if (trigger < control / 2) return true
  if (threshold > control) return false
  return priorHigh
}

// For a transient solve pass accepted voltages to read (or a separately located
// crossing event), holding the latch and switch fixed through Newton iteration.
// The stamp callback can still compute branch current from the current iterate.
// A previous-sample implementation has at most one timestep of extra latency.
export function stampTimer555(
  priorHigh: boolean,
  read: Read,
  stamp: Stamp,
  spec: Timer555Spec = timer555Defaults,
) {
  const voltage = (pin: Timer555Pin) => read(pin, 'GND')
  const supplyVoltage = voltage('VCC'),
    powered = supplyVoltage >= spec.minimumSupply,
    high = nextTimer555State(
      priorHigh,
      supplyVoltage,
      voltage('RESET'),
      voltage('CONT'),
      voltage('TRIG'),
      voltage('THRES'),
      spec,
    ),
    leakage = 1 / spec.offResistance
  // The three internal resistors reduce to 5k from VCC to CONT and 10k
  // from CONT to GND. The unloaded midpoint of the latter is CONT/2.
  const dividerSupply = stamp('VCC', 'CONT', 1 / spec.dividerResistance)
  stamp('CONT', 'GND', 1 / (2 * spec.dividerResistance))
  const outputSupply = stamp('VCC', 'OUT', powered && high ? 1 / spec.outputHighResistance : leakage)
  const outputSink = stamp('OUT', 'GND', powered && !high ? 1 / spec.outputLowResistance : leakage)
  const dischargeSink = stamp('DISCH', 'GND', powered && !high ? 1 / spec.dischargeResistance : leakage)
  // Tiny reference leakage prevents unplugged input pins from singularizing MNA.
  stamp('TRIG', 'GND', leakage)
  stamp('THRES', 'GND', leakage)
  stamp('RESET', 'GND', leakage)
  return {
    high,
    powered,
    supplyCurrent: dividerSupply + outputSupply,
    dischargeCurrent: dischargeSink,
    // Current driven outward by OUT; negative while sinking external current.
    outputCurrent: outputSupply - outputSink,
  }
}
