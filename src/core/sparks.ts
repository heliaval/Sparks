import { SIDES, STAGE, otherSide, type Point, type Side } from '../contracts'
import { loosen } from './embers'
import type { Game, LiveSpark } from './game'
import { SOFT } from './solid'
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
  let on: Side = 0
  for (const side of SIDES) {
    if (!spark.dead && meetBody(game, spark, side)) {
      inside = true
      on = side
    }
  }
  if (spark.dead) return
  spark.stuck = inside ? spark.stuck + seconds : Math.max(0, spark.stuck - seconds / 4)
  if (spark.stuck > TUNE.lies) {
    // It lies on somebody, or in them: it slips off and falls past them
    spark.freeOf = on
    spark.free = TUNE.slips
    spark.stuck = 0
  }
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
  if (spark.y > STAGE.height + 20) spark.dead = true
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
  const rim = 0.5 - (TUNE.reach * spark.r) / SOFT
  if (body.level(spark.x, spark.y) < rim) return false
  // It passes the arm that sent it
  if (spark.thrownBy === side || (spark.freeOf === side && spark.free > 0)) return false
  const at = body.touch(spark.x, spark.y)
  if (rests(game, spark, side)) {
    takeAlong(game, spark, side)
    return false
  }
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
  const out = Math.min(TUNE.pushOut, (at.level - rim) / at.slope)
  spark.x += at.nx * out
  spark.y += at.ny * out
  const tired = game.tired(side)
  const way = body.motion(spark.x, spark.y)
  // An edge that comes closer without a movement behind it is a bad picture
  const pushes = Math.min(at.edge, Math.max(0, way.x * at.nx + way.y * at.ny) * 1.25 + 60)
  // The edge of somebody who holds still trembles, which would make a spark on it hop for ever
  const rested = body.trembles && at.moved < TUNE.trembles && Math.hypot(way.x, way.y) < TUNE.swat
  const edge = clamp(rested ? Math.min(0, pushes) : pushes, -300, tired ? 150 : 1000)
  const closing = spark.vx * at.nx + spark.vy * at.ny - edge
  if (closing >= 0 || pushes < TUNE.swat) {
    // In a thin or broken outline the nearest edge can be behind the hand. What counts then is where the hand goes,
    // as long as something moved at this place at all
    if (at.moved >= TUNE.strikeMoved && way.x * at.nx + way.y * at.ny >= 0 && catchUp(game, spark, side, way)) return true
    if (closing >= 0) return true
  }
  const bounce = rested ? TUNE.softBounce : TUNE.bounce
  spark.vx -= bounce * closing * at.nx
  spark.vy -= bounce * closing * at.ny
  if (closing < -80) spark.since = game.time
  spark.swatted = edge > TUNE.swat
  if (spark.swatted) swat(game, spark, side, way, at.moved < TUNE.strikeMoved ? 0 : edge)
  else if (spark.strike !== side) spark.strike = null
  return true
}

/** A hit with a moving hand at this speed. `spark` already flies away from it. */
function swat(game: Game, spark: LiveSpark, side: Side, way: Point, strength: number): void {
  spark.by = spark.hitBy = side
  spark.swatted = true
  spark.hitAt = spark.since = game.time
  send(spark, way)
  const home = (spark.vx / Math.hypot(spark.vx, spark.vy)) * homeward(side)
  // A swat toward the own wall always carries
  if (home > 0) {
    game.swatHomeAt[side] = game.time
    spark.vx = homeward(side) * Math.max(Math.abs(spark.vx), TUNE.swatSpeed)
  }
  // A throw needs a fast hit toward the rival that is not the hand coming back from a swat home
  if (strength >= TUNE.strike && -home > TUNE.strikeToward && game.time - game.swatHomeAt[side] > TUNE.strikeRest) {
    spark.strike = side
    spark.strikeAt = game.time
  } else if (spark.strike !== side) spark.strike = null
}

