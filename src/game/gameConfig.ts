// ================================================================
// GAME CONFIG — the pre-match setup layer that sits on top of the sim.
// Turns the simulator into a head-to-head match: both teams are
// configured up front (Easy layman sliders or Advanced raw params),
// then played out over a timed match with auto-goal scoring.
// ================================================================
import type { RobotParams, GoalkeeperParams, OverlaySettings } from '../simulation/types'
import { DEFAULT_PARAMS, DEFAULT_GK_PARAMS } from '../simulation/config'

// ----------------------------------------------------------------
// EASY MODE — 5 layman-friendly stats, each Low / Medium / High.
// A fair, symmetric abstraction: both teams draw from the same
// tables, so the only difference is the levels the player picks.
// ----------------------------------------------------------------
export type Level = 0 | 1 | 2
export const LEVELS: Level[] = [0, 1, 2]
export const LEVEL_LABELS = ['Low', 'Med', 'High'] as const

export interface EasySettings {
  speed:      Level  // how fast robots run
  power:      Level  // how hard they kick
  agility:    Level  // how fast they turn
  vision:     Level  // how wide they see
  aggression: Level  // how early they commit to the ball
}
export const DEFAULT_EASY: EasySettings = { speed: 1, power: 1, agility: 1, vision: 1, aggression: 1 }

export interface EasySliderMeta {
  key:   keyof EasySettings
  label: string
  icon:  string
  desc:  string
}
export const EASY_SLIDERS: EasySliderMeta[] = [
  { key: 'speed',      label: 'Speed',      icon: '🏃', desc: 'How fast the robots run across the field.' },
  { key: 'power',      label: 'Kick Power', icon: '⚽', desc: 'How hard they strike the ball.' },
  { key: 'agility',    label: 'Agility',    icon: '🌀', desc: 'How quickly they spin to face the ball and goal.' },
  { key: 'vision',     label: 'Vision',     icon: '👁️', desc: 'How wide their view is for spotting the ball.' },
  { key: 'aggression', label: 'Aggression', icon: '🔥', desc: 'How early they charge the ball instead of lining up.' },
]

// Value tables indexed by Level (Low, Med, High). Med ≈ the sim defaults.
const SPEED      = [0.8, 1.2, 1.8]   // striker chaseSpeed (m/s)
const POWER      = [1.0, 1.5, 2.5]   // striker shootingSpeed (m/s)
const AGILITY    = [0.8, 1.2, 2.4]   // rotationSpeed (rad/s)
const VISION_DEG = [70, 95, 140]     // fieldOfView (deg)
const AGGRO      = [0.45, 0.7, 1.3]  // chaseDistance (m)
const GK_SPEED   = [0.45, 0.6, 0.9]  // gk chaseSpeed (m/s)
const GK_RETREAT = [0.6, 0.8, 1.15]  // gk retreatSpeed (m/s)
const GK_POWER   = [1.0, 1.5, 2.5]   // gk kickSpeed (m/s)

const DEG = Math.PI / 180

export function easyToParams(e: EasySettings): RobotParams {
  return {
    ...DEFAULT_PARAMS,
    chaseSpeed:    SPEED[e.speed],
    shootingSpeed: POWER[e.power],
    rotationSpeed: AGILITY[e.agility],
    fieldOfView:   VISION_DEG[e.vision] * DEG,
    chaseDistance: AGGRO[e.aggression],
  }
}

export function easyToGkParams(e: EasySettings): GoalkeeperParams {
  return {
    ...DEFAULT_GK_PARAMS,
    chaseSpeed:    GK_SPEED[e.speed],
    retreatSpeed:  GK_RETREAT[e.speed],
    kickSpeed:     GK_POWER[e.power],
    rotationSpeed: AGILITY[e.agility],
    fieldOfView:   VISION_DEG[e.vision] * DEG,
  }
}

// ----------------------------------------------------------------
// TEAM SETUP — one per side. Either drives the easy sliders or holds
// a full set of advanced params, depending on `mode`.
// ----------------------------------------------------------------
export type TeamMode = 'easy' | 'advanced'

export interface TeamSetup {
  name:     string
  mode:     TeamMode
  easy:     EasySettings
  params:   RobotParams       // advanced striker params
  gkParams: GoalkeeperParams  // advanced goalkeeper params
}

export function makeTeamSetup(name: string): TeamSetup {
  return {
    name,
    mode:     'easy',
    easy:     { ...DEFAULT_EASY },
    params:   { ...DEFAULT_PARAMS },
    gkParams: { ...DEFAULT_GK_PARAMS },
  }
}

// Resolve a team's chosen mode down to the concrete params the sim needs.
export function resolveTeam(t: TeamSetup): { params: RobotParams; gkParams: GoalkeeperParams } {
  return t.mode === 'easy'
    ? { params: easyToParams(t.easy), gkParams: easyToGkParams(t.easy) }
    : { params: t.params, gkParams: t.gkParams }
}

// ----------------------------------------------------------------
// MATCH CONFIG
// ----------------------------------------------------------------
export interface GameConfig {
  durationSec: number
  blue:        TeamSetup
  red:         TeamSetup
}

export const DURATION_OPTIONS = [60, 120, 180, 300]

export function makeDefaultGameConfig(): GameConfig {
  return {
    durationSec: 120,
    blue: makeTeamSetup('Blue'),
    red:  makeTeamSetup('Red'),
  }
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// Team accent colours (match the field renderer: our team blue, enemy red).
export const BLUE_ACCENT = '#3b82f6'
export const RED_ACCENT  = '#ef4444'

// Clean, distraction-free field for match play — all debug overlays off.
export const CLEAN_OVERLAYS: OverlaySettings = {
  showFOVCone:             false,
  showOrientationArrow:    false,
  showChaseDistanceCircle: false,
  showAlignmentLine:       false,
  showShootAngleCone:      false,
  showTangentVector:       false,
  showRadialVector:        false,
  showBallVelocity:        false,
  showStateLabel:          false,
  showContactRange:        false,
}
