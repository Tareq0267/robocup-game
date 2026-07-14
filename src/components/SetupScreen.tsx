// Pre-match setup — a sequential wizard so the two teams never see each
// other's numbers: Blue tunes first, a handover screen, then Red tunes.
// Players control the ACTUAL parameter values; unfair params (speed) are
// hidden and shared.
import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { RobotParams } from '../simulation/types'
import type { GameConfig, TeamSetup } from '../game/gameConfig'
import {
  PLAYER_PARAM_META, DURATION_OPTIONS, formatDuration, BLUE_ACCENT, RED_ACCENT,
  TIMEOUT_SECONDS, TIMEOUT_MAX_CHANGES,
} from '../game/gameConfig'

interface Props {
  config:    GameConfig
  setConfig: Dispatch<SetStateAction<GameConfig>>
  onStart:   () => void
}

type Step = 'blue' | 'handover' | 'red'

// ── Real-value slider (mirrors the sim's parameter slider) ──────
function Slider({ label, value, unit, min, max, step, desc, accent, onChange }: {
  label: string; value: number; unit: string; min: number; max: number; step: number
  desc: string; accent: string; onChange: (v: number) => void
}) {
  return (
    <div className="rounded-lg bg-[#0f1117] p-2.5">
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-xs font-medium text-white">{label}</span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={value.toFixed(step < 0.1 ? 2 : 1)}
            min={min} max={max} step={step}
            onChange={e => onChange(parseFloat(e.target.value))}
            className="w-16 rounded border border-[#2a2a3e] bg-[#1a1a2e] px-1 py-0.5 text-right text-xs text-white focus:border-[#3b82f6] focus:outline-none"
          />
          <span className="w-8 text-[10px] text-[#6b7280]">{unit}</span>
        </div>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="h-1 w-full cursor-pointer"
        style={{ accentColor: accent }}
      />
      <div className="mt-1 text-[10px] leading-snug text-[#6b7280]">{desc}</div>
    </div>
  )
}

