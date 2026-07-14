// ================================================================
// SIMULATION ENGINE — one tick per frame
// ================================================================

import { RobotState, GoalkeeperState, type Vec2, type Robot, type Ball, type Goal, type Court, type FieldZone, type SimState, type DebugData, type StateTransition, type GoalkeeperRobot, type GoalkeeperDebugData, type GcGameState, type GcSubState, type GcSubStateType } from './types'
import { getNextState, getInactiveState, computeAlignmentError, computeOrientationError, computeFovError, isOnCorrectSide, isAligned, isAtContactRange, isOrientationAligned, canSeeBall } from './stateMachine'
import { searchBehavior, idleBehavior, assistBehavior, chaseBehavior, repositionBehavior, radialAdjustBehavior, readyBehavior, shootBehavior, getTargetOrientation, moveToPointBehavior } from './behaviors'
import { goalieDecide, gkCanSeeBall, gkFovError, gkAlignmentError, ballInZone } from './goalkeeperStateMachine'
import { gkFindBallBehavior, gkRetreatBehavior, gkAdjustBlockBehavior, gkChaseBehavior, gkKickBehavior, gkTargetOrientation } from './goalkeeperBehaviors'
import { stepBall, contactImpulse, applyImpulse, resolveOverlapAll, separateCircles } from './physics'
import { add, scale, dist, rotateToward, normalize, sub, fromAng, dot, len, perpCCW } from './math'

const MAX_HISTORY = 50

// A robot is "contesting" the ball when it is within this margin of touching it.
// Slightly beyond contact range, so a robot that's a hair off the ball but still
// clearly fighting for it counts as part of the scrum.
const CONTEST_MARGIN = 0.20  // (m)

// A duel runs in two phases (see BallContest).
//
// STANDOFF: both robots genuinely shove, their impulses fight, and the ball
// grinds in place. This is the "conflict" — it is not faked, they really are
// deadlocked. Its length is rolled per duel so no two scraps look alike.
//
// The roll is SKEWED toward the short end rather than uniform: most challenges
// should be a quick scrap, with the occasional proper grind. A flat 0.5–5s roll
// averages 2.75s of two robots leaning on each other, which reads as the game
// hanging. Squaring the roll pulls the average down to ~2.0s while still letting
// the rare 4–5s war happen.
const STANDOFF_MIN  = 0.5  // (s)
const STANDOFF_MAX  = 5.0  // (s)
const STANDOFF_SKEW = 2    // >1 biases toward short duels

// BREAK: the winner has struck the ball and the loser is smothered — it can't
// push back while it's being out-muscled. Long enough for the ball to actually
// get away, otherwise the loser instantly knocks it back and the rally resumes.
const FOLLOW_THROUGH = 0.6  // (s)

// How fast the duel winner barges the loser sideways out of its driving lane.
// Must beat the loser's chase speed, or it just walks straight back in.
const BARGE_SPEED = 1.8  // (m/s)

// How much stronger a goalkeeper is in a duel inside its OWN penalty area.
// 3x => it wins ~75% of scraps at home, so beating the keeper is something you
// earn rather than a coin flip. At 1.0 keepers were trivially crossed up.
const GK_DUEL_EDGE = 3.0

// How far clear of the winner's lane the loser has to be shoved before the ball
// can be driven past it: enough that the ball no longer touches their body.
const ROBOT_RADIUS_CLEARANCE = 0.55  // (m)

// How far outside the field boundary robots are allowed to walk (to reach corner/sideline balls)
const ROBOT_FIELD_PADDING = 1.0

const EMPTY_STRIKER_DEBUG: DebugData = {
  distanceToBall:       0,
  alignmentError:       0,
  orientationError:     0,
  fovError:             0,
  canSeeBall:           false,
  isAligned:            false,
  isOnCorrectSide:      false,
  isAtShootDistance:    false,
  isOrientationAligned: false,
  tangentialDir:        null,
  radialDir:            null,
  targetOrientation:    null,
  stateHistory:         [],
}

// ----------------------------------------------------------------
// Adapters — convert between unified Robot and GoalkeeperRobot
// ----------------------------------------------------------------
function toGKRobot(r: Robot): GoalkeeperRobot {
  return { pos: r.pos, orientation: r.orientation, state: r.gkState, radius: r.radius, params: r.gkParams }
}

function fromGKRobot(r: Robot, gk: GoalkeeperRobot): Robot {
  return { ...r, pos: gk.pos, orientation: gk.orientation, gkState: gk.state }
}

// Kickoff positions for N strikers. First two use the tunable primary/secondary
// Y sliders exactly as before (reproduces 3v3 kickoff formation exactly when
// n===2); any additional assist slots (5v5) spread further back, symmetric
// about y=0, at a small X offset behind the primary/secondary line.
function strikerKickoffPositions(
  n: number, kx: number, primaryY: number, secondaryY: number, backSign: 1 | -1,
): { x: number; y: number }[] {
  const positions: { x: number; y: number }[] = []
  if (n >= 1) positions.push({ x: kx, y: primaryY })
  if (n >= 2) positions.push({ x: kx, y: secondaryY })
  const extra = n - 2
  if (extra > 0) {
    const SPACING = 1.6
    const EXTRA_X_OFFSET = 1.5
    for (let i = 0; i < extra; i++) {
      const offset = i - (extra - 1) / 2
      positions.push({ x: kx + backSign * EXTRA_X_OFFSET, y: offset * SPACING })
    }
  }
  return positions
}

// Reset to kickoff positions after a goal is manually scored.
// kickoffSide: 'ours' = we kick off (we conceded), 'theirs' = opponent kicks off (we scored).
export function makeKickoffState(
  state:       SimState,
  score:       { ours: number; theirs: number },
  kickoffSide: 'ours' | 'theirs',
): SimState {
  const gkIdx = state.robots.findIndex(r => r.role === 'goalkeeper')
  const strikerIdxs = state.robots.map((_, i) => i).filter(i => i !== gkIdx)
  if (gkIdx < 0 || strikerIdxs.length < 1) return state

  const { ourKickoffX, ourPrimaryY, ourSecondaryY, theirKickoffX, theirPrimaryY, theirSecondaryY } = state.team
  const kx  = kickoffSide === 'ours' ? ourKickoffX   : theirKickoffX
  const kpy = kickoffSide === 'ours' ? ourPrimaryY   : theirPrimaryY
  const ksy = kickoffSide === 'ours' ? ourSecondaryY : theirSecondaryY
  const gkPos = { x: state.fieldLayout.ownGoalArea.maxX, y: 0 }

  const strikerPositions = strikerKickoffPositions(strikerIdxs.length, kx, kpy, ksy, -1)
  const newRobots = [...state.robots]

  strikerIdxs.forEach((idx, rank) => {
    newRobots[idx] = {
      ...state.robots[idx],
      pos:         { ...strikerPositions[rank] },
      orientation: 0,
      state:       rank === 0 && kickoffSide === 'ours' ? RobotState.CHASING : RobotState.SEARCHING,
    }
  })
  newRobots[gkIdx] = {
    ...state.robots[gkIdx],
    pos:         { ...gkPos },
    orientation: 0,
    gkState:     GoalkeeperState.RETREAT,
  }

  return {
    ...state,
    score,
    robots:         newRobots,
    ball:           { ...state.ball, pos: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } },
    ballContest:    null,
    activeIndex:    strikerIdxs[0],
    swapTimer:      0,
    gkSwapCooldown: 0,
    debugs: state.robots.map(() => ({ ...EMPTY_STRIKER_DEBUG, stateHistory: [] })),
  }
}

