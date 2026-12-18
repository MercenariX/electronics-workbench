import { useMemo, useState } from 'react'
import { runTarget, runCircuit, sameTopology, type RunTarget } from '../core/runScope'
import type { Sheet, Circuit, Lib } from '../core/model'
import type { Signals } from '../simulation/digital'

type Lock = { key: string; circuit: Circuit; target: RunTarget; idle: Signals }

export function useRunTarget(tab: Sheet, l: Lib, ids: string[], epoch: number) {
  const c = tab.circuit
  const key = JSON.stringify([tab.id, tab.mode ?? 'digital', epoch])
  const [lock, setLock] = useState<Lock>()
  const valid = useMemo(
    () => !!lock && lock.key === key && sameTopology(lock.circuit, c),
    [lock, key, c],
  )
  const active = valid ? lock : undefined
  // A faulty neighbouring circuit must not prevent a selected analog network
  // from passing the preflight. Digital selection is resolved on demand.
  const preview = useMemo(
    () =>
      !active &&
      (tab.mode === 'analog' ||
        (ids.length === 1 && c.parts.some((p) => p.id === ids[0] && p.type === 'region')))
        ? runTarget(c, l, tab.mode, ids)
        : undefined,
    [active, c, l, tab.mode, ids],
  )
  const target = active?.target ?? preview
  const circuit = useMemo(
    () => (target?.members && !target.switchTo ? runCircuit(c, target) : c),
    [c, target],
  )
  return {
    active,
    circuit,
    target,
    key,
    invalid: !!lock && !valid,
    changed: lock?.key === key && !valid,
    resolve: () => preview ?? runTarget(c, l, tab.mode, ids),
    begin: (target: RunTarget, idle: Signals) => setLock({ key, circuit: c, target, idle }),
    clear: () => setLock(undefined),
  }
}
