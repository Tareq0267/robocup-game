// Full-screen result overlay shown when the match ends.
import { BLUE_ACCENT, RED_ACCENT } from '../game/gameConfig'

interface Props {
  winner:   'blue' | 'red' | null   // null = draw (only if overtime is disabled)
  blueName: string
  redName:  string
  score:    { ours: number; theirs: number }
  wentToOvertime: boolean
  onRematch: () => void
  onSetup:   () => void
}

export default function ResultScreen({ winner, blueName, redName, score, wentToOvertime, onRematch, onSetup }: Props) {
  const isDraw = winner === null
  const name   = winner === 'blue' ? blueName : winner === 'red' ? redName : ''
  const color  = winner === 'blue' ? BLUE_ACCENT : winner === 'red' ? RED_ACCENT : '#e2e8f0'

  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="result-rise flex flex-col items-center px-6 text-center">
        {wentToOvertime && (
          <span className="mb-4 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">
            ⚡ Decided in Golden Goal
          </span>
        )}

        {isDraw ? (
          <div className="text-5xl font-black text-white sm:text-6xl">DRAW</div>
        ) : (
          <>
            <div className="text-2xl font-semibold uppercase tracking-[0.3em] text-white/50">Winner</div>
            <div className="mt-1 text-6xl font-black sm:text-7xl" style={{ color }}>{name}</div>
          </>
        )}

        <div className="mt-4 flex items-center gap-3 font-mono text-2xl tabular-nums">
          <span style={{ color: BLUE_ACCENT }}>{score.ours}</span>
          <span className="text-white/30">—</span>
          <span style={{ color: RED_ACCENT }}>{score.theirs}</span>
        </div>

        <div className="mt-10 flex gap-3">
          <button
            onClick={onRematch}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-6 py-2.5 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
          >
            ↺ Rematch
          </button>
          <button
            onClick={onSetup}
            className="rounded-lg border border-white/15 bg-white/5 px-6 py-2.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10"
          >
            ⚙ New Setup
          </button>
        </div>
      </div>
    </div>
  )
}
