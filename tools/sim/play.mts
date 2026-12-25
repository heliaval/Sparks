/** Plays rounds and games between scripted players and notes what happened. */
import { SIDES, otherSide, type PerSide, type RoundNumber, type RoundOutcome, type Side } from '../../src/contracts.ts'
import { FigureSolid } from '../../src/core/figure'
import { Game, type Part } from '../../src/core/game'
import { createMatch } from '../../src/core'
import { OutlineSolid } from '../../src/core/outline'
import { createRng } from '../../src/core/rng'
import { TUNE } from '../../src/core/tune'
import { createPlayer } from './players.mts'

export interface Setting {
  players: [string, string]
  /** Rounds to play, in turn. */
  rounds?: readonly RoundNumber[]
  /** Play whole games instead of single rounds. */
  match?: boolean
  without?: readonly Part[]
  /** People reach the rules as camera masks, 30 a second, instead of exact shapes. The computer never does. */
  camera?: boolean
}

/** One round. In pairs the first value is the first player of the setting. */
export interface Round {
  round: RoundNumber
  /** 1 when the first player won, -1 when the second did, 0 when nobody scored. */
  won: number
  score: [number, number]
  /** Who led at half time and when the bomb came: 1, -1 or 0. */
  leadHalf: number
  leadBomb: number
  /** Who was paid by the bomb. */
  bomb: number
  /** Whoever would win if the bomb burst now changed in the last 5 seconds. */
  lateFlip: boolean
  firstScore: number
  firstEmber: number
  goals: [number, number]
  emberPoints: [number, number]
  caught: [number, number]
  knocked: [number, number]
  thrown: [number, number]
  stolen: [number, number]
  crownHits: [number, number]
  /** Share of the round with a tired arm. */
  tired: [number, number]
}
export interface MatchResult {
  won: number
  rounds: Round[]
}

export function playRound({ players, without, camera }: Setting, round: RoundNumber, seed: number, flip: boolean): Round & { outcome: RoundOutcome } {
  const figures: PerSide<FigureSolid> = [new FigureSolid(0), new FigureSolid(1)]
  const first: Side = flip ? 1 : 0
  const outlineOf = (side: Side) => (camera && !players[side === first ? 0 : 1].startsWith('computer') ? new OutlineSolid() : null)
  const outlines: PerSide<OutlineSolid | null> = [outlineOf(0), outlineOf(1)]
  const game = new Game({ round, seed: seed >>> 0, bodies: [outlines[0] ?? figures[0], outlines[1] ?? figures[1]], without })
  const random = createRng((seed ^ 0x5bd1e995) >>> 0)
  const make = (side: Side) => createPlayer(players[side === first ? 0 : 1], game, side, seed + 31 * side + 5, random)
  // The first player draws the first random numbers on either side
  const one = make(first)
  const two = make(otherSide(first))
  const hands = first ? [two, one] : [one, two]
  const pair = (): [number, number] => [0, 0]
  const result: Round = {
    round, won: 0, score: pair(), leadHalf: 0, leadBomb: 0, bomb: 0, lateFlip: false, firstScore: TUNE.round, firstEmber: TUNE.round,
    goals: pair(), emberPoints: pair(), caught: pair(), knocked: pair(), thrown: pair(), stolen: pair(), crownHits: pair(), tired: pair(),
  }
  const sign = (side: Side | null) => (side === null ? 0 : side === first ? 1 : -1)
  const lead = () => Math.sign(game.score[first] - game.score[otherSide(first)])
  let half = false
  let shown = 0
  for (let tick = 0; !game.over; tick++) {
    for (const side of SIDES) {
      hands[side]!.update(1 / 60)
      figures[side].set(hands[side]!.hand(), 1 / 60)
      // The camera part also tells where the head is
      if (tick % 2 === 0) outlines[side]?.set(figures[side].mask()!, 1 / 30, { ...figures[side].head()!, r: 52 })
      else outlines[side]?.wait(1 / 60)
    }
    game.events = []
    game.advance(1 / 60)
    if (!half && game.time >= TUNE.round / 2) {
      half = true
      result.leadHalf = lead()
    }
    for (const side of SIDES) if (game.tired(side)) result.tired[side === first ? 0 : 1] += 1 / 60 / TUNE.round
    for (const event of game.events) {
      if (event.type === 'bombDropped') result.leadBomb = lead()
      if (!('side' in event) || event.side === null) continue
      const who = event.side === first ? 0 : 1
      if (event.type === 'sparkScored') {
        result.goals[who]++
        if (event.value > 1) result.emberPoints[who] += event.value
        result.firstScore = Math.min(result.firstScore, event.at)
      } else if (event.type === 'emberCaught') {
        result.caught[who]++
        result.firstEmber = Math.min(result.firstEmber, event.at)
      } else if (event.type === 'emberKnocked') result.knocked[who]++
      else if (event.type === 'sparkThrown') result.thrown[who]++
      else if (event.type === 'crownHit') {
        result.crownHits[who]++
        result.stolen[who] += event.value
      } else if (event.type === 'bombBurst') result.bomb = sign(event.side)
    }
    if (game.bomb && game.bomb.over !== null) {
      const now = Math.sign((game.score[first] - game.score[otherSide(first)]) - sign(game.bomb.over) * game.bomb.value)
      if (now && now !== shown) {
        if (shown && game.secondsLeft < 5) result.lateFlip = true
        shown = now
      }
    }
  }
  result.score = [game.score[first], game.score[otherSide(first)]]
  result.won = sign(game.winner())
  return { ...result, outcome: { score: [...game.score], winner: game.winner(), players: ['person', 'person'], poses: [null, null] } }
}

export function playMatch(setting: Setting, seed: number, flip: boolean): MatchResult {
  const random = createRng(seed >>> 0)
  const match = createMatch(random)
  const rounds: Round[] = []
  while (match.state().winner === null) {
    const round = playRound(setting, match.state().round, seed + 7001 * (rounds.length + 1), flip)
    rounds.push(round)
    match.add(round.outcome)
  }
  const won = match.state().winner === (flip ? 1 : 0) ? 1 : -1
  return { won, rounds }
}

/** Game number `index` of a setting. Sides change every time. */
export function playNumber(setting: Setting, seed: number, index: number): Round | MatchResult {
  const own = seed * 1_000_003 + index * 101
  // Pairs of games share the round, so every round is played from both sides
  const rounds = setting.rounds ?? [1, 2]
  const flip = index % 2 === 1
  return setting.match ? playMatch(setting, own, flip) : playRound(setting, rounds[(index >> 1) % rounds.length]!, own, flip)
}
