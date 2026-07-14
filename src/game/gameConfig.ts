// ================================================================
// GAME CONFIG — the pre-match setup layer on top of the sim.
// Both teams are configured up front (real parameter values, minus the
// "unfair" ones like movement speed which stay locked/equal), then the
// match is played out over a timed clock with auto-goal scoring.
// ================================================================
import type { RobotParams, GoalkeeperParams, OverlaySettings } from '../simulation/types'
import { DEFAULT_PARAMS, DEFAULT_GK_PARAMS, PARAM_META, type ParamMeta } from '../simulation/config'

// ----------------------------------------------------------------
// PLAYER-FACING PARAMS
// Players tune the ACTUAL values — but params that would make a match
// unfair (raw movement speed) are hidden and kept at the shared default
// for both teams, so neither side can simply out-run the other.
// ----------------------------------------------------------------
export const HIDDEN_PLAYER_PARAMS: (keyof RobotParams)[] = [
  'chaseSpeed',        // straight-line run speed — the big unfair lever
  'tangentialSpeed',   // orbit speed
  'radialSpeedFar',    // closing speed (far)
  'radialSpeedNear',   // closing speed (near)
  'radialSpeedDistance',
]

// The fair, strategy-flavoured params the player actually controls,
// shown with their real values/units (reusing the sim's slider metadata).
export const PLAYER_PARAM_META: ParamMeta[] = PARAM_META.filter(
  m => !HIDDEN_PLAYER_PARAMS.includes(m.key),
)

// ----------------------------------------------------------------
// TEAM SETUP — one per side. Holds the striker params the player tuned;
// goalkeeper params are derived so power/agility/vision stay consistent.
// ----------------------------------------------------------------
export interface TeamSetup {
  name:   string
  params: RobotParams
}

export function makeTeamSetup(name: string): TeamSetup {
  return { name, params: { ...DEFAULT_PARAMS } }
}

// Resolve a team's setup into the concrete striker + GK params the sim needs.
// Hidden speed params keep their defaults (identical for both teams).
export function resolveTeam(t: TeamSetup): { params: RobotParams; gkParams: GoalkeeperParams } {
  return {
    params: { ...t.params },
    gkParams: {
      ...DEFAULT_GK_PARAMS,
      kickSpeed:     t.params.shootingSpeed,
      rotationSpeed: t.params.rotationSpeed,
      fieldOfView:   t.params.fieldOfView,
    },
  }
}

// ----------------------------------------------------------------
// MATCH CONFIG
// ----------------------------------------------------------------
export interface GameConfig {
  durationSec: number
  useKickoff:  boolean   // enable the coin-flip + kickoff-freeze rule
  useTimeouts: boolean   // enable the trailing-team comeback timeout
  blue:        TeamSetup
  red:         TeamSetup
}

export const DURATION_OPTIONS = [60, 120, 180, 300]

export function makeDefaultGameConfig(): GameConfig {
  return {
    durationSec: 120,
    useKickoff:  true,
    useTimeouts: true,
    blue: makeTeamSetup('Blue'),
    red:  makeTeamSetup('Red'),
  }
}

// ----------------------------------------------------------------
// TIMEOUT — the trailing team's one comeback lever.
// Callable only in the post-goal window, only by the side that is strictly
// behind, once per match. They get TIMEOUT_SECONDS to re-tune at most
// TIMEOUT_MAX_CHANGES of their params — a targeted adaptation, not a respec.
// (Most params are strictly better when maxed, so an unlimited re-tune would
// just be an "undo" button; the change cap is what keeps it a real decision.)
// ----------------------------------------------------------------
export const TIMEOUT_SECONDS     = 60
export const TIMEOUT_MAX_CHANGES = 2

// Which side, if any, is strictly trailing right now.
export function trailingSide(score: { ours: number; theirs: number }): 'blue' | 'red' | null {
  if (score.ours   < score.theirs) return 'blue'
  if (score.theirs < score.ours)   return 'red'
  return null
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
