// Clean match HUD — team names, score, and the counting-down match clock.
import { BLUE_ACCENT, RED_ACCENT } from '../game/gameConfig'

interface Props {
  blueName:  string
  redName:   string
  score:     { ours: number; theirs: number }
  remaining: number    // seconds left in regulation
  overtime:  boolean   // golden-goal period
  kickoff:   { name: string; color: string } | null   // who's taking the kickoff (freeze active)
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function GameHud({ blueName, redName, score, remaining, overtime, kickoff }: Props) {
  return (
    <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
      <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/55 px-6 py-2 shadow-2xl backdrop-blur-md">
        <span className="max-w-[9rem] truncate text-sm font-semibold tracking-wide" style={{ color: BLUE_ACCENT }}>
          {blueName}
        </span>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-black tabular-nums text-white">{score.ours}</span>
          <span className="text-lg font-bold text-white/30">:</span>
          <span className="text-3xl font-black tabular-nums text-white">{score.theirs}</span>
        </div>
        <span className="max-w-[9rem] truncate text-right text-sm font-semibold tracking-wide" style={{ color: RED_ACCENT }}>
          {redName}
        </span>
      </div>

      <div className="mt-1.5">
        {overtime ? (
          <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
            ⚡ Golden Goal
          </span>
        ) : (
          <span className="font-mono text-sm tabular-nums text-white/75">{fmt(remaining)}</span>
        )}
      </div>

      {kickoff && (
        <div className="mt-1.5 result-rise">
          <span
            className="rounded-full border px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest"
            style={{ borderColor: kickoff.color + '66', background: kickoff.color + '1a', color: kickoff.color }}
          >
            ⚽ {kickoff.name} kicks off
          </span>
        </div>
      )}
    </div>
  )
}
