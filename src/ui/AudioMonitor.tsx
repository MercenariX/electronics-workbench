import { useState, useRef, useEffect } from 'react'
import { Volume2, VolumeX, Square, Play } from 'lucide-react'
import { Button, Dialog } from './base'
import { useAnalysis } from './Lab'
import { eng, params } from '../core/devices'
import {
  acoustic,
  activeTone,
  soundRate,
  type SoundResult,
  type SoundMessage,
} from '../simulation/audio'
import type { Key } from '../locales/catalog'

// The worker is compiled into the offline HTML, with no fetch or server.
declare const __AUDIO_WORKER__: string
type Player = {
  ctx: AudioContext
  gain: GainNode
  source?: AudioBufferSourceNode
  worker?: Worker
  url?: string
  timer?: number
}
function dispose(player?: Player) {
  if (!player) return
  if (player.source) {
    player.source.onended = null
    player.source.stop()
  }
  player.worker?.terminate()
  if (player.url) URL.revokeObjectURL(player.url)
  clearTimeout(player.timer)
  void player.ctx.close().catch(() => {})
}
function Envelope({ clip }: { clip: SoundResult }) {
  const length = clip.samples.length
  const d = Array.from({ length: 400 }, (_, i) => {
    const slice = clip.samples.subarray(
      Math.floor((i * length) / 400),
      Math.floor(((i + 1) * length) / 400),
    )
    return 'M' + i + ' ' + (40 - 300 * Math.max(...slice)) + 'V' + (40 - 300 * Math.min(...slice))
  }).join(' ')
  return (
    <svg viewBox="0 0 400 80" className="audioWave">
      <path d="M0 40H400" stroke="var(--line)" />
      <path d={d} stroke="var(--blue)" />
    </svg>
  )
}
export function AudioMonitor() {
  const { c, now, patch, t, schedule, tab } = useAnalysis()
  const [on, toggle] = useState(false),
    [volume, adjust] = useState(25)
  const [open, show] = useState(false)
  const [clip, store] = useState<SoundResult>()
  const [status, report] = useState<Key>()
  const player = useRef<Player | undefined>(undefined)
  const network = schedule?.network
  const voices = network?.parts.filter(acoustic) ?? []
  function stop(message?: Key) {
    const previous = player.current
    player.current = undefined
    dispose(previous)
    report(message)
  }
  function close() {
    stop()
    show(false)
  }
  useEffect(() => {
    stop()
    store(undefined)
  }, [network, tab.id])
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      dispose(player.current)
      player.current = undefined
    }
  }, [])
  async function play() {
    if (!network || !now?.elec || !on || player.current) return
    report('soundRendering')
    store(undefined)
    try {
      const ctx = new AudioContext()
      const job: Player = { ctx, gain: ctx.createGain() }
      job.gain.gain.value = volume / 100
      job.gain.connect(ctx.destination)
      player.current = job
      const active = () => player.current === job
      job.timer = window.setTimeout(() => {
        if (active()) stop('soundLimit')
      }, 15000)
      await ctx.resume()
      if (!active()) return
      job.url = URL.createObjectURL(new Blob([__AUDIO_WORKER__], { type: 'application/javascript' }))
      job.worker = new Worker(job.url)
      job.worker.onerror = (e) => {
        e.preventDefault()
        if (active()) stop('soundProblem')
      }
      job.worker.onmessage = ({ data }: MessageEvent<SoundMessage>) => {
        if (!active()) return
        if ('error' in data) return stop(data.error)
        store(data)
        if (!data.peak) return stop('noSound')
        try {
          const buffer = ctx.createBuffer(1, data.samples.length, soundRate)
          buffer.getChannelData(0).set(data.samples)
          const source = (job.source = ctx.createBufferSource())
          source.buffer = buffer
          source.connect(job.gain)
          source.onended = () => {
            if (active()) stop()
          }
          source.start()
          report('playingAudio')
        } catch {
          stop('soundProblem')
        }
      }
      job.worker.postMessage({ network, state: now.elec, time: now.time })
    } catch {
      stop('soundProblem')
    }
  }
  if (!voices.length) return null
  const busy = status === 'soundRendering' || status === 'playingAudio'
  return (
    <>
      <Button
        title={t('sound')}
        data-monitor=""
        className={on ? 'active' : ''}
        onClick={() => show(true)}
      >
        {on ? <Volume2 /> : <VolumeX />}
      </Button>
      {open && (
        <Dialog t={t} title={t('sound')} close={close}>
          <div className="audioMonitor">
            <p>{t('soundInfo')}</p>
            <label className="check">
              <input
                type="checkbox"
                data-audio-enable=""
                checked={on}
                onChange={(e) => {
                  if (!e.target.checked) stop()
                  toggle(e.target.checked)
                }}
              />
              {t('enableAudio')}
            </label>
            <label>
              {t('soundVolume')}
              <input
                type="range"
                value={volume}
                min={0}
                max={100}
                onChange={(e) => {
                  const v = +e.target.value
                  adjust(v)
                  const job = player.current
                  if (job) job.gain.gain.setTargetAtTime(v / 100, job.ctx.currentTime, 0.006)
                }}
              />
              <output>{volume}%</output>
            </label>
            <div className="audioVoices">
              {voices.map((p) => {
                const tone = activeTone(p),
                  muted = !!params(p, 'muted')
                const supply = now?.elec?.readings.get(p.id)?.v
                const level = clip?.levels.find((o) => o.id === p.id)
                const audible = !muted && !!level?.active && status === 'playingAudio'
                return (
                  <div key={p.id} className="row" data-audible={audible}>
                    <div>
                      <strong>
                        {p.ref} ·{' '}
                        {tone ? t('activeBuzzer') : t(p.type === 'buzzer' ? 'passiveAudio' : 'speaker')}
                      </strong>
                      <div>
                        {tone
                          ? eng(params(p, 'toneHz'), 'Hz') +
                            ' · ' +
                            eng(supply ?? NaN, 'V') +
                            ((supply ?? 0) >= params(p, 'turnOnV') ? ' · ' + t('powered') : '')
                          : level
                            ? t('signalRms') + ' ' + eng(level.rms, 'A')
                            : eng(now?.elec?.readings.get(p.id)?.i ?? NaN, 'A')}
                      </div>
                    </div>
                    <div className="grow" />
                    {!p.id.includes('/') && (
                      <button
                        className="btn"
                        title={t('muted')}
                        aria-label={t('muted') + ' ' + p.ref}
                        aria-pressed={muted}
                        onClick={() => {
                          stop()
                          patch({
                            circuit: {
                              ...c,
                              parts: c.parts.map((o) =>
                                o.id === p.id ? { ...o, params: { ...o.params, muted: +!muted } } : o,
                              ),
                            },
                          })
                        }}
                      >
                        {muted ? <VolumeX /> : <Volume2 />}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            {clip && (
              <>
                <Envelope clip={clip} />
                <small>{eng(clip.samples.length / soundRate, 's')} · 48 kHz</small>
              </>
            )}
            {status && (
              <p role="status" data-audio-state={status}>
                {t(status)}
              </p>
            )}
            <div className="row">
              <button className="secondary" onClick={close}>
                {t('done')}
              </button>
              <span className="grow" />
              <button
                data-play-sample=""
                disabled={
                  !on || !now?.elec || (!busy && (!volume || voices.every((p) => params(p, 'muted'))))
                }
                className="primary audioAction"
                onClick={() => (busy ? stop() : void play())}
              >
                {busy ? <Square size={15} /> : <Play size={15} />}
                {t(busy ? 'stop' : 'listenNow')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
