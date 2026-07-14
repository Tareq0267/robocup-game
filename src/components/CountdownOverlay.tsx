// Big cinematic "3 · 2 · 1 · GO!" over the field.
// Driven by simState.kickoffCountdown (3 → 0); `go` flashes GO! the moment
// the countdown hits zero and play begins.

interface Props {
  count: number    // seconds remaining on the kickoff countdown (0 = inactive)
  go:    boolean   // brief GO! flash right after countdown ends
}

export default function CountdownOverlay({ count, go }: Props) {
  if (count <= 0 && !go) return null

  const label = go ? 'GO!' : String(Math.max(1, Math.ceil(count)))
  const color = go ? '#4ade80' : '#ffffff'

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
      <div
        key={label}
        className="countdown-pop font-black tabular-nums leading-none select-none"
        style={{
          fontSize:   'min(38vh, 34vw)',
          color,
          textShadow: '0 0 60px rgba(0,0,0,0.85), 0 8px 30px rgba(0,0,0,0.6)',
        }}
      >
        {label}
      </div>
    </div>
  )
}
