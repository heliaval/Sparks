import { SIDES, STAGE, type Side } from '../contracts'
import type { Game, LiveEmber, LiveSpark } from './game'
import type { Solid, Touch } from './solid'
import { clamp, radiusOf, TUNE } from './tune'

/** The held ember becomes a flying spark that keeps its value. */
export function loosen(game: Game, side: Side, vx: number, vy: number): LiveSpark {
  const ember = game.embers[side]!
  game.embers[side] = null
  const spark = game.spark(ember.x, ember.y - 4, vx, vy, ember.value)
  spark.noCatch = 0.4
  spark.free = 0.2
  spark.freeOf = side
  return spark
}

export function holdEmbers(game: Game, seconds: number): void {
  for (const side of SIDES) {
    const ember = game.embers[side]
    if (!ember) continue
    const body = game.bodies[side]
    if (isStill(ember, seconds)) grow(game, side, ember, seconds)
    if (ember.age >= TUNE.burnAt) {
      game.embers[side] = null
      game.say(ember, { type: 'emberBurned', side, value: ember.value })
      continue
    }
    const place = body.nearest(ember.x, ember.y, TUNE.follow)
    if (!place) {
      ember.lost += seconds
      if (ember.lost < TUNE.lostFor) continue
      ember.x = clamp(ember.x, 120, STAGE.width - 120)
      game.say(ember, { type: 'emberDropped', side, value: ember.value })
      loosen(game, side, side ? -120 : 120, 0)
      continue
    }
    ember.lost = 0
    ember.x = place.x
    ember.y = place.y
    const at = body.touch(ember.x, ember.y)
    if (at.ny > -0.8 && at.slope) {
      // Stay on top of a moving hand
      ember.x += (at.nx > 0 ? 1 : -1) * at.ny * 250 * seconds
      ember.y -= Math.abs(at.nx) * 250 * seconds
    }
    if (game.time - ember.since >= TUNE.launchWait) launch(game, side, ember, body, at)
  }
}

function isStill({ x, y, slow }: LiveEmber, seconds: number): boolean {
  const k = 1 - Math.exp(-seconds / TUNE.calmFor)
  slow.x += (x - slow.x) * k
  slow.y += (y - slow.y) * k
  return Math.hypot(x - slow.x, y - slow.y) < TUNE.calm * TUNE.calmFor
}

function grow(game: Game, side: Side, ember: LiveEmber, seconds: number): void {
  const { growAt, burnAt } = TUNE
  ember.age += seconds
  ember.burn = Math.min(1, (ember.age - ember.startAge) / (burnAt - ember.startAge))
  let value = 1
  while (value < growAt.length && ember.age >= growAt[value]! - 1e-6) value++
  if (value > ember.value) {
    ember.value = value
    game.say(ember, { type: 'emberGrown', side, value })
  }
  const from = growAt[value - 1]!
  const to = growAt[value]
  ember.r = radiusOf(to === undefined ? value : value + (ember.age - from) / (to - from))
}

/** Flicking: some points of the edge around the ember move out fast, the same way. */
function launch(game: Game, side: Side, ember: LiveEmber, body: Solid, at: Touch): void {
  const x = ember.x - at.nx * 38
  const y = ember.y - at.ny * 38
  let points = 0
  let sumX = 0
  let sumY = 0
  let fastest = 0
  for (let i = 0; i < 10; i++) {
    const { level, nx, ny, slope, edge, moved } = body.touch(x + Math.cos((i * Math.PI) / 5) * 38, y + Math.sin((i * Math.PI) / 5) * 38)
    if (slope <= 0.004 || level <= 0.08 || level >= 0.92 || edge <= TUNE.launch || moved < TUNE.strikeMoved) continue
    points++
    sumX += nx * edge
    sumY += ny * edge
    fastest = Math.max(fastest, edge)
  }
  const sum = Math.hypot(sumX, sumY)
  if (points < TUNE.launchPoints || sum < TUNE.launch * 1.3) return
  const speed = clamp(fastest, 560, 900)
  game.say(ember, { type: 'emberLaunched', side, value: ember.value })
  const spark = loosen(game, side, (sumX / sum) * speed, (sumY / sum) * speed - 60)
  spark.by = side
  // A tired arm only lets go of it
  if (game.tired(side)) return
  spark.strike = side
  spark.strikeAt = game.time
  spark.swatted = true
  const home = side ? 1 : -1
  if (spark.vx * home > 100) spark.vx = home * Math.max(Math.abs(spark.vx), TUNE.swatSpeed)
}
