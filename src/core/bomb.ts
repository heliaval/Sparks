import { STAGE, SIDES, otherSide } from '../contracts'
import type { Game, LiveBomb } from './game'
import { clamp, MIDDLE, TUNE } from './tune'

export function moveBomb(game: Game, seconds: number): void {
  if (!game.bomb) {
    if (game.bombDone) return
    const { bombR: r, bombBase: value } = TUNE
    game.bomb = { x: MIDDLE, y: -r, vx: (game.random() - 0.5) * 40, vy: 160, r, value, over: null, secondsLeft: game.secondsLeft, untilTick: 0, held: 0, free: 0 }
    game.say({ x: MIDDLE, y: 0 }, { type: 'bombDropped', value })
  }
  const bomb = game.bomb
  bomb.secondsLeft = Math.max(0, game.secondsLeft)
  bomb.untilTick -= seconds
  if (bomb.untilTick <= 0) {
    bomb.untilTick = clamp(bomb.secondsLeft / 12, 0.09, 1)
    game.say(bomb, { type: 'bombTicked', secondsLeft: bomb.secondsLeft })
  }
  bomb.vy += TUNE.gravity * TUNE.bombGravity * seconds
  bomb.vx *= 1 - 0.35 * seconds
  // Near a wall it is pushed back, so a corner cannot keep it
  if (Math.abs(bomb.x - MIDDLE) > 400) bomb.vx -= Math.sign(bomb.x - MIDDLE) * 600 * seconds
  bomb.x += bomb.vx * seconds
  bomb.y += bomb.vy * seconds
  shove(game, bomb, seconds)
  const speed = Math.hypot(bomb.vx, bomb.vy)
  if (speed > 900) {
    bomb.vx *= 900 / speed
    bomb.vy *= 900 / speed
  }
  stayInside(bomb)
  cross(game, bomb)
  if (game.over) burst(game, bomb)
}

/** Bodies push it. Caught in one, it pops out over it. */
function shove(game: Game, bomb: LiveBomb, seconds: number): void {
  const passes = bomb.free > 0
  bomb.free = Math.max(0, bomb.free - seconds)
  let touched = false
  for (const side of SIDES) {
    if (passes) break
    const body = game.bodies[side]
    let nx = 0
    let ny = 0
    let deepest = 0
    let push = 0
    // Twelve places on the rim, and the middle
    for (let i = 0; i <= 12; i++) {
      const ux = i < 12 ? Math.cos((i * Math.PI) / 6) : 0
      const uy = i < 12 ? Math.sin((i * Math.PI) / 6) : 0
      const x = bomb.x + ux * bomb.r
      const y = bomb.y + uy * bomb.r
      if (body.level(x, y) < 0.5) continue
      const at = body.touch(x, y)
      const depth = at.slope ? Math.min(16, (at.level - 0.5) / at.slope) : 16
      const ax = i < 12 ? -ux : at.nx
      const ay = i < 12 ? -uy : at.ny
      nx += ax * (depth + 1)
      ny += ay * (depth + 1)
      deepest = Math.max(deepest, depth)
      push = Math.max(push, clamp(at.edge, 0, 1000) * Math.max(0, at.nx * ax + at.ny * ay))
    }
    const length = Math.hypot(nx, ny)
    if (!length) continue
    touched = true
    nx /= length
    ny /= length
    bomb.x += nx * Math.min(deepest, 8)
    bomb.y += ny * Math.min(deepest, 8)
    const closing = bomb.vx * nx + bomb.vy * ny - push * 0.8
    if (closing >= 0) continue
    bomb.vx -= 1.5 * closing * nx
    bomb.vy -= 1.5 * closing * ny
    if (closing < -150) game.say(bomb, { type: 'bombShoved', side })
  }
  bomb.held = touched && Math.hypot(bomb.vx, bomb.vy) < 140 ? bomb.held + seconds : Math.max(0, bomb.held - seconds * 2)
  if (bomb.held > 0.6) {
    bomb.held = 0
    bomb.free = 0.45
    bomb.vy = -330
    bomb.vx = Math.sign(MIDDLE - bomb.x) * 160
  }
}

function stayInside(bomb: LiveBomb): void {
  const { bombTop, bombFloor } = TUNE
  const { r } = bomb
  if (bomb.x < r) {
    bomb.x = r
    bomb.vx = Math.abs(bomb.vx) * 0.7
  }
  if (bomb.x > STAGE.width - r) {
    bomb.x = STAGE.width - r
    bomb.vx = -Math.abs(bomb.vx) * 0.7
  }
  if (bomb.y > bombFloor - r) {
    bomb.y = bombFloor - r
    bomb.vy = -Math.max(150, Math.abs(bomb.vy) * 0.7)
  }
  if (bomb.y < bombTop && bomb.vy < 0) {
    bomb.y = bombTop
    bomb.vy *= -0.7
  }
}

function cross(game: Game, bomb: LiveBomb): void {
  const past = bomb.x - MIDDLE
  const over = past < -TUNE.bombPast ? 0 : past > TUNE.bombPast ? 1 : null
  if (over === null || over === bomb.over) return
  if (bomb.over !== null) {
    bomb.value = Math.max(bomb.value, Math.min(TUNE.bombMost, bomb.value + TUNE.bombStep))
    game.say(bomb, { type: 'bombCrossed', side: over, value: bomb.value })
  }
  bomb.over = over
}

/** The side it is not over is paid. If it never left the middle, that is whoever is behind. */
function burst(game: Game, bomb: LiveBomb): void {
  const [left, right] = game.score
  const side = bomb.over !== null ? otherSide(bomb.over) : left < right ? 0 : right < left ? 1 : null
  if (side !== null) game.pay(side, bomb.value)
  game.say(bomb, { type: 'bombBurst', side, value: bomb.value })
  game.bomb = null
  game.bombDone = true
}