// ----------------------------------------------------------------
// Kickoff walk targets — returns the destination for each robot index.
// Called every frame during gc.gameState === 'READY'.
// ----------------------------------------------------------------
function calcKickoffTargets(state: SimState): { x: number; y: number }[] {
  const gkIdx       = state.robots.findIndex(r => r.role === 'goalkeeper')
  const strikerIdxs = state.robots.map((_, i) => i).filter(i => i !== gkIdx)
  const { kickoffSide } = state.gc
  const { ourKickoffX, ourPrimaryY, ourSecondaryY, theirKickoffX, theirPrimaryY, theirSecondaryY } = state.team
  const kx  = kickoffSide === 'ours' ? ourKickoffX  : theirKickoffX
  const kpy = kickoffSide === 'ours' ? ourPrimaryY  : theirPrimaryY
  const ksy = kickoffSide === 'ours' ? ourSecondaryY : theirSecondaryY

  const targets: { x: number; y: number }[] = state.robots.map(() => ({ x: 0, y: 0 }))
  if (gkIdx >= 0) targets[gkIdx] = { x: state.fieldLayout.ownGoalArea.maxX, y: 0 }
  const strikerPositions = strikerKickoffPositions(strikerIdxs.length, kx, kpy, ksy, -1)
  strikerIdxs.forEach((idx, rank) => { targets[idx] = strikerPositions[rank] })
  return targets
}

// ----------------------------------------------------------------
// Enemy kickoff walk targets — X-mirror of our team's kickoff positions.
// ----------------------------------------------------------------
function calcEnemyKickoffTargets(state: SimState): { x: number; y: number }[] {
  const gkIdx       = state.enemyRobots.findIndex(r => r.role === 'goalkeeper')
  const strikerIdxs = state.enemyRobots.map((_, i) => i).filter(i => i !== gkIdx)
  const { kickoffSide } = state.gc
  const { ourKickoffX, ourPrimaryY, ourSecondaryY, theirKickoffX, theirPrimaryY, theirSecondaryY } = state.team
  // Mirror X: when enemy kicks off ('theirs'), they position like we do for 'ours'
  const kx  = kickoffSide === 'theirs' ? -ourKickoffX   : -theirKickoffX
  const kpy = kickoffSide === 'theirs' ? ourPrimaryY    : theirPrimaryY
  const ksy = kickoffSide === 'theirs' ? ourSecondaryY  : theirSecondaryY

  const targets: { x: number; y: number }[] = state.enemyRobots.map(() => ({ x: 0, y: 0 }))
  if (gkIdx >= 0) targets[gkIdx] = { x: state.fieldLayout.opponentGoalArea.minX, y: 0 }  // mirror of ownGoalArea.maxX
  const strikerPositions = strikerKickoffPositions(strikerIdxs.length, kx, kpy, ksy, 1)
  strikerIdxs.forEach((idx, rank) => { targets[idx] = strikerPositions[rank] })
  return targets
}

// ----------------------------------------------------------------
// Freekick target positions — mirrors GoToFreekickPosition::onRunning()
// Returns [primaryTarget, ...secondaryTargets] — index 0 (primary/active
// striker) is unused by callers today but kept for clarity; indices 1..N are
// the non-active strikers, spread symmetrically around the original
// secondary spot so 3v3 (exactly 1 non-active striker) is reproduced exactly.
// ----------------------------------------------------------------
function calcFreekickTargets(
  ball:           Ball,
  goal:           Goal,
  ownGoal:        Goal,
  freeKickSide:   'ours' | 'theirs',
  nonActiveCount: number,
): { x: number; y: number }[] {
  const ATTACK_DIST  = 0.7
  const DEFENSE_DIST = 1.9
  const fieldHalfLen = Math.abs(ownGoal.center.x)

  let primary:   { x: number; y: number }
  let secondary: { x: number; y: number }

  if (freeKickSide === 'ours') {
    // Attack: 0.7m behind ball toward opponent goal; secondary 1.5m further back at y=0
    const kickDir = Math.atan2(goal.center.y - ball.pos.y, goal.center.x - ball.pos.x)
    const px = ball.pos.x - ATTACK_DIST * Math.cos(kickDir)
    const py = ball.pos.y - ATTACK_DIST * Math.sin(kickDir)
    primary   = { x: px, y: py }
    secondary = { x: Math.max(ownGoal.center.x + 1.3, px - 1.5), y: 0 }
  } else {
    // Defense: 1.9m from ball on the goal→ball line; secondary spreads ±1m on Y
    const defDir = Math.atan2(ball.pos.y, ball.pos.x + fieldHalfLen)
    const px = ball.pos.x - DEFENSE_DIST * Math.cos(defDir)
    const py = ball.pos.y - DEFENSE_DIST * Math.sin(defDir)
    primary   = { x: px, y: py }
    secondary = { x: px, y: py > 0 ? py - 1.0 : py + 1.0 }
  }

  const targets: { x: number; y: number }[] = [primary]
  for (let i = 0; i < nonActiveCount; i++) {
    if (i === 0) { targets.push(secondary); continue }
    const extra = i - 1
    const side  = extra % 2 === 0 ? 1 : -1
    const step  = Math.floor(extra / 2) + 1
    targets.push({ x: secondary.x, y: secondary.y + side * step * 1.0 })
  }
  return targets
}

