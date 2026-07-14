import { useState, useEffect, useRef, useCallback } from 'react'
import { useSimulation } from './hooks/useSimulation'
import SimCanvas    from './components/SimCanvas'
import ControlBar   from './components/ControlBar'
import TeamPanel    from './components/TeamPanel'
import SetupScreen      from './components/SetupScreen'
import GameHud          from './components/GameHud'
import CountdownOverlay from './components/CountdownOverlay'
import ScoredOverlay    from './components/ScoredOverlay'
import ResultScreen     from './components/ResultScreen'
import { makeDefaultGameConfig, resolveTeam, BLUE_ACCENT, RED_ACCENT, type GameConfig } from './game/gameConfig'

type Phase = 'setup' | 'match' | 'result'

export default function App() {
  const sim = useSimulation()

  const [phase,   setPhase]   = useState<Phase>('setup')
  const [config,  setConfig]  = useState<GameConfig>(makeDefaultGameConfig)
  const [winner,  setWinner]  = useState<'blue' | 'red' | null>(null)
  const [wentToOvertime, setWentToOvertime] = useState(false)
  const [dev,     setDev]     = useState(false)
  const [lightMode, setLightMode] = useState(false)
  const [focusedRobot, setFocusedRobot] = useState<number | null>(null)
  const [goFlash, setGoFlash] = useState(false)
  const [lastScorer, setLastScorer] = useState<'blue' | 'red' | null>(null)

  const overtimeBase = useRef<{ ours: number; theirs: number } | null>(null)
  const prevScore    = useRef<{ ours: number; theirs: number }>({ ours: 0, theirs: 0 })

  const s = sim.simState

  // ── Start / rematch ───────────────────────────────────────────
  const startMatch = useCallback(() => {
    const blue = resolveTeam(config.blue)
    const red  = resolveTeam(config.red)
    sim.configureMatch({ blueParams: blue.params, blueGk: blue.gkParams, redParams: red.params, redGk: red.gkParams })
    setWinner(null)
    setWentToOvertime(false)
    setLastScorer(null)
    setDev(false)
    overtimeBase.current = null
    prevScore.current = { ours: 0, theirs: 0 }
    setPhase('match')
  }, [config, sim])

  // ── Who just scored (drives the SCORED banner) ─────────────────
  useEffect(() => {
    if (phase !== 'match') return
    const prev = prevScore.current
    if (s.score.ours > prev.ours)        setLastScorer('blue')
    else if (s.score.theirs > prev.theirs) setLastScorer('red')
    prevScore.current = { ...s.score }
  }, [s.score.ours, s.score.theirs, phase])

  // ── "GO!" flash the instant the kickoff countdown reaches zero ──
  const prevCd = useRef(0)
  useEffect(() => {
    const cd = s.kickoffCountdown
    if (prevCd.current > 0 && cd === 0 && phase === 'match') {
      setGoFlash(true)
      const t = window.setTimeout(() => setGoFlash(false), 750)
      prevCd.current = cd
      return () => window.clearTimeout(t)
    }
    prevCd.current = cd
  }, [s.kickoffCountdown, phase])

  // ── Match-end detection (regulation → golden-goal overtime) ─────
  useEffect(() => {
    if (phase !== 'match') return
    if (s.time < config.durationSec) return

    if (s.score.ours !== s.score.theirs) {
      sim.pause()
      setWinner(s.score.ours > s.score.theirs ? 'blue' : 'red')
      setPhase('result')
      return
    }
    // Tied at full time → golden goal: next goal ends it.
    if (!overtimeBase.current) {
      overtimeBase.current = { ...s.score }
      setWentToOvertime(true)
      return
    }
    const base = overtimeBase.current
    if (s.score.ours > base.ours)        { sim.pause(); setWinner('blue'); setPhase('result') }
    else if (s.score.theirs > base.theirs) { sim.pause(); setWinner('red');  setPhase('result') }
  }, [s.time, s.score.ours, s.score.theirs, phase, config.durationSec, sim])

  // ────────────────────────────────────────────────────────────────
  if (phase === 'setup') {
    return <SetupScreen config={config} setConfig={setConfig} onStart={startMatch} />
  }

  const remaining = Math.max(0, config.durationSec - s.time)
  const overtime  = phase === 'match' && s.time >= config.durationSec && s.score.ours === s.score.theirs
  // SCORED banner shows during the post-goal kickoff walk (READY, countdown not yet running).
  const showScored = phase === 'match' && s.gc.gameState === 'READY' && s.kickoffCountdown === 0 && lastScorer !== null

  return (
    <div
      data-theme={dev && lightMode ? 'light' : 'dark'}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#060606]"
    >
      {dev ? (
        // ── Developer sandbox — Blue player tabs | field | Red player tabs ──
        <>
          <ControlBar
            simState={s}
            play={sim.play} pause={sim.pause} step={sim.step} reset={sim.reset}
            setSpeed={sim.setSpeed}
            setGameMode={sim.setGameMode}
            lightMode={lightMode}
            toggleTheme={() => setLightMode(m => !m)}
          />
          <div className="flex flex-1 overflow-hidden">
            <TeamPanel
              simState={s} team="ours" side="left" accent={BLUE_ACCENT} label={config.blue.name}
              setOverlay={sim.setOverlay} setBallStatic={sim.setBallStatic}
              onFocusChange={setFocusedRobot}
            />
            <div className="relative flex-1 overflow-hidden">
              <SimCanvas simState={s} focusedRobot={focusedRobot} dragBall={sim.dragBall} dragRobot={sim.dragRobot} dragEnemyRobot={sim.dragEnemyRobot} />
              <button
                onClick={() => setDev(false)}
                className="absolute right-3 top-3 z-20 rounded-lg border border-white/20 bg-black/60 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur hover:bg-black/80"
              >
                ← Back to Game
              </button>
            </div>
            <TeamPanel
              simState={s} team="enemy" side="right" accent={RED_ACCENT} label={config.red.name}
              setOverlay={sim.setEnemyOverlay} setBallStatic={sim.setBallStatic}
            />
          </div>
        </>
      ) : (
        // ── Clean game view ────────────────────────────────────────
        <div className="relative flex-1 overflow-hidden">
          <SimCanvas simState={s} focusedRobot={null} dragBall={sim.dragBall} dragRobot={sim.dragRobot} dragEnemyRobot={sim.dragEnemyRobot} />

          <GameHud
            blueName={config.blue.name}
            redName={config.red.name}
            score={s.score}
            remaining={remaining}
            overtime={overtime}
          />

          <div className="absolute right-3 top-3 z-20 flex gap-2">
            <button
              onClick={s.isPlaying ? sim.pause : sim.play}
              className="rounded-lg border border-white/15 bg-black/55 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur transition-colors hover:bg-black/75"
            >
              {s.isPlaying ? '⏸ Pause' : '▶ Play'}
            </button>
            <button
              onClick={() => setDev(true)}
              className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-mono text-white/55 backdrop-blur transition-colors hover:bg-black/70 hover:text-white/80"
              title="Open the developer sandbox"
            >
              Dev
            </button>
            <button
              onClick={() => { sim.pause(); setPhase('setup') }}
              className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-mono text-white/55 backdrop-blur transition-colors hover:bg-black/70 hover:text-white/80"
            >
              ✕ Quit
            </button>
          </div>

          <ScoredOverlay
            scorer={showScored ? lastScorer : null}
            name={lastScorer === 'blue' ? config.blue.name : config.red.name}
          />
          <CountdownOverlay count={s.kickoffCountdown} go={goFlash} />
        </div>
      )}

      {phase === 'result' && (
        <ResultScreen
          winner={winner}
          blueName={config.blue.name}
          redName={config.red.name}
          score={s.score}
          wentToOvertime={wentToOvertime}
          onRematch={startMatch}
          onSetup={() => setPhase('setup')}
        />
      )}
    </div>
  )
}
