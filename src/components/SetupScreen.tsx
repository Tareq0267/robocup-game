// Pre-match setup — a sequential wizard so the two teams never see each
// other's numbers: Blue tunes first, a handover screen, then Red tunes, and
// finally a neutral (grey) Game Setup page for the shared match rules.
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

type Step = 'blue' | 'handover' | 'red' | 'game'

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

// ── Grey pill used by every Game Setup choice ───────────────────
function Pill({ active, onClick, children }: {
  active: boolean; onClick: () => void; children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-4 py-1.5 text-xs font-mono transition-colors ${
        active
          ? 'border-[#9ca3af] bg-[#9ca3af]/15 text-white'
          : 'border-[#2a2a2a] text-[#6b7280] hover:border-[#4b5563] hover:text-[#9ca3af]'
      }`}
    >
      {children}
    </button>
  )
}

// ── One labelled rule row on the Game Setup page ────────────────
function Rule({ label, hint, children }: {
  label: string; hint: string; children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#101114] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-mono uppercase tracking-widest text-[#9ca3af]">{label}</span>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
      <p className="mt-2 text-[11px] leading-snug text-[#6b7280]">{hint}</p>
    </div>
  )
}

export default function SetupScreen({ config, setConfig, onStart }: Props) {
  const [step, setStep] = useState<Step>('blue')

  const updateTeam = (side: 'blue' | 'red', fn: (t: TeamSetup) => TeamSetup) =>
    setConfig(c => ({ ...c, [side]: fn(c[side]) }))

  // ── Game Setup: neutral grey page for the shared match rules ──
  if (step === 'game') {
    return (
      <div data-theme="dark" className="flex h-screen w-screen flex-col overflow-y-auto bg-[#0a0a0b]">
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-8">

          {/* Title */}
          <div className="mb-5 text-center">
            <h1 className="text-3xl font-black tracking-tight text-white">⚙ Game Setup</h1>
            <p className="mt-1 text-[11px] font-mono text-[#6b7280]">Step 3 of 3 · shared rules</p>
          </div>

          {/* Matchup */}
          <div className="mb-5 flex items-center justify-center gap-4 rounded-xl border border-white/10 bg-[#101114] py-4">
            <span className="text-xl font-black" style={{ color: BLUE_ACCENT }}>{config.blue.name}</span>
            <span className="text-xs font-mono uppercase tracking-widest text-[#6b7280]">vs</span>
            <span className="text-xl font-black" style={{ color: RED_ACCENT }}>{config.red.name}</span>
          </div>

          {/* Rules */}
          <div className="space-y-3">
            <Rule label="Match length" hint="How long regulation runs. A draw at full time goes to golden-goal overtime.">
              {DURATION_OPTIONS.map(d => (
                <Pill
                  key={d}
                  active={config.durationSec === d}
                  onClick={() => setConfig(c => ({ ...c, durationSec: d }))}
                >
                  {formatDuration(d)}
                </Pill>
              ))}
            </Rule>

            <Rule
              label="Kickoff rule"
              hint={config.useKickoff
                ? 'Coin toss decides who kicks off; the other team waits until the ball is kicked.'
                : 'No kickoff — both teams play from the whistle.'}
            >
              {[true, false].map(v => (
                <Pill
                  key={String(v)}
                  active={config.useKickoff === v}
                  onClick={() => setConfig(c => ({ ...c, useKickoff: v }))}
                >
                  {v ? 'On' : 'Off'}
                </Pill>
              ))}
            </Rule>

            <Rule
              label="Timeouts"
              hint={config.useTimeouts
                ? `After a goal, the trailing team may call ONE ${TIMEOUT_SECONDS}s timeout to change any ${TIMEOUT_MAX_CHANGES} of their parameters.`
                : 'No timeouts — parameters are locked once the match starts.'}
            >
              {[true, false].map(v => (
                <Pill
                  key={String(v)}
                  active={config.useTimeouts === v}
                  onClick={() => setConfig(c => ({ ...c, useTimeouts: v }))}
                >
                  {v ? 'On' : 'Off'}
                </Pill>
              ))}
            </Rule>
          </div>

          {/* Kick off */}
          <div className="mt-8">
            <button
              onClick={onStart}
              className="group w-full rounded-2xl border-2 border-emerald-500/60 bg-gradient-to-b from-emerald-500/25 to-emerald-600/10 py-7 text-4xl font-black uppercase tracking-[0.15em] text-emerald-200 shadow-[0_0_40px_-8px_rgba(16,185,129,0.5)] transition-all hover:scale-[1.02] hover:border-emerald-400 hover:text-white hover:shadow-[0_0_60px_-6px_rgba(16,185,129,0.75)] active:scale-[0.99]"
            >
              ▶ Start Game
            </button>
            <button
              onClick={() => setStep('red')}
              className="mx-auto mt-4 block text-[11px] font-mono text-[#6b7280] underline underline-offset-4 transition-colors hover:text-[#9ca3af]"
            >
              ◀ back to {config.red.name}'s parameters
            </button>
          </div>

        </div>
      </div>
    )
  }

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
            {side === 'blue' ? 'Step 1 of 3 · 3 v 3' : 'Step 2 of 3 · 3 v 3'}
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
              onClick={() => setStep('game')}
              className="rounded-xl border px-10 py-3 text-lg font-bold transition-all hover:scale-[1.02]"
              style={{ borderColor: RED_ACCENT + '80', background: RED_ACCENT + '22', color: '#fca5a5' }}
            >
              Lock in & continue ▶
            </button>
          )}
        </div>

      </div>
    </div>
  )
}