// ----------------------------------------------------------------
// Single-robot update — called once per striker robot per frame
// ----------------------------------------------------------------
function tickRobot(
  robot:       Robot,
  ball:        Ball,
  goal:        Goal,
  ownGoalX:    number,
  court:       Court,
  isActive:    boolean,
  dt:          number,
  time:        number,
  prevHistory: StateTransition[],
  fkOverride?: { frozen: boolean; target?: { x: number; y: number } },
): { robot: Robot; debug: DebugData } {

  const history = [...prevHistory]

  // ── Freekick override ──────────────────────────────────────
  if (fkOverride) {
    const velocity = fkOverride.frozen || !fkOverride.target
      ? { x: 0, y: 0 }
      : moveToPointBehavior(robot, fkOverride.target, robot.params.chaseSpeed)
    const state = fkOverride.frozen ? RobotState.IDLE : RobotState.ASSIST
    const overRobot = { ...robot, state }
    const rawPos = add(robot.pos, scale(velocity, dt))
    const hw = court.width / 2 - robot.radius + ROBOT_FIELD_PADDING
    const hh = court.height / 2 - robot.radius + ROBOT_FIELD_PADDING
    const pos = { x: Math.max(-hw, Math.min(hw, rawPos.x)), y: Math.max(-hh, Math.min(hh, rawPos.y)) }
    const targetOri = getTargetOrientation(overRobot, ball, goal)
    const orientation = targetOri === null
      ? robot.orientation + robot.params.rotationSpeed * dt
      : rotateToward(robot.orientation, targetOri, robot.params.rotationSpeed, dt)
    return {
      robot: { ...overRobot, pos, orientation },
      debug: { ...EMPTY_STRIKER_DEBUG, stateHistory: history },
    }
  }

  // ── 1. Determine next state ────────────────────────────────
  const { state: nextState, reason } = isActive
    ? getNextState(robot, ball, goal)
    : getInactiveState(robot, ball)

  if (nextState !== robot.state) {
    history.unshift({ time, from: robot.state, to: nextState, reason })
    if (history.length > MAX_HISTORY) history.pop()
  }

  const updatedRobot = { ...robot, state: nextState }

  // ── 2. Compute velocity ────────────────────────────────────
  let velocity = { x: 0, y: 0 }
  switch (nextState) {
    case RobotState.SEARCHING:    velocity = searchBehavior();                                         break
    case RobotState.IDLE:         velocity = idleBehavior();                                           break
    case RobotState.ASSIST:       velocity = assistBehavior(updatedRobot, ball, ownGoalX);              break
    case RobotState.CHASING:      velocity = chaseBehavior(updatedRobot, ball);                        break
    case RobotState.REPOSITIONING:velocity = repositionBehavior(updatedRobot, ball, goal);             break
    case RobotState.RADIAL_ADJUST:velocity = radialAdjustBehavior(updatedRobot, ball);                 break
    case RobotState.READY:        velocity = readyBehavior();                                          break
    case RobotState.SHOOTING:     velocity = shootBehavior(updatedRobot);                              break
  }

  // ── 3. Update position ─────────────────────────────────────
  const hw = court.width  / 2 - robot.radius + ROBOT_FIELD_PADDING
  const hh = court.height / 2 - robot.radius + ROBOT_FIELD_PADDING
  const rawPos = add(updatedRobot.pos, scale(velocity, dt))
  const clampedPos = {
    x: Math.max(-hw, Math.min(hw, rawPos.x)),
    y: Math.max(-hh, Math.min(hh, rawPos.y)),
  }

  // ── 4. Update orientation ──────────────────────────────────
  const targetOri = nextState === RobotState.SEARCHING
    ? null
    : getTargetOrientation(updatedRobot, ball, goal)

  const newOri = targetOri === null
    ? updatedRobot.orientation + robot.params.rotationSpeed * dt
    : rotateToward(updatedRobot.orientation, targetOri, robot.params.rotationSpeed, dt)

  const finalRobot = { ...updatedRobot, pos: clampedPos, orientation: newOri }

  // ── 5. Debug data ──────────────────────────────────────────
  const debug: DebugData = {
    distanceToBall:       dist(finalRobot.pos, ball.pos),
    alignmentError:       computeAlignmentError(finalRobot, ball, goal),
    orientationError:     computeOrientationError(finalRobot, ball),
    fovError:             computeFovError(finalRobot, ball),
    canSeeBall:           canSeeBall(finalRobot, ball),
    isAligned:            isAligned(finalRobot, ball, goal),
    isOnCorrectSide:      isOnCorrectSide(finalRobot, ball, goal),
    isAtShootDistance:    isAtContactRange(finalRobot, ball),
    isOrientationAligned: isOrientationAligned(finalRobot, ball),
    tangentialDir: nextState === RobotState.REPOSITIONING
      ? scale(velocity, 1 / (finalRobot.params.tangentialSpeed || 1)) : null,
    radialDir: nextState === RobotState.RADIAL_ADJUST
      ? scale(velocity, 1 / (finalRobot.params.radialSpeedFar || 1)) : null,
    targetOrientation: targetOri,
    stateHistory:      history,
  }

  return { robot: finalRobot, debug }
}

