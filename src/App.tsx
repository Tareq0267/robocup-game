import { useState, useEffect, useRef, useCallback } from 'react'
import { useSimulation } from './hooks/useSimulation'
import SimCanvas    from './components/SimCanvas'
import TeamPanel    from './components/TeamPanel'
import SetupScreen      from './components/SetupScreen'
import GameHud          from './components/GameHud'
import CountdownOverlay from './components/CountdownOverlay'
import ScoredOverlay    from './components/ScoredOverlay'
import CoinFlipOverlay  from './components/CoinFlipOverlay'
import TimeoutOverlay   from './components/TimeoutOverlay'
import ResultScreen     from './components/ResultScreen'
import { makeDefaultGameConfig, resolveTeam, trailingSide, BLUE_ACCENT, RED_ACCENT, type GameConfig } from './game/gameConfig'
import type { RobotParams } from './simulation/types'

type Phase = 'setup' | 'coinflip' | 'match' | 'result'

export default function App() {
  const sim = useSimulation()

  const [phase,   setPhase]   = useState<Phase>('setup')
  const [config,  setConfig]  = useState<GameConfig>(makeDefaultGameConfig)
  const [winner,  setWinner]  = useState<'blue' | 'red' | null>(null)
  const [wentToOvertime, setWentToOvertime] = useState(false)
  const [dev,     setDev]     = useState(false)
  const [focusedRobot, setFocusedRobot] = useState<number | null>(null)
  const [goFlash, setGoFlash] = useState(false)
  const [lastScorer, setLastScorer] = useState<'blue' | 'red' | null>(null)
  const [coinResult, setCoinResult] = useState<'ours' | 'theirs'>('ours')

  // ── Timeout: one per team per match, trailing side only ────────
  // liveParams tracks each team's CURRENT params — they drift from `config`
  // once a timeout is taken, and `config` stays pristine so a rematch starts
  // from the original setup rather than inheriting mid-match adjustments.
  const [timeoutUsed,   setTimeoutUsed]   = useState<{ blue: boolean; red: boolean }>({ blue: false, red: false })
  const [activeTimeout, setActiveTimeout] = useState<'blue' | 'red' | null>(null)
  const [liveParams,    setLiveParams]    = useState<{ blue: RobotParams; red: RobotParams } | null>(null)

  const overtimeBase = useRef<{ ours: number; theirs: number } | null>(null)
  const prevScore    = useRef<{ ours: number; theirs: number }>({ ours: 0, theirs: 0 })

  const s = sim.simState

  // ── Start / rematch ───────────────────────────────────────────
  // Kick a match off with the given side taking the kickoff.
  const beginMatch = useCallback((kickoffSide: 'ours' | 'theirs') => {
    const blue = resolveTeam(config.blue)
    const red  = resolveTeam(config.red)
    sim.configureMatch({
      blueParams: blue.params, blueGk: blue.gkParams,
      redParams:  red.params,  redGk:  red.gkParams,
      kickoffSide, useKickoff: config.useKickoff,
    })
    setWinner(null)
    setWentToOvertime(false)
    setLastScorer(null)
    setDev(false)
    setTimeoutUsed({ blue: false, red: false })
    setActiveTimeout(null)
    setLiveParams({ blue: blue.params, red: red.params })
    overtimeBase.current = null
    prevScore.current = { ours: 0, theirs: 0 }
    setPhase('match')
  }, [config, sim])

  // ── Timeout: freeze the match and open the panel ───────────────
  const callTimeout = useCallback((side: 'blue' | 'red') => {
    sim.pause()
    setActiveTimeout(side)
  }, [sim])

  // Apply the (at most 2) adjustments and un-pause. resume() is used rather
  // than play() so a running 3-2-1 kickoff countdown isn't skipped. The timeout
  // only changes striker params, so the team's goalkeeper params are carried
  // through unchanged (they are no longer derived from the striker).
  const endTimeout = useCallback((side: 'blue' | 'red', final: RobotParams) => {
    const resolved = resolveTeam({ ...config[side], params: final })
    sim.applyTeamParams(side === 'blue' ? 'ours' : 'enemy', resolved.params, resolved.gkParams)
    setLiveParams(p => (p ? { ...p, [side]: final } : p))
    setTimeoutUsed(u => ({ ...u, [side]: true }))
    setActiveTimeout(null)
    sim.resume()
  }, [sim, config])

  // With kickoff enabled, run the coin toss first; otherwise start straight away.
  const startMatch = useCallback(() => {
    if (config.useKickoff) {
      setCoinResult(Math.random() < 0.5 ? 'ours' : 'theirs')
      setPhase('coinflip')
    } else {
      beginMatch('ours')
    }
  }, [config.useKickoff, beginMatch])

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

  if (phase === 'coinflip') {
    return (
      <div data-theme="dark" className="relative h-screen w-screen overflow-hidden bg-[#060606]">
        <CoinFlipOverlay
          result={coinResult}
          blueName={config.blue.name}
          redName={config.red.name}
          onDone={() => beginMatch(coinResult)}
        />
      </div>
    )
  }

  const remaining = Math.max(0, config.durationSec - s.time)
  const kickoffCue = s.useKickoff && s.kickoffInProgress && s.gc.gameState === 'PLAY'
    ? {
        name:  s.gc.kickoffSide === 'ours' ? config.blue.name : config.red.name,
        color: s.gc.kickoffSide === 'ours' ? BLUE_ACCENT : RED_ACCENT,
      }
    : null
  const overtime  = phase === 'match' && s.time >= config.durationSec && s.score.ours === s.score.theirs
  // SCORED banner shows during the post-goal kickoff walk (READY, countdown not yet running).
  const showScored = phase === 'match' && s.gc.gameState === 'READY' && s.kickoffCountdown === 0 && lastScorer !== null

  // The post-goal window spans the walk-back AND the 3-2-1 — gameState stays
  // READY through both, flipping to PLAY only when the countdown hits zero.
  // Requiring lastScorer also excludes the opening kickoff (nobody has scored).
  const postGoal        = phase === 'match' && s.gc.gameState === 'READY' && lastScorer !== null
  const trailing        = trailingSide(s.score)   // at most one side is ever eligible
  const canCallTimeout  = config.useTimeouts && postGoal && activeTimeout === null
    && trailing !== null && !timeoutUsed[trailing]

  return (
    <div
      data-theme="dark"
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#060606]"
    >
      {dev ? (
        // ── Developer sandbox — Blue player tabs | field | Red player tabs ──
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
            kickoff={kickoffCue}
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

        </div>
      )}

      {/* Game-event overlays — shown in BOTH the clean view and the dev sandbox */}
      <ScoredOverlay
        scorer={showScored ? lastScorer : null}
        name={lastScorer === 'blue' ? config.blue.name : config.red.name}
      />
      <CountdownOverlay count={s.kickoffCountdown} go={goFlash} />

      {/* Timeout call — only the trailing team, only in the post-goal window */}
      {canCallTimeout && trailing && (
        <div className="absolute inset-x-0 bottom-8 z-40 flex justify-center">
          <button
            onClick={() => callTimeout(trailing)}
            className="rounded-xl border-2 px-6 py-3 text-sm font-bold uppercase tracking-wide shadow-2xl backdrop-blur transition-all hover:scale-105"
            style={{
              borderColor: trailing === 'blue' ? BLUE_ACCENT : RED_ACCENT,
              background:  (trailing === 'blue' ? BLUE_ACCENT : RED_ACCENT) + '33',
              color:       '#fff',
            }}
          >
            ⏱ {trailing === 'blue' ? config.blue.name : config.red.name} — call timeout
            <span className="ml-2 font-normal normal-case text-white/60">(1 left)</span>
          </button>
        </div>
      )}

      {activeTimeout && liveParams && (
        <TimeoutOverlay
          side={activeTimeout}
          name={activeTimeout === 'blue' ? config.blue.name : config.red.name}
          params={liveParams[activeTimeout]}
          onDone={final => endTimeout(activeTimeout, final)}
        />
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
