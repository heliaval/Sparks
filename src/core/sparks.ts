import { SIDES, STAGE, otherSide, type Side } from '../contracts'
import { loosen } from './embers'
import type { Game, LiveSpark } from './game'
import { clamp, MIDDLE, TUNE } from './tune'

const WALL = 14
const FASTEST = 1300

/** 1 when this speed or direction points at the side's own wall. */
const homeward = (side: Side) => (side ? 1 : -1)

export function moveSpark(game: Game, spark: LiveSpark, seconds: number): void {
  const thrown = spark.thrownBy !== null
  spark.vy += TUNE.gravity * (thrown ? TUNE.throwGravity : 1) * seconds
  spark.free -= seconds
  spark.noCatch -= seconds
  if (thrown) bend(game, spark, seconds)
  else helpHome(game, spark, seconds)
  const before = spark.x
  spark.x += spark.vx * seconds
  spark.y += spark.vy * seconds
  let inside = false
  for (const side of SIDES) {
    if (!spark.dead && meetBody(game, spark, side)) inside = true
  }
  if (spark.dead) return
  spark.stuck = inside ? spark.stuck + seconds : 0
  const speed = Math.hypot(spark.vx, spark.vy)
  if (speed > FASTEST) {
    spark.vx *= FASTEST / speed
    spark.vy *= FASTEST / speed
  }
  becomeThrow(game, spark, before)
  if (spark.thrownBy !== null) landThrow(game, spark, spark.thrownBy)
  meetWall(game, spark)
  // A soft ceiling keeps sparks in play
  if (spark.y < -80 && spark.vy < 0) spark.vy = 0
  if (spark.y > STAGE.height + 20 || spark.stuck > 0.35) spark.dead = true
}

/** A swatted spark curves toward the opening in the own wall. */
function helpHome(game: Game, spark: LiveSpark, seconds: number): void {
  const { by } = spark
  if (!spark.swatted || by === null || spark.vx * homeward(by) < 60) return
  const left = Math.min(1.2, (by ? STAGE.width - spark.x : spark.x) / Math.abs(spark.vx))
  const wanted = (game.goalY - spark.y) / Math.max(left, 0.08) - (TUNE.gravity * left) / 2
  spark.vy += (wanted - spark.vy) * Math.min(1, TUNE.assist * seconds)
}

/** One spark against one body. Returns whether it is inside. */
function meetBody(game: Game, spark: LiveSpark, side: Side): boolean {
  const body = game.bodies[side]
  if (body.level(spark.x, spark.y) < 0.5) return false
  // It passes the arm that sent it
  if (spark.thrownBy === side || (spark.freeOf === side && spark.free > 0)) return false
  const at = body.touch(spark.x, spark.y)
  spark.by = side
  if (!at.slope) return true
  const still = at.moved < TUNE.calm * TUNE.calmFor && Math.abs(at.edge) < TUNE.calm * 2
  const own = side ? spark.x > MIDDLE + TUNE.emberGap : spark.x < MIDDLE - TUNE.emberGap
  if (game.has('ember') && !game.embers[side] && spark.noCatch <= 0 && at.ny < -0.6 && still && own && spark.vy > 0 && body.onArm(spark.x, spark.y, at)) {
    const { x, y } = body.nearest(spark.x, spark.y, TUNE.follow) ?? spark
    const age = TUNE.growAt[spark.value - 1]!
    game.embers[side] = { x, y, r: spark.r, value: spark.value, burn: 0, age, startAge: age, since: game.time, slow: { x, y }, lost: 0 }
    spark.dead = true
    game.say({ x, y }, { type: 'emberCaught', side, value: spark.value })
    return true
  }
  if (spark.thrownBy !== null) {
    game.say(spark, { type: 'throwBlocked', side, value: spark.value })
    spark.thrownBy = spark.strike = null
    spark.since = game.time
  }
  const out = Math.min(16, (at.level - 0.5) / at.slope)
  spark.x += at.nx * out
  spark.y += at.ny * out
  const tired = game.tired(side)
  const edge = clamp(at.edge, -300, tired ? 150 : 1000)
  const closing = spark.vx * at.nx + spark.vy * at.ny - edge
  if (closing >= 0) return true
  spark.vx -= 1.75 * closing * at.nx
  spark.vy -= 1.75 * closing * at.ny
  if (closing < -80) spark.since = game.time
  const home = at.nx * homeward(side)
  spark.swatted = edge > TUNE.swat
  if (spark.swatted) {
    if (home > 0) game.swatHomeAt[side] = game.time
    // A swat toward the own wall always carries
    if (spark.vx * homeward(side) > 0) spark.vx = homeward(side) * Math.max(Math.abs(spark.vx), TUNE.swatSpeed)
  }
  // A throw needs a fast hit toward the rival that is not the hand coming back from a swat home
  const strikes = edge >= TUNE.strike && at.moved >= TUNE.strikeMoved && -home > TUNE.strikeToward && game.time - game.swatHomeAt[side] > TUNE.strikeRest
  if (strikes) {
    spark.strike = side
    spark.strikeAt = game.time
  } else if (spark.strike !== side) spark.strike = null
  return true
}

