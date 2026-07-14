// ================================================================
// BALL PHYSICS
// ================================================================

import type { Ball, Robot, Court, Vec2 } from './types'
import { add, scale, sub, len, normalize, dist } from './math'

// Separate two overlapping circles — returns corrected positions (generic, works for any robot type)
export function separateCircles(
  posA: Vec2, radA: number,
  posB: Vec2, radB: number,
  court: Court,
): [Vec2, Vec2] {
  const d       = dist(posA, posB)
  const minDist = radA + radB
  if (d >= minDist) return [posA, posB]

  const dir  = d < 1e-9 ? { x: 1, y: 0 } : normalize(sub(posB, posA))
  const push = (minDist - d) / 2 + 0.001

  const PADDING = 1.0  // must match ROBOT_FIELD_PADDING in engine.ts
  const clamp = (pos: Vec2, rad: number): Vec2 => {
    const hw = court.width  / 2 - rad + PADDING
    const hh = court.height / 2 - rad + PADDING
    return {
      x: Math.max(-hw, Math.min(hw, pos.x)),
      y: Math.max(-hh, Math.min(hh, pos.y)),
    }
  }

  return [
    clamp(sub(posA, scale(dir, push)), radA),
    clamp(add(posB, scale(dir, push)), radB),
  ]
}

// Separate two overlapping robots — splits overlap equally, re-clamps to court
export function resolveRobotCollision(a: Robot, b: Robot, court: Court): [Robot, Robot] {
  const [posA, posB] = separateCircles(a.pos, a.radius, b.pos, b.radius, court)
  return [{ ...a, pos: posA }, { ...b, pos: posB }]
}

const FRICTION = 1.8   // m/s² deceleration
const RESTITUTION = 0.6 // bounciness off walls

// Apply ALL robot→ball contacts for one frame at once. Impulses are SUMMED, so
// the result is independent of the order robots are listed in — two robots
// pushing the ball from opposite sides cancel out instead of the last-listed
// team winning. Velocity is overwritten (not accumulated across frames) so a
// single dribbling robot pushes the ball at a constant speed, as before.
export function applyContacts(ball: Ball, contacts: { robot: Robot; velocity: Vec2 }[]): Ball {
  if (ball.isStatic) return ball

  let impulse: Vec2 = { x: 0, y: 0 }
  let contacted = false
  for (const { robot, velocity } of contacts) {
    const overlap = (robot.radius + ball.radius) - dist(robot.pos, ball.pos)
    if (overlap <= 0) continue
    const pushDir = len(velocity) > 0.01
      ? normalize(velocity)
      : normalize(sub(ball.pos, robot.pos))
    impulse = add(impulse, scale(pushDir, len(velocity) * 1.5))
    contacted = true
  }
  if (!contacted) return ball
  return { ...ball, velocity: impulse }
}

// Separate the ball from ALL overlapping robots at once by AVERAGING the
// required push-out displacements. Order-independent: a ball squeezed between
// two symmetric robots stays put instead of being flung to the last-listed
// team's side. A single overlap just pushes the ball clear of that one robot.
export function resolveOverlapAll(ball: Ball, robots: Robot[]): Ball {
  if (ball.isStatic) return ball

  let push: Vec2 = { x: 0, y: 0 }
  let count = 0
  for (const robot of robots) {
    const d       = dist(robot.pos, ball.pos)
    const minDist = robot.radius + ball.radius
    if (d >= minDist) continue
    const dir    = d < 1e-9 ? { x: 1, y: 0 } : normalize(sub(ball.pos, robot.pos))
    const target = add(robot.pos, scale(dir, minDist + 0.001))
    push  = add(push, sub(target, ball.pos))
    count += 1
  }
  if (count === 0) return ball
  return { ...ball, pos: add(ball.pos, scale(push, 1 / count)) }
}

// Step ball forward by dt seconds.
// goalHalfWidth / goalDepth: when provided, the end walls open up within the
// goal mouth so the ball can travel into the net and bounce off the back wall.
export function stepBall(
  ball:          Ball,
  court:         Court,
  dt:            number,
  goalHalfWidth: number = 0,
  goalDepth:     number = 0,
): Ball {
  if (ball.isStatic) return ball

  // Apply friction
  const speed = len(ball.velocity)
  const newSpeed = Math.max(0, speed - FRICTION * dt)
  const velocity: Vec2 = speed > 0
    ? scale(normalize(ball.velocity), newSpeed)
    : { x: 0, y: 0 }

  // Move
  let pos: Vec2 = add(ball.pos, scale(velocity, dt))

  const hw     = court.width  / 2 - ball.radius   // field end wall
  const hh     = court.height / 2 - ball.radius   // side walls
  const hwNet  = court.width  / 2 + goalDepth - ball.radius  // goal back wall

  let vx = velocity.x
  let vy = velocity.y

  // End walls — open within goal mouth, solid outside it
  const inGoalMouth = goalHalfWidth > 0 && Math.abs(pos.y) <= goalHalfWidth
  if (pos.x > hw) {
    if (inGoalMouth) {
      if (pos.x > hwNet) { pos = { ...pos, x: hwNet }; vx = -Math.abs(vx) * RESTITUTION }
    } else {
      pos = { ...pos, x: hw }; vx = -Math.abs(vx) * RESTITUTION
    }
  }
  if (pos.x < -hw) {
    if (inGoalMouth) {
      if (pos.x < -hwNet) { pos = { ...pos, x: -hwNet }; vx = Math.abs(vx) * RESTITUTION }
    } else {
      pos = { ...pos, x: -hw }; vx = Math.abs(vx) * RESTITUTION
    }
  }

  // Side walls (always solid)
  if (pos.y < -hh) { pos = { ...pos, y: -hh }; vy = Math.abs(vy) * RESTITUTION }
  if (pos.y >  hh) { pos = { ...pos, y:  hh }; vy = -Math.abs(vy) * RESTITUTION }

  return { ...ball, pos, velocity: { x: vx, y: vy } }
}
