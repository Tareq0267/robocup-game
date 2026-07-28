// Pre-match setup — a sequential wizard so the two teams never see each
// other's numbers: Blue tunes first, a handover screen, then Red tunes, and
// finally a neutral (grey) Game Setup page for the shared match rules.
// Players control the ACTUAL parameter values; unfair params (speed) are
// hidden and shared.
import { useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { RobotParams, GoalkeeperParams } from '../simulation/types'
import type { GameConfig, TeamSetup } from '../game/gameConfig'
import {
  PLAYER_PARAM_META, DURATION_OPTIONS, formatDuration, BLUE_ACCENT, RED_ACCENT,
  TIMEOUT_SECONDS, TIMEOUT_MAX_CHANGES, applySimSnapshot, isSimSnapshot,
} from '../game/gameConfig'
import {
  PARAM_META, ASSIST_PARAM_META, GK_PARAM_META, GK_BLOCK_PARAM_META,
  type ParamMeta, type GKParamMeta,
} from '../simulation/config'

type ParamView = 'simple' | 'advanced'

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

// ── Section header for an Advanced-view parameter group ─────────
function GroupHeader({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <div className="pt-3 text-[10px] font-mono uppercase tracking-widest" style={{ color }}>
      {children}
    </div>
  )
}

// Render a list of sliders bound to some numeric-keyed object (params or
// gkParams). `deg` metas are shown/edited in degrees but stored in radians.
function ParamSliders<Obj extends Record<string, number>, Meta extends { key: keyof Obj & string; label: string; unit: string; min: number; max: number; step: number; desc: string }>(
  { metas, obj, accent, write }: {
    metas: Meta[]; obj: Obj; accent: string
    write: (key: keyof Obj & string, raw: number) => void
  },
) {
  return (
    <>
      {metas.map(meta => {
        const isAngle = meta.unit === 'deg'
        const raw     = obj[meta.key]
        const disp    = isAngle ? raw * 180 / Math.PI : raw
        return (
          <Slider
            key={meta.key}
            label={meta.label} value={disp} unit={meta.unit}
            min={meta.min} max={meta.max} step={meta.step} desc={meta.desc}
            accent={accent}
            onChange={v => write(meta.key, isAngle ? v * Math.PI / 180 : v)}
          />
        )
      })}
    </>
  )
}

export default function SetupScreen({ config, setConfig, onStart }: Props) {
  const [step,      setStep]      = useState<Step>('blue')
  const [paramView, setParamView] = useState<ParamView>('simple')

  // Per-team import of a robocup-sim tuning snapshot. Each team imports THEIR
  // OWN JSON on their own page; only that team is touched. The box is cleared on
  // navigation so the next player never sees the previous one's paste.
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [importErr,  setImportErr]  = useState('')
  const [importMsg,  setImportMsg]  = useState('')

  // Navigate between wizard steps, wiping any import scratch state on the way.
  function goStep(next: Step) {
    setShowImport(false)
    setImportText(''); setImportErr(''); setImportMsg('')
    setStep(next)
  }

  const updateTeam = (side: 'blue' | 'red', fn: (t: TeamSetup) => TeamSetup) =>
    setConfig(c => ({ ...c, [side]: fn(c[side]) }))

  // Apply the pasted snapshot to ONE team. Any enemy/global fields in the JSON
  // are ignored — applySimSnapshot only reads `params` and `gkParams`.
  function applyImport(target: 'blue' | 'red') {
    let parsed: unknown
    try {
      parsed = JSON.parse(importText)
    } catch {
      setImportMsg('')
      setImportErr('Invalid JSON — paste a setup exported from the sim.')
      return
    }
    if (!isSimSnapshot(parsed)) {
      setImportMsg('')
      setImportErr('No "params" or "gkParams" found in that JSON.')
      return
    }
    updateTeam(target, base => applySimSnapshot(base, parsed))
    setImportErr('')
    setImportMsg('Loaded — your parameters now match the sim setup.')
  }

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
              onClick={() => goStep('red')}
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
            onClick={() => goStep('red')}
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

        {/* Import your own sim setup — applies to THIS team only */}
        <div className="mb-4">
          <button
            onClick={() => { setShowImport(v => !v); setImportErr(''); setImportMsg('') }}
            className="mx-auto flex items-center gap-1.5 rounded-lg border border-[#2a2a2a] px-3 py-1.5 text-[11px] font-mono text-[#9ca3af] transition-colors hover:border-[#4b5563] hover:text-white"
          >
            {showImport ? '✕ close' : '⬇ import from sim'}
          </button>

          {showImport && (
            <div className="mt-2 rounded-xl border p-3" style={{ borderColor: accent + '44', background: accent + '0c' }}>
              <p className="text-[11px] leading-snug text-[#8b93a7]">
                Paste your setup exported from the robocup-sim (its
                <span className="font-mono text-[#9ca3af]"> {'{ params, gkParams }'} </span>
                JSON). It sets <strong className="text-white">your</strong> robots to exactly the sim values — any enemy or
                match fields in the JSON are ignored.
              </p>
              <textarea
                value={importText}
                onChange={e => { setImportText(e.target.value); setImportErr(''); setImportMsg('') }}
                placeholder={'{\n  "params":   { "chaseDistance": 0.7, ... },\n  "gkParams": { "chaseThreshold": 1.0, ... }\n}'}
                spellCheck={false}
                className="mt-2 h-28 w-full resize-none rounded-lg border border-[#2a2a2a] bg-[#0a0a0b] p-2 font-mono text-[11px] leading-relaxed text-[#9ca3af] focus:border-[#4b5563] focus:outline-none"
              />
              {importErr && <p className="mt-1.5 font-mono text-[11px] text-[#ef4444]">{importErr}</p>}
              {importMsg && <p className="mt-1.5 font-mono text-[11px] text-emerald-400">{importMsg}</p>}
              <button
                onClick={() => applyImport(side)}
                disabled={!importText.trim()}
                className="mt-2 w-full rounded-lg border py-2 text-xs font-semibold text-white transition-colors disabled:opacity-40"
                style={{ borderColor: accent + '66', background: accent + '18' }}
              >
                Apply to {t.name}
              </button>
            </div>
          )}
        </div>

        {/* View toggle: Simple (fair subset) vs Advanced (every parameter) */}
        <div className="mb-3 flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#6b7280]">View</span>
            {(['simple', 'advanced'] as ParamView[]).map(v => (
              <button
                key={v}
                onClick={() => setParamView(v)}
                className={`rounded-lg border px-4 py-1.5 text-xs font-mono capitalize transition-colors ${
                  paramView === v
                    ? 'border-white/70 bg-white/10 text-white'
                    : 'border-[#2a2a2a] text-[#6b7280] hover:border-[#4b5563] hover:text-[#9ca3af]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-[#6b7280]">
            {paramView === 'simple'
              ? 'The fair set — movement speed stays equal for both teams.'
              : 'Every parameter, including speed, assist, and full goalkeeper control.'}
          </span>
        </div>

        {/* Params */}
        {paramView === 'simple' ? (
          <div className="space-y-2.5">
            <ParamSliders
              metas={PLAYER_PARAM_META}
              obj={t.params as unknown as Record<string, number>}
              accent={accent}
              write={(key, raw) =>
                upd(x => ({ ...x, params: { ...x.params, [key]: raw as RobotParams[keyof RobotParams] } }))}
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            <GroupHeader color={accent}>Strikers (P1 &amp; P2)</GroupHeader>
            <ParamSliders
              metas={PARAM_META as ParamMeta[]}
              obj={t.params as unknown as Record<string, number>}
              accent={accent}
              write={(key, raw) =>
                upd(x => ({ ...x, params: { ...x.params, [key]: raw as RobotParams[keyof RobotParams] } }))}
            />

            <GroupHeader color="#34d399">Assist</GroupHeader>
            <ParamSliders
              metas={ASSIST_PARAM_META as ParamMeta[]}
              obj={t.params as unknown as Record<string, number>}
              accent="#34d399"
              write={(key, raw) =>
                upd(x => ({ ...x, params: { ...x.params, [key]: raw as RobotParams[keyof RobotParams] } }))}
            />

            <GroupHeader color="#f97316">Goalkeeper</GroupHeader>
            <ParamSliders
              metas={GK_PARAM_META as GKParamMeta[]}
              obj={t.gkParams as unknown as Record<string, number>}
              accent="#f97316"
              write={(key, raw) =>
                upd(x => ({ ...x, gkParams: { ...x.gkParams, [key]: raw as GoalkeeperParams[keyof GoalkeeperParams] } }))}
            />

            <GroupHeader color="#fbbf24">GK — Adjust Block</GroupHeader>
            <ParamSliders
              metas={GK_BLOCK_PARAM_META as GKParamMeta[]}
              obj={t.gkParams as unknown as Record<string, number>}
              accent="#fbbf24"
              write={(key, raw) =>
                upd(x => ({ ...x, gkParams: { ...x.gkParams, [key]: raw as GoalkeeperParams[keyof GoalkeeperParams] } }))}
            />
          </div>
        )}

        {/* Nav */}
        <div className="mt-6 flex justify-center">
          {side === 'blue' ? (
            <button
              onClick={() => goStep('handover')}
              className="rounded-xl border px-10 py-3 text-lg font-bold transition-all hover:scale-[1.02]"
              style={{ borderColor: BLUE_ACCENT + '80', background: BLUE_ACCENT + '22', color: '#93c5fd' }}
            >
              Lock in & pass to Red ▶
            </button>
          ) : (
            <button
              onClick={() => goStep('game')}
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
