// Animated coin flip at the start of a game — decides who kicks off first.
// The winner is decided by the caller and passed in; the coin animates to
// land on that team's face, then reveals the result and calls onDone.
import { useEffect, useState } from 'react'
import { BLUE_ACCENT, RED_ACCENT } from '../game/gameConfig'

interface Props {
  result:   'ours' | 'theirs'   // 'ours' = Blue kicks off, 'theirs' = Red
  blueName: string
  redName:  string
  onDone:   () => void
}

export default function CoinFlipOverlay({ result, blueName, redName, onDone }: Props) {
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    const revealT = window.setTimeout(() => setRevealed(true), 2000)
    const doneT   = window.setTimeout(onDone, 3400)
    return () => { window.clearTimeout(revealT); window.clearTimeout(doneT) }
  }, [onDone])

  const winnerName  = result === 'ours' ? blueName : redName
  const winnerColor = result === 'ours' ? BLUE_ACCENT : RED_ACCENT
  const landClass   = result === 'ours' ? 'coin-land-blue' : 'coin-land-red'

  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="mb-10 text-sm font-mono uppercase tracking-[0.35em] text-white/50">Coin toss</div>

      <div style={{ width: 130, height: 130, perspective: 700 }}>
        <div
          className={`coin3d ${landClass}`}
          style={{ width: 130, height: 130 }}
        >
          <div
            className="coin3d-face front text-lg text-white"
            style={{ background: BLUE_ACCENT, boxShadow: `0 0 40px ${BLUE_ACCENT}88` }}
          >
            {blueName.slice(0, 8)}
          </div>
          <div
            className="coin3d-face back text-lg text-white"
            style={{ background: RED_ACCENT, boxShadow: `0 0 40px ${RED_ACCENT}88` }}
          >
            {redName.slice(0, 8)}
          </div>
        </div>
      </div>

      <div className="mt-10 h-16">
        {revealed && (
          <div className="result-rise text-center">
            <div className="text-3xl font-black" style={{ color: winnerColor }}>{winnerName}</div>
            <div className="mt-1 text-sm font-mono uppercase tracking-widest text-white/70">kicks off first</div>
          </div>
        )}
      </div>
    </div>
  )
}
