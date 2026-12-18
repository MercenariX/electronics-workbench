import { Inspect } from './Plot'
import { partDomain } from '../core/model'
import { useState, useEffect, useRef, useMemo } from 'react'
import { type Circuit, type Lib, isNote, pinsFor } from '../core/model'
import { compile, solve, type Memory, type Result } from '../simulation/digital'
import { type Translate } from '../locales/catalog'
import { Button } from './base'
import { X, Activity, ChevronLeft, ChevronRight } from 'lucide-react'
export function useSimulation(c: Circuit, l: Lib, speed: number, id: string) {
  const [mode, set] = useState<'ready' | 'running' | 'paused'>('ready')
  const [tick, time] = useState(0)
  const memory = useRef<Memory>(new Map())
  const [history, record] = useState<Result[]>([])
  const graph = useMemo(() => {
    try {
      return compile(c, l)
    } catch {
      return null
    }
  }, [c, l])
  const lastId = useRef(id)
  const activeTick = graph?.dynamic ? tick : 0
  const solution = useMemo(
    () =>
      graph
        ? solve(graph, activeTick, lastId.current === id && activeTick > 0 ? memory.current : new Map())
        : {
            state: new Map() as Memory,
            drivers: new Map(),
            result: { issues: ['complex'], values: new Map(), tick } as Result,
          },
    [graph, activeTick, id],
  )
  // A combinational graph with no changed drive or storage is time invariant.
  const data = useMemo(
    () =>
      solution.result.tick === tick ? solution : { ...solution, result: { ...solution.result, tick } },
    [solution, tick],
  )
  useEffect(() => {
    lastId.current = id
    memory.current = data.state
    const limit = graph?.dynamic
      ? Math.max(2, Math.min(40, Math.floor(600000 / Math.max(1, graph.visible.size))))
      : 40
    record((old) => [...old.filter((r) => r.tick < tick).slice(1 - limit), data.result])
  }, [data])
  useEffect(() => {
    if (mode !== 'running') return
    const interval = setInterval(() => time((t) => t + 1), 250 / speed)
    return () => clearInterval(interval)
  }, [mode, speed])
  function reset() {
    set('ready')
    time(0)
  }
  useEffect(reset, [id])
  return {
    mode,
    tick,
    result: data.result,
    drivers: solution.drivers,
    graph,
    history,
    run: () => set(mode === 'running' ? 'paused' : 'running'),
    step: () => {
      set('paused')
      time((t) => t + 1)
    },
    stop: reset,
  }
}
export function Timing({
  c,
  t,
  l,
  history,
  close,
}: {
  c: Circuit
  t: Translate
  l: Lib
  history: Result[]
  close: () => void
}) {
  const [query, search] = useState(''),
    [page, setPage] = useState(0)
  const all = useMemo(
    () =>
      c.parts
        .filter((p) => partDomain(p, l) === 'digital' && !isNote(p) && p.type !== 'junction')
        .flatMap((p) =>
          pinsFor(p, l)
            .filter(
              (q) =>
                q.dir === 'out' ||
                p.type === 'output' ||
                p.type === 'analyzer' ||
                p.type === 'sevenSegment',
            )
            .map((q) => ({ name: p.ref + '.' + q.name, id: p.id + '.' + q.id })),
        ),
    [c, l],
  )
  const filtered = useMemo(
    () => (query ? all.filter((q) => q.name.toLowerCase().includes(query.toLowerCase())) : all),
    [all, query],
  )
  const offset = Math.min(page * 12, Math.max(0, Math.floor((filtered.length - 1) / 12) * 12))
  const traces = filtered.slice(offset, offset + 12)
  return (
    <div className="timing">
      <div className="row">
        <Activity />
        <strong>{t('timing')}</strong>
        {all.length > 12 && (
          <>
            <input
              placeholder={t('channelFilter')}
              aria-label={t('channelFilter')}
              value={query}
              onChange={(e) => {
                search(e.target.value)
                setPage(0)
              }}
            />
            <Button
              title={t('prevChannels')}
              disabled={offset <= 0}
              onClick={() => setPage(offset / 12 - 1)}
            >
              <ChevronLeft />
            </Button>
            {filtered.length ? offset + 1 : 0}–{offset + traces.length} / {filtered.length}
            <Button
              title={t('nextChannels')}
              disabled={offset + 12 >= filtered.length}
              onClick={() => setPage(offset / 12 + 1)}
            >
              <ChevronRight />
            </Button>
          </>
        )}
        {traces.length > 0 && (
          <Inspect
            t={t}
            make={() => ({
              name: t('timeAxis'),
              unit: 's',
              axis: history.map((h) => h.tick * 1e-9),
              channels: traces.map((q) => ({
                name: q.name,
                unit: '',
                digital: true,
                data: history.map((h) => h.values.get(q.id)),
              })),
            })}
          />
        )}
        <span className="grow" />
        {t('tick')} {history[0]?.tick} – {history.at(-1)?.tick}
        <Button title={t('close')} onClick={close}>
          <X />
        </Button>
      </div>
      <div className="traces">
        {traces.map((r) => (
          <div className="trace" key={r.id}>
            <span>{r.name}</span>
            <svg viewBox="0 0 800 25" preserveAspectRatio="none">
              {history.map((frame, i) => {
                const bit = frame.values.get(r.id)
                if (!bit) return null
                const y = bit === '1' ? 4 : bit === '0' ? 21 : bit === 'Z' ? 16 : 10
                return (
                  <g key={frame.tick}>
                    <title>
                      {t('tick')} {frame.tick} · {bit}
                    </title>
                    <path
                      stroke={bit === 'X' || bit === 'Z' ? 'var(--warn)' : 'var(--blue)'}
                      strokeWidth="2"
                      d={
                        'M' +
                        i * 20 +
                        ' ' +
                        y +
                        'h20' +
                        (i > 0 && history[i - 1].values.get(r.id) !== bit ? 'M' + i * 20 + ' 4V21' : '')
                      }
                    />
                  </g>
                )
              })}
            </svg>
            <b>{history.at(-1)?.values.get(r.id)}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
