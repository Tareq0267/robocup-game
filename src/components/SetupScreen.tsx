// Pre-match setup — configure BOTH teams, pick match length, then kick off.
// Each team is either in Easy mode (5 layman stat toggles) or Advanced mode
// (the full parameter panel from the simulator).
import type { Dispatch, SetStateAction } from 'react'
import type { GameConfig, TeamSetup, Level, TeamMode } from '../game/gameConfig'
import {
  EASY_SLIDERS, LEVELS, LEVEL_LABELS, DURATION_OPTIONS, formatDuration,
  BLUE_ACCENT, RED_ACCENT,
} from '../game/gameConfig'
import ParameterPanel from './ParameterPanel'

interface Props {
  config:    GameConfig
  setConfig: Dispatch<SetStateAction<GameConfig>>
  onStart:   () => void
}

// ── Three-way Low / Med / High selector ─────────────────────────
function Segmented({ value, accent, onChange }: {
  value: Level; accent: string; onChange: (v: Level) => void
}) {
  return (
    <div className="flex gap-1">
      {LEVELS.map(l => {
        const active = value === l
        return (
          <button
            key={l}
            onClick={() => onChange(l)}
            className="flex-1 rounded border py-1 text-[11px] font-mono font-medium transition-colors"
            style={active
              ? { background: accent + '22', borderColor: accent, color: accent }
              : { borderColor: '#2a2a2a', color: '#6b7280' }}
          >
            {LEVEL_LABELS[l]}
          </button>
        )
      })}
    </div>
  )
}

export default function SetupScreen({ config, setConfig, onStart }: Props) {
  const updateTeam = (side: 'blue' | 'red', fn: (t: TeamSetup) => TeamSetup) =>
    setConfig(c => ({ ...c, [side]: fn(c[side]) }))

  function TeamCard({ side }: { side: 'blue' | 'red' }) {
    const t = config[side]
    const accent = side === 'blue' ? BLUE_ACCENT : RED_ACCENT
    const upd = (fn: (t: TeamSetup) => TeamSetup) => updateTeam(side, fn)

    return (
      <div
        className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-[#0d0d0d]"
        style={{ borderColor: accent + '55' }}
      >
        {/* Header: colour dot, editable name, mode toggle */}
        <div className="flex items-center gap-2 border-b px-3 py-2.5" style={{ borderColor: accent + '33' }}>
          <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ background: accent }} />
          <input
            value={t.name}
            onChange={e => upd(x => ({ ...x, name: e.target.value }))}
            maxLength={16}
            className="w-28 flex-shrink bg-transparent text-sm font-semibold text-white focus:outline-none"
            spellCheck={false}
          />
          <div className="ml-auto flex gap-1">
            {(['easy', 'advanced'] as TeamMode[]).map(m => {
              const active = t.mode === m
              return (
                <button
                  key={m}
                  onClick={() => upd(x => ({ ...x, mode: m }))}
                  className="rounded border px-2.5 py-1 text-[10px] font-mono capitalize transition-colors"
                  style={active
                    ? { background: accent + '22', borderColor: accent, color: accent }
                    : { borderColor: '#2a2a2a', color: '#6b7280' }}
                >
                  {m}
                </button>
              )
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col overflow-hidden" style={{ height: '46vh' }}>
          {t.mode === 'easy' ? (
            <div className="space-y-3.5 overflow-y-auto p-3.5">
              {EASY_SLIDERS.map(sl => (
                <div key={sl.key}>
                  <div className="mb-1 flex items-baseline justify-between">
                    <span className="text-xs font-medium text-white">
                      <span className="mr-1">{sl.icon}</span>{sl.label}
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: accent }}>
                      {LEVEL_LABELS[t.easy[sl.key]]}
                    </span>
                  </div>
                  <Segmented
                    value={t.easy[sl.key]}
                    accent={accent}
                    onChange={v => upd(x => ({ ...x, easy: { ...x.easy, [sl.key]: v } }))}
                  />
                  <div className="mt-1 text-[10px] leading-snug text-[#6b7280]">{sl.desc}</div>
                </div>
              ))}
            </div>
          ) : (
            <ParameterPanel
              params={t.params}
              gkParams={t.gkParams}
              setParam={(k, v) => upd(x => ({ ...x, params: { ...x.params, [k]: v } }))}
              setGKParam={(k, v) => upd(x => ({ ...x, gkParams: { ...x.gkParams, [k]: v } }))}
              hideTeamConfig
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <div data-theme="dark" className="flex h-screen w-screen flex-col overflow-y-auto bg-[#070707]">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-6">

        {/* Title */}
        <div className="mb-5 text-center">
          <h1 className="text-3xl font-black tracking-tight text-white">⚽ RoboCup <span className="text-white/40">Match Setup</span></h1>
          <p className="mt-1 text-xs font-mono text-[#6b7280]">Tune both teams, then kick off · 3 v 3</p>
        </div>

        {/* Match length */}
        <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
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

        {/* Team cards */}
        <div className="flex flex-col gap-4 md:flex-row">
          <TeamCard side="blue" />
          <TeamCard side="red" />
        </div>

        {/* Start */}
        <div className="mt-6 flex justify-center">
          <button
            onClick={onStart}
            className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-12 py-3 text-lg font-bold text-emerald-300 shadow-lg transition-all hover:scale-[1.02] hover:bg-emerald-500/25"
          >
            ▶ Start Match
          </button>
        </div>

      </div>
    </div>
  )
}
