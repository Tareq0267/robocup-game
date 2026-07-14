// "BLUE SCORED" / "RED SCORED" banner shown the moment a goal goes in,
// during the kickoff walk — right before the 3-2-1 countdown replays.
import { BLUE_ACCENT, RED_ACCENT } from '../game/gameConfig'

interface Props {
  scorer: 'blue' | 'red' | null   // null = hidden
  name:   string                  // team's chosen name
}

export default function ScoredOverlay({ scorer, name }: Props) {
  if (!scorer) return null
  const color = scorer === 'blue' ? BLUE_ACCENT : RED_ACCENT

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
      <div className="result-rise flex flex-col items-center">
        <div
          className="text-6xl font-black uppercase tracking-tight sm:text-7xl"
          style={{ color, textShadow: '0 0 50px rgba(0,0,0,0.85), 0 8px 30px rgba(0,0,0,0.6)' }}
        >
          {name}
        </div>
        <div
          className="mt-1 text-3xl font-black uppercase tracking-[0.35em] text-white sm:text-4xl"
          style={{ textShadow: '0 0 40px rgba(0,0,0,0.9)' }}
        >
          Scored!
        </div>
      </div>
    </div>
  )
}
