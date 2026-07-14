// TIMEOUT — the trailing team's one comeback lever.
// Opens in the post-goal window, freezes the match, and gives the losing side
// TIMEOUT_SECONDS to re-tune at most TIMEOUT_MAX_CHANGES of their params.
// The cap is the whole point: most params are strictly better when maxed, so an
// unlimited re-tune would just be an "undo" button. Two changes forces you to
// diagnose what actually beat you and adapt to it.
import { useState, useEffect, useRef } from 'react'
import type { RobotParams } from '../simulation/types'
import {
  PLAYER_PARAM_META, TIMEOUT_SECONDS, TIMEOUT_MAX_CHANGES,
  BLUE_ACCENT, RED_ACCENT,
} from '../game/gameConfig'

interface Props {
  side:   'blue' | 'red'
  name:   string
  params: RobotParams        // the team's params as they stand right now
  onDone: (final: RobotParams) => void
}

export default function TimeoutOverlay({ side, name, params, onDone }: Props) {
  const accent = side === 'blue' ? BLUE_ACCENT : RED_ACCENT

  // Params as they were when the timeout opened — the baseline "changed" is
  // measured against. Held in state (not a ref) because it's read during render;
  // the initialiser runs once, so it stays pinned to the values at mount.
  const [base]                = useState<RobotParams>(params)
  const [draft,   setDraft]   = useState<RobotParams>(params)
  const [seconds, setSeconds] = useState(TIMEOUT_SECONDS)

  // onDone identity can change between renders; keep the latest in a ref so the
  // countdown effect below runs exactly once and never restarts mid-timeout.
  const doneRef  = useRef(onDone)
  const draftRef = useRef(draft)
  useEffect(() => { doneRef.current  = onDone })
  useEffect(() => { draftRef.current = draft })

  // Real-time countdown — auto-resumes with whatever is set when it hits zero.
  useEffect(() => {
    const id = window.setInterval(() => {
      setSeconds(s => {
        if (s <= 1) {
          window.clearInterval(id)
          doneRef.current(draftRef.current)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  const changedKeys = PLAYER_PARAM_META
    .filter(m => draft[m.key] !== base[m.key])
    .map(m => m.key)
  const spent    = changedKeys.length
  const exhausted = spent >= TIMEOUT_MAX_CHANGES

  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  const urgent = seconds <= 10

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-sm">
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl border bg-[#0a0b10] shadow-2xl"
        style={{ borderColor: accent + '66' }}
      >
        {/* Header */}
        <div className="flex items-baseline justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#6b7280]">Timeout</div>
            <div className="text-2xl font-black uppercase tracking-tight" style={{ color: accent }}>
              {name}
            </div>
          </div>
          <div className="text-right">
            <div
              className={`font-mono text-3xl font-black tabular-nums ${urgent ? 'animate-pulse' : ''}`}
              style={{ color: urgent ? '#ef4444' : '#fff' }}
            >
              {mmss}
            </div>
            <div className="text-[10px] uppercase tracking-widest text-[#6b7280]">
              {TIMEOUT_MAX_CHANGES - spent} change{TIMEOUT_MAX_CHANGES - spent === 1 ? '' : 's'} left
            </div>
          </div>
        </div>

        <p className="px-5 pt-3 text-xs leading-relaxed text-[#8b93a7]">
          You're behind — adapt. You may change <strong className="text-white">any {TIMEOUT_MAX_CHANGES}</strong> of
          your parameters. Slide one back to its original value to free the slot again.
          The other team is <strong className="text-white">not</strong> told what you changed.
        </p>

        {/* Params */}
        <div className="mt-3 flex-1 space-y-2 overflow-y-auto px-5 pb-3">
          {PLAYER_PARAM_META.map(meta => {
            const isAngle = meta.unit === 'deg'
            const toDisp  = (v: number) => (isAngle ? v * 180 / Math.PI : v)
            const fromDisp = (v: number) => (isAngle ? v * Math.PI / 180 : v)

            const changed = draft[meta.key] !== base[meta.key]
            const locked  = exhausted && !changed
            const disp    = toDisp(draft[meta.key])

            return (
              <div
                key={meta.key}
                className={`rounded-lg border p-2.5 transition-all ${locked ? 'opacity-35' : ''}`}
                style={{
                  background:  changed ? accent + '14' : '#0f1117',
                  borderColor: changed ? accent + '80' : 'transparent',
                }}
              >
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-white">
                    {meta.label}
                    {changed && (
                      <span
                        className="rounded px-1 py-px text-[9px] font-bold uppercase tracking-wide"
                        style={{ background: accent + '33', color: accent }}
                      >
                        changed
                      </span>
                    )}
                    {locked && (
                      <span className="rounded bg-white/10 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-[#6b7280]">
                        locked
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="w-16 text-right font-mono text-xs text-white">
                      {disp.toFixed(meta.step < 0.1 ? 2 : 1)}
                    </span>
                    <span className="w-8 text-[10px] text-[#6b7280]">{meta.unit}</span>
                  </div>
                </div>

                <input
                  type="range"
                  min={meta.min} max={meta.max} step={meta.step}
                  value={disp}
                  disabled={locked}
                  onChange={e =>
                    setDraft(d => ({
                      ...d,
                      [meta.key]: fromDisp(parseFloat(e.target.value)) as RobotParams[typeof meta.key],
                    }))
                  }
                  className={`h-1 w-full ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                  style={{ accentColor: accent }}
                />

                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-[10px] leading-snug text-[#6b7280]">{meta.desc}</span>
                  {changed && (
                    <button
                      onClick={() => setDraft(d => ({ ...d, [meta.key]: base[meta.key] }))}
                      className="shrink-0 text-[10px] font-semibold text-[#8b93a7] underline underline-offset-2 hover:text-white"
                    >
                      reset
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Resume */}
        <div className="border-t border-white/10 px-5 py-3">
          <button
            onClick={() => onDone(draft)}
            className="w-full rounded-xl border py-3 text-base font-bold transition-all hover:scale-[1.01]"
            style={{ borderColor: accent + '80', background: accent + '22', color: '#fff' }}
          >
            Resume match ▶
          </button>
        </div>
      </div>
    </div>
  )
}
