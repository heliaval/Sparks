import {
  SIDES, type Body, type CreateEngine, type GameEvent, type PerSide, type PlayerKind, type Point, type Pose, type RoundOutcome, type Side, type VisionFrame,
} from '../contracts'
import { maskToPose } from '../data'
import { computerStyle, ScriptedPlayer } from './computer'
import { FigureSolid, reach, restingHand } from './figure'
import { Game } from './game'
import { OutlineSolid } from './outline'
import type { Head, Solid } from './solid'
import { clamp, radiusOf, TUNE } from './tune'

const NOTHING: readonly GameEvent[] = []
/** Below this the camera part only guesses where the head is. */
const SURE_OF_HEAD = 0.3
/** A longer step is played in parts of at most this many seconds. */
const PART = 1 / 50

/** From the camera part, which knows a head from a hand above it. Null when it is not sure. */
export function topOfHead({ people }: VisionFrame, side: Side): Head | null {
  const head = people.find((person) => person.side === side)?.head
  return head && head.confidence >= SURE_OF_HEAD ? { x: head.x, y: head.y - head.r, r: head.r } : null
}

/** How good a moment looks on a score card. 0 is not one. */
function worthShowing(event: GameEvent): number {
  switch (event.type) {
    case 'emberLaunched':
      return 10 + event.value
    case 'crownHit':
      return 9
    case 'bombShoved':
      return 6
    case 'sparkThrown':
      return 4
    case 'emberCaught':
      return 3
    case 'sparkScored':
      return 1
    default:
      return 0
  }
}

export const createEngine: CreateEngine = ({ round, mode, players: starting, skill, seed }) => {
  const players: PerSide<PlayerKind> = [...starting]
  const computers: PerSide<ScriptedPlayer | null> = [null, null]
  /** The mouse hand, kept within arm's length. */
  let hand: Point = restingHand(0)
  let pictureAt: number | null = null
  let events: readonly GameEvent[] = NOTHING
  let outcome: RoundOutcome | null = null
  const best: PerSide<{ worth: number; pose: Pose | null }> = [
    { worth: 0, pose: null },
    { worth: 0, pose: null },
  ]

  const bodyFor = (side: Side): Solid => (players[side] === 'computer' || (mode === 'mouse' && side === 0) ? new FigureSolid(side) : new OutlineSolid())
  const game = new Game({ round, seed, bodies: [bodyFor(0), bodyFor(1)] })
  const takeOver = (side: Side) => {
    computers[side] = players[side] === 'computer' ? new ScriptedPlayer(game, side, computerStyle(skill), (seed + side + 1) >>> 0) : null
  }
  SIDES.forEach(takeOver)

  /** `left` is how many parts of the step are still to play, with this one. */
  function moveBodies(seconds: number, frame: VisionFrame, left: number) {
    const isNew = frame.time !== pictureAt
    // The first picture has nothing to compare with
    const since = pictureAt === null ? 1 / 30 : clamp((frame.time - pictureAt) / 1000, 1 / 120, 0.5)
    pictureAt = frame.time
    for (const side of SIDES) {
      const body = game.bodies[side]
      if (body instanceof FigureSolid) {
        const computer = computers[side]
        computer?.update(seconds)
        if (!computer && frame.hand && Number.isFinite(frame.hand.x + frame.hand.y)) {
          // Evenly over the step, or the hand would jump in the first part
          const to = reach(side, frame.hand)
          hand = { x: hand.x + (to.x - hand.x) / left, y: hand.y + (to.y - hand.y) / left }
        }
        body.set(computer ? computer.hand() : hand, seconds)
      } else if (body instanceof OutlineSolid) {
        if (!frame.present[side]) body.clear()
        else if (isNew) body.set(frame.masks[side], since, topOfHead(frame, side))
        else body.wait(seconds)
      }
    }
  }

  function keepBestMoments() {
    for (const event of events) {
      const worth = worthShowing(event)
      if (!worth || !('side' in event) || event.side === null || worth <= best[event.side].worth) continue
      const { side } = event
      const mask = game.bodies[side].mask()
      if (!mask) continue
      const holdsSpark = event.type !== 'crownHit' && event.type !== 'bombShoved' && 'value' in event
      best[side] = { worth, pose: maskToPose(mask, holdsSpark ? { x: event.x, y: event.y, r: radiusOf(event.value) } : null) }
    }
  }

  function finish() {
    for (const side of SIDES) {
      const mask = best[side].pose ? null : game.bodies[side].mask()
      if (mask) best[side].pose = maskToPose(mask)
    }
    outcome = { score: [...game.score], winner: game.winner(), players: [...players], poses: [best[0].pose, best[1].pose] }
  }

  return {
    step(seconds, frame) {
      if (game.over || !(seconds > 0)) return NOTHING
      const time = Math.min(0.1, seconds)
      game.events = []
      // Bodies move along with the sparks, so a slow computer plays the same game
      const parts = Math.ceil(time / PART)
      for (let left = parts; left > 0; left--) {
        moveBodies(time / parts, frame, left)
        game.advance(time / parts)
      }
      events = game.events
      keepBestMoments()
      if (game.over) finish()
      return events
    },
    snapshot: () => ({
      time: game.time,
      secondsLeft: Math.max(0, game.secondsLeft),
      score: [...game.score],
      opening: { y: game.goalY, height: TUNE.goalHeight },
      sparks: game.sparks,
      embers: [...game.embers],
      crowns: [game.crown(0), game.crown(1)],
      bomb: game.bomb,
      bodies: game.bodies.map((body): Body => body.drawn()) as PerSide<Body>,
      tired: [game.tired(0), game.tired(1)],
      over: game.over,
    }),
    setPlayer(side, kind) {
      if (players[side] === kind || game.over) return
      players[side] = kind
      // What the old body held falls when nothing is under it
      game.bodies[side] = bodyFor(side)
      takeOver(side)
    },
    outcome: () => outcome,
  }
}