/** Whether this side has just hit the spark, so that the two pass each other. */
function rests(game: Game, spark: LiveSpark, side: Side): boolean {
  return spark.hitBy === side && game.time - spark.hitAt < (spark.vx * homeward(side) > TUNE.swat ? TUNE.homeRest : TUNE.hitRest)
}

/** A hand that is on one side of a spark in one picture and on the other side in the next has hit it too. */
export function sweep(game: Game, spark: LiveSpark): void {
  for (const side of SIDES) {
    if (spark.thrownBy !== null || spark.free > 0 || rests(game, spark, side)) continue
    const way = game.bodies[side].swept(spark.x, spark.y)
    if (way && catchUp(game, spark, side, way)) return
  }
}

/** A hit by a fast hand, if it is faster than the spark. Returns whether it was one. */
function catchUp(game: Game, spark: LiveSpark, side: Side, way: Point): boolean {
  const fast = Math.hypot(way.x, way.y)
  if (fast < TUNE.fast || game.tired(side) || (spark.vx * way.x + spark.vy * way.y) / fast >= fast) return false
  spark.vx = way.x * 1.5
  spark.vy = way.y * 1.5
  swat(game, spark, side, way, fast)
  return true
}

/** After a hit: the way of the hand and of its shape together, at a speed that carries and can be followed. */
function send(spark: LiveSpark, way: Point): void {
  const speed = Math.hypot(spark.vx, spark.vy) || 1
  const fast = Math.hypot(way.x, way.y)
  let x = spark.vx / speed
  let y = spark.vy / speed
  if (fast > TUNE.swat) {
    x += (way.x / fast - x) * TUNE.swatAim
    y += (way.y / fast - y) * TUNE.swatAim
  }
  const now = clamp(speed, TUNE.swatSpeed, TUNE.swatMost) / (Math.hypot(x, y) || 1)
  spark.vx = x * now
  spark.vy = y * now
}

/** Just after a hit the hand may still get faster: the spark goes along, but never another way. */
function takeAlong(game: Game, spark: LiveSpark, side: Side): void {
  if (game.tired(side)) return
  const way = game.bodies[side].motion(spark.x, spark.y)
  const speed = Math.hypot(spark.vx, spark.vy) || 1
  const along = Math.min(TUNE.swatMost, (way.x * spark.vx + way.y * spark.vy) / speed)
  if (along <= speed) return
  spark.vx *= along / speed
  spark.vy *= along / speed
}

/** A spark struck toward the rival is a throw from the moment it crosses the middle. */
function becomeThrow(game: Game, spark: LiveSpark, before: number): void {
  const { strike } = spark
  if (strike === null || spark.thrownBy !== null || !game.has('throw') || game.time - spark.strikeAt >= TUNE.strikeLife) return
  const crossed = strike ? before > MIDDLE && spark.x <= MIDDLE : before < MIDDLE && spark.x >= MIDDLE
  if (!crossed) return
  spark.thrownBy = strike
  spark.target = game.crownAt(otherSide(strike))
  spark.since = game.time
  game.say(spark, { type: 'sparkThrown', side: strike, value: spark.value })
}

/** A throw leans toward an ember close to its path, or toward where the crown was when it was thrown. */
function bend(game: Game, spark: LiveSpark, seconds: number): void {
  const rival = otherSide(spark.thrownBy!)
  // It gathers speed, and is never steeper than about 45 degrees
  const flat = Math.max(Math.abs(spark.vx), Math.abs(spark.vy))
  spark.vx += (-homeward(spark.thrownBy!) * flat - spark.vx) * Math.min(1, seconds / TUNE.throwIn) * (Math.abs(spark.vy) > Math.abs(spark.vx) ? 1 : 0)
  const was = Math.hypot(spark.vx, spark.vy) || 1
  const speed = was + (TUNE.throwSpeed - was) * Math.min(1, seconds / TUNE.throwIn)
  spark.vx *= speed / was
  spark.vy *= speed / was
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