// ----------------------------------------------------------------
// Goalkeeper tick — independent from striker logic
// ----------------------------------------------------------------
function tickGoalkeeper(
  gk:          GoalkeeperRobot,
  ball:        Ball,
  ownGoal:     Goal,
  court:       Court,
  state:       SimState,
  dt:          number,
  time:        number,
  prevHistory: StateTransition[],
  fkOverride?: { frozen: boolean; target?: { x: number; y: number } },
): { gk: GoalkeeperRobot; debug: GoalkeeperDebugData } {
  const history = [...prevHistory]

  // ── Freekick / penalty override ───────────────────────────
  // Mirrors GoalKeeperFreekick BT: GoToGoalBlockingPosition (frozen in STOP/SET)
  if (fkOverride) {
    const velocity = fkOverride.frozen || !fkOverride.target
      ? { x: 0, y: 0 }
      : (() => {
          const d = dist(gk.pos, fkOverride.target!)
          if (d < 0.05) return { x: 0, y: 0 }
          return scale(normalize(sub(fkOverride.target!, gk.pos)), Math.min(0.1, d * 3))
        })()
    const hw = court.width  / 2 - gk.radius + ROBOT_FIELD_PADDING
    const hh = court.height / 2 - gk.radius + ROBOT_FIELD_PADDING
    const rawPos = add(gk.pos, scale(velocity, dt))
    const pos = { x: Math.max(-hw, Math.min(hw, rawPos.x)), y: Math.max(-hh, Math.min(hh, rawPos.y)) }
    const targetOri = gkTargetOrientation(gk, ball)
    const orientation = targetOri === null
      ? gk.orientation + gk.params.rotationSpeed * dt
      : rotateToward(gk.orientation, targetOri, gk.params.rotationSpeed, dt)
    const finalGk = { ...gk, pos, orientation }
    return {
      gk: finalGk,
      debug: {
        distanceToBall:    dist(finalGk.pos, ball.pos),
        canSeeBall:        gkCanSeeBall(finalGk, ball),
        fovError:          gkFovError(finalGk, ball),
        ballInPenaltyArea: ballInZone(ball, state.fieldLayout.ownPenaltyArea),
        alignmentError:    gkAlignmentError(finalGk, ball),
        stateHistory:      history,
      },
    }
  }

  // ── 1. Decide next state ───────────────────────────────────
  const { state: nextState, reason } = goalieDecide(gk, ball, state.fieldLayout.ownPenaltyArea, state.fieldLayout.ownGoalArea)

  if (nextState !== gk.state) {
    history.unshift({ time, from: gk.state as string, to: nextState as string, reason } as StateTransition)
    if (history.length > 50) history.pop()
  }

  const updatedGk = { ...gk, state: nextState }

  // ── 2. Compute velocity ────────────────────────────────────
  let velocity: { x: number; y: number } = { x: 0, y: 0 }
  switch (nextState) {
    case GoalkeeperState.FIND_BALL:    velocity = gkFindBallBehavior(updatedGk, ball, ownGoal, state.fieldLayout.ownPenaltyArea); break
    case GoalkeeperState.RETREAT:      velocity = gkRetreatBehavior(updatedGk, ball, ownGoal, state.fieldLayout.ownPenaltyArea); break
    case GoalkeeperState.ADJUST_BLOCK: velocity = gkAdjustBlockBehavior(updatedGk, ball, ownGoal, ballInZone(ball, state.fieldLayout.ownPenaltyArea), state.fieldLayout.ownGoalArea); break
    case GoalkeeperState.CHASE:        velocity = gkChaseBehavior(updatedGk, ball);              break
    case GoalkeeperState.KICK:         velocity = gkKickBehavior(updatedGk);                     break
  }

  // ── 3. Update position ─────────────────────────────────────
  const hw = court.width  / 2 - gk.radius + ROBOT_FIELD_PADDING
  const hh = court.height / 2 - gk.radius
  const rawPos = add(updatedGk.pos, scale(velocity, dt))
  const clampedPos = {
    x: Math.max(-hw, Math.min(hw, rawPos.x)),
    y: Math.max(-hh, Math.min(hh, rawPos.y)),
  }

  // ── 4. Update orientation ──────────────────────────────────
  const targetOri = nextState === GoalkeeperState.FIND_BALL
    ? null
    : gkTargetOrientation(updatedGk, ball)

  const newOri = targetOri === null
    ? updatedGk.orientation + gk.params.rotationSpeed * dt
    : rotateToward(updatedGk.orientation, targetOri, gk.params.rotationSpeed, dt)

  const finalGk = { ...updatedGk, pos: clampedPos, orientation: newOri }

  // ── 5. Debug ───────────────────────────────────────────────
  const debug: GoalkeeperDebugData = {
    distanceToBall:    dist(finalGk.pos, ball.pos),
    canSeeBall:        gkCanSeeBall(finalGk, ball),
    fovError:          gkFovError(finalGk, ball),
    ballInPenaltyArea: ballInZone(ball, state.fieldLayout.ownPenaltyArea),
    alignmentError:    gkAlignmentError(finalGk, ball),
    stateHistory:      history,
  }

  return { gk: finalGk, debug }
}