export default function SetupScreen({ config, setConfig, onStart }: Props) {
  const [step, setStep] = useState<Step>('blue')

  const updateTeam = (side: 'blue' | 'red', fn: (t: TeamSetup) => TeamSetup) =>
    setConfig(c => ({ ...c, [side]: fn(c[side]) }))

  // ── Handover: blank interstitial so Blue's picks leave the screen ──
  if (step === 'handover') {
    return (
      <div data-theme="dark" className="flex h-screen w-screen flex-col items-center justify-center bg-[#070707] text-center">
        <div className="result-rise flex flex-col items-center">
          <div className="mb-2 text-sm font-mono uppercase tracking-[0.3em] text-[#6b7280]">Blue is locked in</div>
          <div className="text-4xl font-black text-white">Pass the device to the</div>
          <div className="mt-1 text-5xl font-black" style={{ color: RED_ACCENT }}>Red player</div>
          <p className="mt-4 max-w-sm text-xs text-[#6b7280]">Blue's parameters are now hidden. Red, set yours without peeking.</p>
          <button
            onClick={() => setStep('red')}
            className="mt-8 rounded-xl border px-10 py-3 text-lg font-bold transition-all hover:scale-[1.02]"
            style={{ borderColor: RED_ACCENT + '80', background: RED_ACCENT + '22', color: RED_ACCENT }}
          >
            I'm Red — continue ▶
          </button>
        </div>
      </div>
    )
  }

  const side   = step  // 'blue' | 'red'
  const accent = side === 'blue' ? BLUE_ACCENT : RED_ACCENT
  const t      = config[side]
  const upd    = (fn: (t: TeamSetup) => TeamSetup) => updateTeam(side, fn)

  return (
    <div data-theme="dark" className="flex h-screen w-screen flex-col overflow-y-auto bg-[#070707]">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-6">

        {/* Title */}
        <div className="mb-4 text-center">
          <h1 className="text-2xl font-black tracking-tight text-white">⚽ RoboCup Match Setup</h1>
          <p className="mt-1 text-[11px] font-mono text-[#6b7280]">
            {side === 'blue' ? 'Step 1 of 2 · 3 v 3' : 'Step 2 of 2 · 3 v 3'}
          </p>
        </div>

        {/* Whose turn */}
        <div
          className="mb-4 flex items-center justify-center gap-2 rounded-xl border py-2.5"
          style={{ borderColor: accent + '55', background: accent + '12' }}
        >
          <span className="h-3 w-3 rounded-full" style={{ background: accent }} />
          <input
            value={t.name}
            onChange={e => upd(x => ({ ...x, name: e.target.value }))}
            maxLength={16}
            className="bg-transparent text-center text-lg font-bold focus:outline-none"
            style={{ color: accent, width: '9rem' }}
            spellCheck={false}
          />
          <span className="text-sm font-semibold text-white/70">— set your robots</span>
        </div>

        {/* Match length — only on the first (Blue) step */}
        {side === 'blue' && (
          <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#6b7280]">Match length</span>
            {DURATION_OPTIONS.map(d => {
              const active = config.durationSec === d
              return (
                <button
                  key={d}
                  onClick={() => setConfig(c => ({ ...c, durationSec: d }))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono transition-colors ${
                    active
                      ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#93c5fd]'
                      : 'border-[#2a2a2a] text-[#6b7280] hover:border-[#4b5563] hover:text-[#9ca3af]'
                  }`}
                >
                  {formatDuration(d)}
                </button>
              )
            })}
          </div>
        )}

        {/* Kickoff rule — only on the first (Blue) step */}
        {side === 'blue' && (
          <div className="mb-4 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#6b7280]">Kickoff rule</span>
              {[true, false].map(v => {
                const active = config.useKickoff === v
                return (
                  <button
                    key={String(v)}
                    onClick={() => setConfig(c => ({ ...c, useKickoff: v }))}
                    className={`rounded-lg border px-4 py-1.5 text-xs font-mono transition-colors ${
                      active
                        ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#93c5fd]'
                        : 'border-[#2a2a2a] text-[#6b7280] hover:border-[#4b5563] hover:text-[#9ca3af]'
                    }`}
                  >
                    {v ? 'On' : 'Off'}
                  </button>
                )
              })}
            </div>
            <span className="text-[10px] text-[#6b7280]">
              {config.useKickoff
                ? 'Coin toss decides who kicks off; the other team waits until the ball is kicked.'
                : 'No kickoff — both teams play from the whistle.'}
            </span>
          </div>
        )}

        {/* Timeouts — only on the first (Blue) step */}
        {side === 'blue' && (
          <div className="mb-4 flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#6b7280]">Timeouts</span>
              {[true, false].map(v => {
                const active = config.useTimeouts === v
                return (
                  <button
                    key={String(v)}
                    onClick={() => setConfig(c => ({ ...c, useTimeouts: v }))}
                    className={`rounded-lg border px-4 py-1.5 text-xs font-mono transition-colors ${
                      active
                        ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#93c5fd]'
                        : 'border-[#2a2a2a] text-[#6b7280] hover:border-[#4b5563] hover:text-[#9ca3af]'
                    }`}
                  >
                    {v ? 'On' : 'Off'}
                  </button>
                )
              })}
            </div>
            <span className="text-[10px] text-[#6b7280]">
              {config.useTimeouts
                ? `After a goal, the trailing team may call ONE ${TIMEOUT_SECONDS}s timeout to change any ${TIMEOUT_MAX_CHANGES} of their params.`
                : 'No timeouts — parameters are locked once the match starts.'}
            </span>
          </div>
        )}

        {/* Params */}
        <div className="space-y-2.5">
          {PLAYER_PARAM_META.map(meta => {
            const isAngle  = meta.unit === 'deg'
            const raw      = t.params[meta.key]
            const disp     = isAngle ? raw * 180 / Math.PI : raw
            const onChange = (v: number) =>
              upd(x => ({ ...x, params: { ...x.params, [meta.key]: (isAngle ? v * Math.PI / 180 : v) as RobotParams[typeof meta.key] } }))
            return (
              <Slider
                key={meta.key}
                label={meta.label} value={disp} unit={meta.unit}
                min={meta.min} max={meta.max} step={meta.step} desc={meta.desc}
                accent={accent} onChange={onChange}
              />
            )
          })}
        </div>

        {/* Nav */}
        <div className="mt-6 flex justify-center">
          {side === 'blue' ? (
            <button
              onClick={() => setStep('handover')}
              className="rounded-xl border px-10 py-3 text-lg font-bold transition-all hover:scale-[1.02]"
              style={{ borderColor: BLUE_ACCENT + '80', background: BLUE_ACCENT + '22', color: '#93c5fd' }}
            >
              Lock in & pass to Red ▶
            </button>
          ) : (
            <button
              onClick={onStart}
              className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-12 py-3 text-lg font-bold text-emerald-300 shadow-lg transition-all hover:scale-[1.02] hover:bg-emerald-500/25"
            >
              ▶ Start Match
            </button>
          )}
        </div>

      </div>
    </div>
  )
}