/** A spark struck toward the rival is a throw from the moment it crosses the middle. */
function becomeThrow(game: Game, spark: LiveSpark, before: number): void {
  const { strike } = spark
  if (strike === null || spark.thrownBy !== null || !game.has('throw') || game.time - spark.strikeAt >= TUNE.strikeLife) return
  const crossed = strike ? before > MIDDLE && spark.x <= MIDDLE : before < MIDDLE && spark.x >= MIDDLE
  if (!crossed) return
  // Never steeper than about 45 degrees
  const angle = clamp(Math.atan2(spark.vy, Math.abs(spark.vx)), -0.8, 0.8)
  spark.thrownBy = strike
  spark.target = game.crownAt(otherSide(strike))
  spark.since = game.time
  spark.vx = -homeward(strike) * Math.cos(angle) * TUNE.throwSpeed
  spark.vy = Math.sin(angle) * TUNE.throwSpeed
  game.say(spark, { type: 'sparkThrown', side: strike, value: spark.value })
}

/** A throw leans toward an ember close to its path, or toward where the crown was when it was thrown. */
function bend(game: Game, spark: LiveSpark, seconds: number): void {
  const rival = otherSide(spark.thrownBy!)
  const speed = Math.hypot(spark.vx, spark.vy)
  const ux = spark.vx / speed
  const uy = spark.vy / speed
  let nearest = Infinity
  let turn = 0
  for (const target of [game.embers[rival], spark.target]) {
    if (!target) continue
    const dx = target.x - spark.x
    const dy = target.y - spark.y
    const along = dx * ux + dy * uy
    const off = ux * dy - uy * dx
    if (along <= 0 || Math.abs(off) >= TUNE.bendRange || along >= nearest) continue
    nearest = along
    turn = Math.atan2(off, along)
  }
  if (nearest === Infinity) return
  const angle = Math.atan2(spark.vy, spark.vx) + clamp(turn, -TUNE.bendRate * seconds, TUNE.bendRate * seconds)
  spark.vx = Math.cos(angle) * speed
  spark.vy = Math.sin(angle) * speed
}

function landThrow(game: Game, spark: LiveSpark, side: Side): void {
  const rival = otherSide(side)
  const ember = game.embers[rival]
  const crown = game.crownAt(rival)
  const { bomb } = game
  if (ember && Math.hypot(ember.x - spark.x, ember.y - ember.r - spark.y) < ember.r + spark.r + TUNE.knockReach) {
    // Up, and down again on the thrower's side near the middle, for either player
    const to = MIDDLE + homeward(side) * TUNE.knockOwn
    game.say(ember, { type: 'emberKnocked', side, value: ember.value })
    loosen(game, rival, (to - ember.x) / TUNE.knockTime, -520)
  } else if (crown && !game.safe[rival] && Math.hypot(crown.x - spark.x, crown.y - spark.y) < TUNE.crownR + spark.r + TUNE.crownReach) {
    const value = Math.min(spark.value + TUNE.stealPlus, TUNE.stealMost, game.score[rival])
    game.score[rival] -= value
    game.pay(side, value)
    game.safe[rival] = TUNE.crownSafe
    game.say(crown, { type: 'crownHit', side, value })
  } else if (bomb && Math.hypot(bomb.x - spark.x, bomb.y - spark.y) < bomb.r + spark.r) {
    const push = (TUNE.bombKnock * (1 + 0.35 * (spark.value - 1))) / TUNE.throwSpeed
    bomb.vx += spark.vx * push
    bomb.vy += spark.vy * push
    game.say(spark, { type: 'bombKnocked', side, value: spark.value })
  } else {
    // Ducked: it flies on into the opening behind and scores for the rival
    if (!spark.target || (spark.x - spark.target.x) * homeward(rival) < TUNE.crownR) return
    spark.thrownBy = spark.strike = null
    spark.by = rival
    spark.swatted = true
    return
  }
  // The throw is spent and comes back to whoever threw it
  spark.thrownBy = spark.strike = spark.by = null
  spark.vx = (MIDDLE + homeward(side) * TUNE.knockOwn - spark.x) / TUNE.returnTime
  spark.vy = -TUNE.returnLift
  spark.since = game.time
  spark.noCatch = 0.4
}

function meetWall(game: Game, spark: LiveSpark): void {
  const side: Side | null = spark.x < WALL ? 0 : spark.x > STAGE.width - WALL ? 1 : null
  if (side === null) return
  if (Math.abs(spark.y - game.goalY) < TUNE.goalHeight / 2) {
    game.pay(side, spark.value)
    spark.dead = true
    game.say(spark, { type: 'sparkScored', side, value: spark.value })
    return
  }
  spark.x = side ? STAGE.width - WALL : WALL
  spark.vx *= -0.6
  spark.thrownBy = spark.strike = null
  spark.since = game.time
}