// ----------------------------------------------------------------
// Main tick — updates all three robots + ball + coordination
// ----------------------------------------------------------------
// rng is injectable purely so tests can drive the 50/50 duel deterministically
// (and check it really is 50/50). Gameplay just uses Math.random.
export function tick(state: SimState, dt: number, rng: () => number = Math.random): SimState {
  // ── Kickoff countdown (auto-play after goal when autoGoal is on) ──
  if (state.kickoffCountdown > 0) {
    const remaining = state.kickoffCountdown - dt
    if (remaining <= 0) {
      return {
        ...state,
        kickoffCountdown: 0,
        isPlaying:        true,
        ball:             { ...state.ball, isStatic: false },
        gc:               { ...state.gc, gameState: 'PLAY' as GcGameState },
      }
    }
    return { ...state, kickoffCountdown: remaining }
  }

  const { ball, goal, court, team, time, ownGoal } = state
  let robots: Robot[] = [...state.robots]

  // ── GK role swap (2 s cooldown) ───────────────────────────
  // Trigger: GK is farther from own goal than ALL strikers
  // Action: closest striker to own goal becomes the new GK
  let newGkSwapCooldown = Math.max(0, state.gkSwapCooldown - dt)

  if (newGkSwapCooldown <= 0) {
    const gkIdx = robots.findIndex(r => r.role === 'goalkeeper')
    const strikerIdxs = robots.map((_, i) => i).filter(i => i !== gkIdx)

    if (gkIdx >= 0 && strikerIdxs.length >= 1) {
      const gkDistToGoal = dist(robots[gkIdx].pos, ownGoal.center)
      const strikerDists = strikerIdxs.map(si => ({ idx: si, d: dist(robots[si].pos, ownGoal.center) }))
      const allStrikersCloser = strikerDists.every(sd => sd.d < gkDistToGoal)

      if (allStrikersCloser) {
        const newGk = strikerDists.reduce((best, sd) => sd.d < best.d ? sd : best)
        robots = [...robots]
        robots[gkIdx]      = { ...robots[gkIdx],      role: 'striker',    state: RobotState.SEARCHING }
        robots[newGk.idx]  = { ...robots[newGk.idx],  role: 'goalkeeper', state: RobotState.IDLE, gkState: GoalkeeperState.RETREAT }
        newGkSwapCooldown = 2.0
      }
    }
  }

  // ── Striker lead swap with hysteresis ─────────────────────
  const gkIdxNow       = robots.findIndex(r => r.role === 'goalkeeper')
  const strikerIdxsNow = robots.map((_, i) => i).filter(i => i !== gkIdxNow)

  const strikerDistsToBall = strikerIdxsNow.map(si => ({ idx: si, d: dist(robots[si].pos, ball.pos) }))
  const closerStrikerIdx   = strikerDistsToBall.reduce((best, sd) => sd.d < best.d ? sd : best).idx

  let newSwapTimer   = state.swapTimer
  let newActiveIndex = state.activeIndex
  // Ensure activeIndex points to a striker after a role swap
  if (robots[newActiveIndex]?.role !== 'striker') newActiveIndex = strikerIdxsNow[0]

  if (closerStrikerIdx !== newActiveIndex) {
    newSwapTimer += dt
    if (newSwapTimer >= team.roleSwapDelay) {
      newActiveIndex = closerStrikerIdx
      newSwapTimer   = 0
    }
  } else {
    newSwapTimer = 0
  }

  // Rank each non-active striker (0 = active, 1..N = the rest, in index order) —
  // used to pick a spread-out free-kick support target per robot.
  const strikerRankByIndex = new Map<number, number>()
  let nonActiveRank = 1
  for (const idx of strikerIdxsNow) {
    strikerRankByIndex.set(idx, idx === newActiveIndex ? 0 : nonActiveRank++)
  }

  // ── Kickoff walk (READY state) ───────────────────────────
  const isKickoffReady  = state.gc.gameState === 'READY'
  const kickoffTargets  = isKickoffReady ? calcKickoffTargets(state) : null

  // ── Freekick state ────────────────────────────────────────
  const fkActive = state.gc.subStateType === 'FREE_KICK'
  const fkFrozen = fkActive && (state.gc.subState === 'STOP' || state.gc.subState === 'SET')
  const fkMove   = fkActive && state.gc.subState === 'GET_READY'
  const fkTargets = fkMove
    ? calcFreekickTargets(ball, goal, ownGoal, state.gc.freeKickSide, strikerIdxsNow.length - 1)
    : null
  // GK goal-blocking target during GET_READY: 0.9m from goal line, centred
  // Mirrors GoToGoalBlockingPosition dist_to_goalline=0.9 (robotedge)
  const GK_FK_DIST = 0.9
  const gkFkTarget = fkMove ? { x: ownGoal.center.x + GK_FK_DIST, y: 0 } : undefined

  // ── Kickoff freeze ────────────────────────────────────────
  // While a kickoff is in progress (and we're actually in PLAY), the team
  // that is NOT kicking off is frozen in place — it holds position but still
  // rotates to watch the ball — until the kickoff team kicks it.
  const applyFreeze = state.useKickoff && state.kickoffInProgress && state.gc.gameState === 'PLAY'
  const frozenSide  = applyFreeze ? (state.gc.kickoffSide === 'ours' ? 'theirs' : 'ours') : null
  const ourFrozen   = frozenSide === 'ours'
  const enemyFrozen = frozenSide === 'theirs'

  // ── Tick each robot ────────────────────────────────────────
  const tickedRobots: Robot[]           = new Array(robots.length)
  const newDebugs:    DebugData[]       = new Array(robots.length)
  let   newGkDebug:   GoalkeeperDebugData = state.goalkeeperDebug

  for (let i = 0; i < robots.length; i++) {
    const penalized = state.gc.penalties[i] ?? false
    if (robots[i].role === 'goalkeeper') {
      const gkFkOvr = penalized
        ? { frozen: true }
        : ourFrozen ? { frozen: true }
        : kickoffTargets ? { frozen: false, target: kickoffTargets[i] }
        : fkActive ? { frozen: fkFrozen, target: gkFkTarget } : undefined
      const gkResult = tickGoalkeeper(
        toGKRobot(robots[i]), ball, ownGoal, court, state, dt, time,
        state.goalkeeperDebug.stateHistory,
        gkFkOvr,
      )
      tickedRobots[i] = fromGKRobot(robots[i], gkResult.gk)
      newDebugs[i]    = { ...EMPTY_STRIKER_DEBUG, stateHistory: state.debugs[i]?.stateHistory ?? [] }
      newGkDebug      = gkResult.debug
    } else {
      const isActive = newActiveIndex === i
      const strikerRank = strikerRankByIndex.get(i) ?? 0
      // During GET_READY the active striker (rank 0) plays normally so it can kick.
      // Non-active strikers (rank > 0) are sent to a spread-out support target.
      const fkOverride = penalized
        ? { frozen: true }
        : ourFrozen ? { frozen: true }
        : kickoffTargets ? { frozen: false, target: kickoffTargets[i] }
        : fkActive && (fkFrozen || strikerRank > 0)
          ? { frozen: fkFrozen, target: fkTargets?.[strikerRank] }
          : undefined
      const r = tickRobot(robots[i], ball, goal, ownGoal.center.x, court, isActive, dt, time, state.debugs[i]?.stateHistory ?? [], fkOverride)
      tickedRobots[i] = r.robot
      newDebugs[i]    = r.debug
    }
  }

  // ── Collision resolution (every pair) ─────────────────────
  const resolvedPositions = tickedRobots.map(r => r.pos)
  for (let a = 0; a < tickedRobots.length; a++) {
    for (let b = a + 1; b < tickedRobots.length; b++) {
      const [pa, pb] = separateCircles(resolvedPositions[a], tickedRobots[a].radius, resolvedPositions[b], tickedRobots[b].radius, court)
      resolvedPositions[a] = pa
      resolvedPositions[b] = pb
    }
  }

  const finalRobots: Robot[] = tickedRobots.map((r, i) => ({ ...r, pos: resolvedPositions[i] }))

  const KICKOFF_ARRIVAL = 0.25

  // ── Enemy team ────────────────────────────────────────────
  // Enemy attacks our ownGoal (left, -7); defends goal (right, +7).
  // Swap own/opponent penalty areas so GK state machine uses correct zones.
  let finalEnemyRobots: Robot[] = [...state.enemyRobots]
  let newEnemyActiveIndex    = state.enemyActiveIndex
  let newEnemySwapTimer      = state.enemySwapTimer
  let newEnemyGkSwapCooldown = state.enemyGkSwapCooldown
  let newEnemyDebugs: DebugData[]          = state.enemyDebugs
  let newEnemyGkDebug: GoalkeeperDebugData = state.enemyGoalkeeperDebug

  if (state.enemyMode === 'active') {
    const enemyFieldState: SimState = {
      ...state,
      fieldLayout: {
        ...state.fieldLayout,
        ownPenaltyArea:      state.fieldLayout.opponentPenaltyArea,
        ownGoalArea:         state.fieldLayout.opponentGoalArea,
        opponentPenaltyArea: state.fieldLayout.ownPenaltyArea,
        opponentGoalArea:    state.fieldLayout.ownGoalArea,
      },
    }
    const enemyDefenseGoal = goal     // right goal (+7) — enemy GK defends this
    const enemyAttackGoal  = ownGoal  // left goal  (-7) — enemy shoots at this

    // GK swap (same logic, measuring distance to enemy's defence goal)
    let eGkCooldown = Math.max(0, state.enemyGkSwapCooldown - dt)
    let eRobots: Robot[] = [...state.enemyRobots]
    if (eGkCooldown <= 0) {
      const egkIdx = eRobots.findIndex(r => r.role === 'goalkeeper')
      const eSIdxs = eRobots.map((_, i) => i).filter(i => i !== egkIdx)
      if (egkIdx >= 0 && eSIdxs.length >= 1) {
        const gkD = dist(eRobots[egkIdx].pos, enemyDefenseGoal.center)
        const eStrikerDists = eSIdxs.map(si => ({ idx: si, d: dist(eRobots[si].pos, enemyDefenseGoal.center) }))
        if (eStrikerDists.every(sd => sd.d < gkD)) {
          const newGk = eStrikerDists.reduce((best, sd) => sd.d < best.d ? sd : best)
          eRobots = [...eRobots]
          eRobots[egkIdx]     = { ...eRobots[egkIdx],     role: 'striker',    state: RobotState.SEARCHING }
          eRobots[newGk.idx]  = { ...eRobots[newGk.idx], role: 'goalkeeper', state: RobotState.IDLE, gkState: GoalkeeperState.RETREAT }
          eGkCooldown = 2.0
        }
      }
    }
    newEnemyGkSwapCooldown = eGkCooldown

    // Striker swap
    const egkNow = eRobots.findIndex(r => r.role === 'goalkeeper')
    const eSNow  = eRobots.map((_, i) => i).filter(i => i !== egkNow)
    const eDistsToBall = eSNow.map(si => ({ idx: si, d: dist(eRobots[si].pos, ball.pos) }))
    const eCloser = eDistsToBall.reduce((best, sd) => sd.d < best.d ? sd : best).idx
    if (eRobots[newEnemyActiveIndex]?.role !== 'striker') newEnemyActiveIndex = eSNow[0]
    if (eCloser !== newEnemyActiveIndex) {
      newEnemySwapTimer += dt
      if (newEnemySwapTimer >= team.roleSwapDelay) { newEnemyActiveIndex = eCloser; newEnemySwapTimer = 0 }
    } else { newEnemySwapTimer = 0 }

    // Kickoff walk targets for enemy
    const eKickoffTargets = isKickoffReady ? calcEnemyKickoffTargets(state) : null

    // Tick each enemy robot
    const tickedE: Robot[]     = new Array(eRobots.length)
    const eDbgs:   DebugData[] = new Array(eRobots.length)
    for (let i = 0; i < eRobots.length; i++) {
      if (eRobots[i].role === 'goalkeeper') {
        const eGkOvr = enemyFrozen
          ? { frozen: true }
          : eKickoffTargets
          ? { frozen: false, target: eKickoffTargets[i] }
          : undefined
        const res = tickGoalkeeper(
          toGKRobot(eRobots[i]), ball, enemyDefenseGoal, court,
          enemyFieldState, dt, time,
          state.enemyGoalkeeperDebug.stateHistory,
          eGkOvr,
        )
        tickedE[i]       = fromGKRobot(eRobots[i], res.gk)
        eDbgs[i]         = { ...EMPTY_STRIKER_DEBUG, stateHistory: state.enemyDebugs[i]?.stateHistory ?? [] }
        newEnemyGkDebug  = res.debug
      } else {
        const isEActive   = newEnemyActiveIndex === i
        const eFkOverride = enemyFrozen
          ? { frozen: true }
          : eKickoffTargets
          ? { frozen: false, target: eKickoffTargets[i] }
          : undefined
        const res = tickRobot(
          eRobots[i], ball, enemyAttackGoal, enemyDefenseGoal.center.x, court,
          isEActive, dt, time,
          state.enemyDebugs[i]?.stateHistory ?? [],
          eFkOverride,
        )
        tickedE[i] = res.robot
        eDbgs[i]   = res.debug
      }
    }

    // Intra-enemy collision (every pair)
    const eResolvedPositions = tickedE.map(r => r.pos)
    for (let a = 0; a < tickedE.length; a++) {
      for (let b = a + 1; b < tickedE.length; b++) {
        const [pa, pb] = separateCircles(eResolvedPositions[a], tickedE[a].radius, eResolvedPositions[b], tickedE[b].radius, court)
        eResolvedPositions[a] = pa
        eResolvedPositions[b] = pb
      }
    }
    finalEnemyRobots = tickedE.map((r, i) => ({ ...r, pos: eResolvedPositions[i] }))
    newEnemyDebugs = eDbgs
  }

  // Cross-team collision (our finalRobots vs enemy — only when enemy is present)
  let crossOur   = [...finalRobots]
  let crossEnemy = [...finalEnemyRobots]
  if (state.enemyMode !== 'off') {
    for (let oi = 0; oi < crossOur.length; oi++) {
      for (let ei = 0; ei < crossEnemy.length; ei++) {
        const [np, ne] = separateCircles(crossOur[oi].pos, crossOur[oi].radius, crossEnemy[ei].pos, crossEnemy[ei].radius, court)
        crossOur[oi]   = { ...crossOur[oi],   pos: np }
        crossEnemy[ei] = { ...crossEnemy[ei], pos: ne }
      }
    }
    finalEnemyRobots = crossEnemy
  }
  const trueFinalRobots = crossOur

  // ── Ball physics ──────────────────────────────────────────
  const activeRobot  = trueFinalRobots[newActiveIndex]
  const gkFinalRobot = trueFinalRobots.find(r => r.role === 'goalkeeper')!
  const activeVel    = activeRobot.state === RobotState.SHOOTING ? shootBehavior(activeRobot) : { x: 0, y: 0 }
  const gkVel        = gkFinalRobot.gkState === GoalkeeperState.KICK
    ? gkKickBehavior(toGKRobot(gkFinalRobot))
    : { x: 0, y: 0 }

  // Gather every kick/shoot contact from BOTH teams and sum each team's push.
  // Summing (rather than applying team-by-team) keeps the result independent of
  // processing order, so neither side wins ties just by being handled last.
  const sumPush = (list: (Vec2 | null)[]): Vec2 =>
    list.reduce<Vec2>((acc, v) => (v ? add(acc, v) : acc), { x: 0, y: 0 })

  // Keep the robot alongside its impulse: the duel loser is excluded from the
  // ball's overlap resolution below, so the winner can shove the ball THROUGH it.
  const contact = (r: Robot, v: Vec2) => {
    const imp = contactImpulse(ball, r, v)
    return imp ? [{ robot: r, impulse: imp }] : []
  }

  const ourContacts: { robot: Robot; impulse: Vec2 }[] = [
    ...(activeRobot.state === RobotState.SHOOTING     ? contact(activeRobot,  activeVel) : []),
    ...(gkFinalRobot.gkState === GoalkeeperState.KICK ? contact(gkFinalRobot, gkVel)     : []),
  ]

  const enemyContacts: { robot: Robot; impulse: Vec2 }[] = []
  if (state.enemyMode === 'active') {
    const eActive = finalEnemyRobots[newEnemyActiveIndex]
    const eGk     = finalEnemyRobots.find(r => r.role === 'goalkeeper')
    if (eActive.state === RobotState.SHOOTING)       enemyContacts.push(...contact(eActive, shootBehavior(eActive)))
    if (eGk && eGk.gkState === GoalkeeperState.KICK) enemyContacts.push(...contact(eGk,     gkKickBehavior(toGKRobot(eGk))))
  }

  const ourNet   = sumPush(ourContacts.map(c => c.impulse))
  const enemyNet = sumPush(enemyContacts.map(c => c.impulse))

  // ── 50/50 duel ────────────────────────────────────────────────
  // When strikers from both teams crowd the ball they deadlock: each shoots it
  // at the other, who is standing right there and shoots it straight back. The
  // ball ping-pongs on the spot forever and neither side can clear it. (They
  // rarely shoot on the SAME frame, so this can't be detected from cancelling
  // impulses — it has to be detected from both teams simply being ON the ball.)
  //
  // A duel therefore runs in two phases. First a real STANDOFF: both keep
  // shoving, the impulses fight, the ball grinds. Then the coin lands and the
  // winner BREAKS through — it strikes the ball and out-muscles the loser, whose
  // push is smothered while it's shoved off. Nobody ever phases through anybody:
  // the loser stays a solid body the whole time, so the ball can still cannon off
  // it. The duel is won by out-muscling, not by passing through.
  const contenders = (list: Robot[]) =>
    list.filter(r => dist(r.pos, ball.pos) <= r.radius + ball.radius + CONTEST_MARGIN)

  const ourContenders   = contenders(trueFinalRobots)
  const enemyContenders = state.enemyMode === 'active' ? contenders(finalEnemyRobots) : []
  const contesting      = ourContenders.length > 0 && enemyContenders.length > 0

  // Duel strength = the best kick among the robots on the ball — EXCEPT that a
  // goalkeeper defending its own penalty area is NOT a coin flip. That is the
  // entire point of a keeper: an attacker who reaches it should usually be
  // repelled, not win the ball half the time. Without this edge, beating the
  // keeper was 50/50 and they were trivial to cross up.
  const strength = (list: Robot[], ownArea: FieldZone) => list.reduce((best, r) => {
    const base = r.role === 'goalkeeper' ? r.gkParams.kickSpeed : r.params.shootingSpeed
    const home = r.role === 'goalkeeper' && ballInZone(ball, ownArea)
    return Math.max(best, base * (home ? GK_DUEL_EDGE : 1))
  }, 0)

  let contest = state.ballContest
  let justWon = false

  if (!contesting) {
    contest = null                  // only one team on the ball — possession settled
  } else if (!contest) {
    // A new scrum: roll the winner now, but keep it secret — the standoff plays
    // out first, so the players see a genuine fight rather than an instant result.
    const ourStr   = strength(ourContenders,   state.fieldLayout.ownPenaltyArea)
    const enemyStr = strength(enemyContenders, state.fieldLayout.opponentPenaltyArea)
    const total    = ourStr + enemyStr
    const pOurs    = total > 1e-9 ? ourStr / total : 0.5
    const winner   = rng() < pOurs ? 'ours' : 'enemy'
    // Roll this scrap's length — skewed short, so most are quick and the long
    // grinds are the exception rather than the rule.
    const standoff = STANDOFF_MIN + Math.pow(rng(), STANDOFF_SKEW) * (STANDOFF_MAX - STANDOFF_MIN)
    contest = { winner, timer: standoff, resolved: false }
  } else {
    const timer = contest.timer - dt
    if (timer > 0) {
      contest = { ...contest, timer }
    } else if (!contest.resolved) {
      contest = { ...contest, resolved: true, timer: FOLLOW_THROUGH }  // standoff breaks
      justWon = true
    } else {
      contest = null                // follow-through done; a fresh duel may start
    }
  }

  // During the standoff BOTH teams push and their impulses genuinely fight.
  // Once it breaks, the loser is out-muscled and its push is smothered.
  const broken  = contest?.resolved === true
  const winNet  = broken ? (contest!.winner === 'ours' ? ourNet : enemyNet) : { x: 0, y: 0 }
  const impulse = broken ? winNet : add(ourNet, enemyNet)

  const ourTouching   = ourContacts.length   > 0
  const enemyTouching = enemyContacts.length > 0

  // Winning a duel has to DO something. A robot only has a push at all if it's
  // mid-kick — and a goalkeeper only kicks inside a 2° alignment window, so it
  // would routinely win the scrap and then just stand on the ball, conceding it
  // again on the next roll. That is precisely "the keeper always loses".
  //
  // So if the winner isn't already pushing, it strikes the ball on the break.
  // Its orientation faces the ball, so this drives the ball away from it: for a
  // striker that's toward the goal it attacks, and for a keeper it's a clearance
  // upfield, away from its own net.
  const duelKick = justWon && contest && len(winNet) < 0.01
    ? (() => {
        const winners = contest.winner === 'ours' ? ourContenders : enemyContenders
        const kicker  = winners.reduce((a, b) =>
          dist(a.pos, ball.pos) <= dist(b.pos, ball.pos) ? a : b)
        const power = kicker.role === 'goalkeeper'
          ? kicker.gkParams.kickSpeed
          : kicker.params.shootingSpeed
        return scale(fromAng(kicker.orientation), power * 1.5)
      })()
    : null

  // A team may only push the ball if it isn't the smothered loser.
  const pusherTouching = broken
    ? (contest!.winner === 'ours' ? ourTouching : enemyTouching)
    : (ourTouching || enemyTouching)

  let newBall = duelKick       ? applyImpulse(ball, duelKick)
              : pusherTouching ? applyImpulse(ball, impulse)
              : ball

  // EVERY robot is a solid body, always — including a duel loser. Letting the
  // ball phase through the loser did break the deadlock, but it looked fake, and
  // it isn't what wins a duel anyway: the winner wins by OUT-MUSCLING, not by the
  // ball ghosting through a body.
  //
  // So the break is a shoulder-barge. The loser is shoved sideways out of the
  // winner's lane (and smothered, so it can't push back), which opens a gap for
  // the winner to drive the ball through under completely normal physics. No
  // phasing, no trick shot — the ball is never allowed inside anyone.
  const barge = (losers: Robot[], attackAng: number) => {
    const lane  = fromAng(attackAng)              // the winner's driving line
    const side  = perpCCW(lane)
    const clear = ROBOT_RADIUS_CLEARANCE
    const moved = new Map<Robot, Vec2>()
    for (const L of losers) {
      const rel     = sub(L.pos, ball.pos)
      const lateral = dot(rel, side)
      const dir     = lateral >= 0 ? 1 : -1       // shove them the way they already lean
      const deficit = clear - Math.abs(lateral)
      if (deficit <= 0) continue                  // already out of the lane
      const stepLen = Math.min(BARGE_SPEED * dt, deficit)
      moved.set(L, add(L.pos, scale(side, dir * stepLen)))
    }
    return moved
  }

  let bargedOur   = trueFinalRobots
  let bargedEnemy = finalEnemyRobots
  if (broken && contest) {
    const winners = contest.winner === 'ours' ? ourContenders : enemyContenders
    // A GOALKEEPER IS NEVER BARGED. It can lose a duel — it gets smothered and
    // can't kick the ball clear — but it holds its ground and keeps blocking.
    // Shoving a keeper out of its own goal made them trivial to beat: win one
    // coin flip on the edge of the box and you walk the ball into an empty net.
    const losers  = (contest.winner === 'ours' ? enemyContenders : ourContenders)
      .filter(r => r.role !== 'goalkeeper')
    const kicker  = winners.reduce((a, b) => dist(a.pos, ball.pos) <= dist(b.pos, ball.pos) ? a : b)
    const shoved  = barge(losers, kicker.orientation)
    if (shoved.size > 0) {
      const apply = (list: Robot[]) => list.map(r => {
        const p = shoved.get(r)
        return p ? { ...r, pos: p } : r
      })
      if (contest.winner === 'ours') bargedEnemy = apply(finalEnemyRobots)
      else                           bargedOur   = apply(trueFinalRobots)
    }
  }
  finalEnemyRobots = bargedEnemy

  const overlapRobots = state.enemyMode !== 'off'
    ? [...bargedOur, ...bargedEnemy]
    : bargedOur
  newBall = resolveOverlapAll(newBall, overlapRobots)

  // Auto goal detection — check if ball would cross a goal line this frame
  if (state.autoGoal && !newBall.isStatic) {
    const halfLen = court.width / 2
    const goalHW  = state.goal.width / 2
    const px = newBall.pos.x + newBall.velocity.x * dt
    const py = newBall.pos.y + newBall.velocity.y * dt
    let goalScored: 'ours' | 'theirs' | null = null
    if (px >= halfLen  && Math.abs(py) <= goalHW) goalScored = 'ours'
    if (px <= -halfLen && Math.abs(py) <= goalHW) goalScored = 'theirs'
    if (goalScored) {
      const newScore = goalScored === 'ours'
        ? { ours: state.score.ours + 1, theirs: state.score.theirs }
        : { ours: state.score.ours,     theirs: state.score.theirs + 1 }
      const kickoffSide: 'ours' | 'theirs' = goalScored === 'ours' ? 'theirs' : 'ours'
      return {
        ...state,
        score:     newScore,
        isPlaying: true,
        ball:      { ...state.ball, pos: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, isStatic: true },
        ballContest: null,   // ball is reset — no duel to carry over
        // Conceding team kicks off next; re-arm the freeze if kickoff is enabled.
        kickoffInProgress: state.useKickoff,
        kickoffTimer:      0,
        gc: {
          ...state.gc,
          gameState:    'READY'     as GcGameState,
          kickoffSide,
          subStateType: 'NONE'      as GcSubStateType,
          subState:     'STOP'      as GcSubState,
        },
      }
    }
  }

  newBall = stepBall(newBall, court, dt, state.goal.width / 2, state.goal.depth)

  // ── Kickoff freeze release ────────────────────────────────
  // The non-kickoff team unfreezes once the ball is actually kicked (speed
  // threshold), or after a failsafe timeout so a passive kicker can't stall.
  let newKickoffInProgress = state.kickoffInProgress
  let newKickoffTimer      = state.kickoffTimer
  if (state.useKickoff && newKickoffInProgress && state.gc.gameState === 'PLAY') {
    newKickoffTimer += dt
    const ballSpeed = Math.sqrt(newBall.velocity.x ** 2 + newBall.velocity.y ** 2)
    if (ballSpeed > 0.15 || newKickoffTimer > 8) newKickoffInProgress = false
  }

  // Auto-pause once all robots (and enemy team when active) reach kickoff positions
  const enemyKickoffDone = state.enemyMode !== 'active' || !isKickoffReady || (() => {
    const t = calcEnemyKickoffTargets(state)
    return finalEnemyRobots.every((r, i) => dist(r.pos, t[i]) < KICKOFF_ARRIVAL)
  })()
  const kickoffDone = kickoffTargets !== null &&
    trueFinalRobots.every((r, i) => dist(r.pos, kickoffTargets[i]) < KICKOFF_ARRIVAL) &&
    enemyKickoffDone

  return {
    ...state,
    robots:               bargedOur,   // barge must persist, exactly as the enemy's does
    debugs:               newDebugs,
    goalkeeperDebug:      newGkDebug,
    activeIndex:          newActiveIndex,
    swapTimer:            newSwapTimer,
    gkSwapCooldown:       newGkSwapCooldown,
    ball:                 newBall,
    ballContest:          contest,
    time:                 time + dt,
    isPlaying:            kickoffDone && !state.autoGoal ? false : state.isPlaying,
    kickoffCountdown:     kickoffDone && state.autoGoal ? 3 : state.kickoffCountdown,
    kickoffInProgress:    newKickoffInProgress,
    kickoffTimer:         newKickoffTimer,
    enemyRobots:          finalEnemyRobots,
    enemyDebugs:          newEnemyDebugs,
    enemyGoalkeeperDebug: newEnemyGkDebug,
    enemyActiveIndex:     newEnemyActiveIndex,
    enemySwapTimer:       newEnemySwapTimer,
    enemyGkSwapCooldown:  newEnemyGkSwapCooldown,
  }
}
