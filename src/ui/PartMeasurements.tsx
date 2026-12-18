import { eng, params } from '../core/devices'
import { pinsFor, type Lib, type Part } from '../core/model'
import type { Translate } from '../locales/catalog'
import type { AnalogState } from '../simulation/analog'

export function PartMeasurements({
  part,
  lib,
  data,
  frequency,
  t,
}: {
  part: Part
  lib: Lib
  data?: AnalogState
  frequency?: number
  t: Translate
}) {
  const measurement = data?.readings.get(part.id)
  const battery = measurement?.battery
  const capacityEnabled = part.type === 'battery' && params(part, 'batteryCapacity') > 0
  const pins = pinsFor(part, lib)
  const nodes = pins.flatMap((pin) => {
    const address = part.id + '.' + pin.id
    const volts = data?.nodes.get(address)
    return volts !== undefined && Number.isFinite(volts) ? [{ ...pin, volts, local: data?.localVoltageReferences?.has(address) }] : []
  })
  const partVoltage = measurement?.v ?? (pins.length === 1 ? nodes[0]?.volts : undefined)
  const paired = pins.length === 2 && pins.some((p) => p.id === 'P') && pins.some((p) => p.id === 'N')
  const row = (key: string, label: string, value: number | undefined, unit: string) => (
    <div className="row" data-measure={key} key={key}>
      <span>{label}</span>
      <strong>{eng(value ?? NaN, unit)}</strong>
    </div>
  )
  return (
    <section className="readings" aria-label={t('partMeasurements')} data-part-measurements={part.id}>
      <strong>{t('partMeasurements')}</strong>
      {measurement?.ohms != null && row('resistance', 'R', measurement.ohms, 'Ω')}
      {row('voltage', paired ? t('voltageAcross') : t('voltage'), partVoltage, 'V')}
      {row('current', t('current'), measurement?.i, 'A')}
      {row('power', t('power'), measurement?.watts ?? measurement?.p, 'W')}
      {capacityEnabled && (
        <>
          <div className="row" data-measure="battery-remaining">
            <span>{t('batteryRemaining')}</span>
            <strong data-battery-remaining={battery?.remaining}>
              {battery
                ? battery.remaining > 0
                  ? Number(battery.remaining.toPrecision(4)) + ' mAh (' +
                    Number((100 * battery.remaining / battery.capacity).toPrecision(3)) + '%)'
                  : '0 mAh (0%)'
                : '—'}
            </strong>
          </div>
          {row(
            'battery-runtime',
            t('batteryRuntime'),
            battery && battery.dischargeAmps > 1e-9 && battery.remaining > 0
              ? (battery.remaining * 3.6) / battery.dischargeAmps
              : undefined,
            's',
          )}
          {battery?.remaining === 0 && <b className="warn">{t('batteryEmpty')}</b>}
          <small>{t('batteryModel')}</small>
        </>
      )}
      {part.type === 'motor' && part.impl == null && (
        <>
          {row('angular-speed', t('motorSpeed'), measurement?.angularSpeed, 'rad/s')}
          {row('motor-torque', t('motorTorque'), measurement?.torque, 'N·m')}
          {row('back-emf', t('motorGeneratedEmf'), measurement?.backEmf, 'V')}
        </>
      )}
      {part.type === 'solenoid' && part.impl == null && (
        <>
          {row('displacement', t('solenoidStroke'), measurement?.displacement, 'm')}
          {row('plunger-speed', t('solenoidSpeed'), measurement?.plungerSpeed, 'm/s')}
          {row('solenoid-force', t('solenoidForce'), measurement?.force, 'N')}
          {row('effective-l', t('effectiveInductance'), measurement?.inductance, 'H')}
          {row('back-emf', t('motionEmf'), measurement?.backEmf, 'V')}
        </>
      )}
      {frequency != null && row('frequency', 'f', frequency, 'Hz')}
      {measurement &&
        (part.type === 'logicSense' || (part.type === 'output' && part.domain === 'analog')) && (
          <div className="row">
            <span>{t('state')}</span>
            <strong>
              {measurement.v >= params(part, 'vih')
                ? '1'
                : measurement.v <= params(part, 'vil')
                  ? '0'
                  : 'X'}
            </strong>
          </div>
        )}
      {data?.undefinedVoltage?.has(part.id) ? (
        <small>{t('differentReference')}</small>
      ) : !measurement && !nodes.length ? (
        <small>{t('noPartMeasurements')}</small>
      ) : (
        paired && <small>{t('partMeasurementSign')}</small>
      )}
      {measurement?.over && <b className="warn">{t('ratingExceeded')}</b>}
      {nodes.length > 1 && (
        <details>
          <summary>{t(nodes.some((q) => q.local) ? 'pinVoltage' : 'pinGroundVoltage')}</summary>
          {nodes.map((q) => row('pin-' + q.id, q.local ? q.name + ' · ' + t('localVoltage') : q.name, q.volts, 'V'))}
        </details>
      )}
    </section>
  )
}
