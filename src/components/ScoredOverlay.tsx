// "TEAM SCORED" banner + confetti burst, shown the instant a goal goes in
// (during the kickoff walk, right before the 3-2-1 countdown replays).
import { BLUE_ACCENT, RED_ACCENT } from '../game/gameConfig'

interface Props {
  scorer: 'blue' | 'red' | null   // null = hidden
  name:   string                  // scoring team's chosen name
}

// Confetti pieces are generated once at module load so they stay stable
// across the overlay's re-renders; the CSS animation replays on each mount.
const CONFETTI_COLORS = ['#3b82f6', '#ef4444', '#facc15', '#22c55e', '#a855f7', '#f97316', '#ffffff']
const CONFETTI = Array.from({ length: 70 }, (_, i) => ({
  left:     Math.random() * 100,
  delay:    Math.random() * 0.5,
  duration: 1.8 + Math.random() * 1.6,
  drift:    (Math.random() - 0.5) * 120,
  spin:     360 + Math.random() * 720,
  color:    CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  w:        5 + Math.random() * 5,
  h:        8 + Math.random() * 8,
}))

export default function ScoredOverlay({ scorer, name }: Props) {
  if (!scorer) return null
  const color = scorer === 'blue' ? BLUE_ACCENT : RED_ACCENT

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {/* Confetti */}
      {CONFETTI.map((c, i) => (
        <div
          key={i}
          className="confetti-piece absolute top-0 rounded-[1px]"
          style={{
            left:            `${c.left}%`,
            width:           `${c.w}px`,
            height:          `${c.h}px`,
            background:      c.color,
            animationDelay:    `${c.delay}s`,
            animationDuration: `${c.duration}s`,
            ['--drift' as string]: `${c.drift}px`,
            ['--spin'  as string]: `${c.spin}deg`,
          }}
        />
      ))}

      {/* Banner */}
      <div className="absolute inset-0 flex items-center justify-center">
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
    </div>
  )
}
