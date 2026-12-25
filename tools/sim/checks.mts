/** What is measured, and what it should be. */
import { createRng } from '../../src/core/rng'
import type { MatchResult, Round, Setting } from './play.mts'
import { FOUND, MINDLESS, randomHand } from './players.mts'

/** Every mindless hand must stay under this, against both rivals. */
export const MINDLESS_MOST = 0.4

const pair = (one: string, two: string, more: Partial<Setting> = {}): Setting => ({ players: [one, two], ...more })

const DUELS: Record<string, Setting> = {
  round1: pair('ordinary', 'ordinary', { rounds: [1] }),
  round2: pair('ordinary', 'ordinary', { rounds: [2] }),
  round2NoCrown: pair('ordinary', 'ordinary', { rounds: [2], without: ['crown'] }),
  round3: pair('ordinary', 'ordinary', { rounds: [3] }),
  aim: pair('ordinary', 'noAim'),
  duck: pair('alwaysDuck', 'neverDuck', { rounds: [2] }),
  hold3: pair('hold3', 'never'),
  hold3Safe: pair('hold3', 'calm'),
  hold5: pair('hold5', 'never'),
  thrower: pair('thrower', 'calm'),
  trailer: pair('trailer', 'ordinary', { rounds: [2] }),
  shoveIgnore: pair('ordinary', 'ignorer', { rounds: [3] }),
  shoveConstant: pair('ordinary', 'constant', { rounds: [3] }),
  ordinaryComputer: pair('ordinary', 'computer'),
  ordinaryStrong: pair('ordinary', 'computer 0.8'),
  noviceComputer: pair('novice', 'computer'),
  visitorComputer: pair('visitor', 'computer'),
}
const MATCHES: Record<string, Setting> = {
  matchEqual: pair('ordinary', 'ordinary', { match: true }),
  matchBetter: pair('ordinary', 'learner', { match: true }),
  matchVisitor: pair('visitor', 'computer', { match: true }),
  matchVisitors: pair('visitor', 'visitor', { match: true }),
}
/** All rounds in turn, so every part is there. */
const HANDS: Record<string, Setting> = {}
for (const hand of [...Object.keys(MINDLESS), ...FOUND]) for (const rival of ['ordinary', 'computer']) HANDS[`${hand} against ${rival}`] = pair(hand, rival, { rounds: [1, 2, 3] })

/** Camera masks take far longer than shapes, so only the checks that depend most on the kind of body. */
const CAMERA: Record<string, Setting> = {
  camRound1: pair('ordinary', 'ordinary', { rounds: [1], camera: true }),
  camVisitor: pair('visitor', 'computer', { camera: true }),
  camAim: pair('ordinary', 'noAim', { camera: true }),
  camHold3: pair('hold3', 'never', { camera: true }),
}
/** The mindless hands that came closest with exact shapes. */
const CAMERA_HANDS = ['circle 0.8 0.2/0.5', 'loose circle 0.8 0.3/0.6', 'circle 1.2 0.6/0.3', 'loose circle 1.2 0.2/0.5', 'loose circle 1.8 0.3/0.3', 'loose chop 330 0.15/0.4', 'wave']
for (const hand of CAMERA_HANDS) for (const rival of ['ordinary', 'computer']) CAMERA[`${hand} against ${rival}`] = pair(hand, rival, { rounds: [1, 2, 3], camera: true })

/** 300 mindless hands nobody thought of. Another seed gives others. */
function search(seed: number): Record<string, Setting> {
  const settings: Record<string, Setting> = {}
  const random = createRng(seed)
  for (let i = 0; i < 100; i++) {
    for (const kind of ['ellipse', 'drift', 'fan'] as const) {
      const hand = randomHand(kind, random)
      settings[`${hand} against computer`] = pair(hand, 'computer', { rounds: [1, 2, 3] })
    }
  }
  return settings
}

export const settings = (seed: number) => ({ duels: DUELS, matches: MATCHES, mindless: HANDS, search: search(seed), camera: CAMERA })
export type Group = keyof ReturnType<typeof settings>

export const mean = <T,>(list: readonly T[], of: (item: T) => number) => list.reduce((sum, item) => sum + of(item), 0) / (list.length || 1)
export const share = <T,>(list: readonly T[], when: (item: T) => boolean) => mean(list, (item) => (when(item) ? 1 : 0))
/** Rounds without any score count for nobody. */
export const wins = (list: readonly { won: number }[]) => share(list.filter(({ won }) => won), ({ won }) => won > 0)

export interface Check {
  text: string
  /** Results it needs, by name. */
  needs: string[]
  least?: number
  most?: number
  unit?: 's'
  /** Not a target, only good to know. */
  info?: true
  measure: (results: (name: string) => Round[]) => number
}
const keeps = (list: Round[], lead: 'leadHalf' | 'leadBomb') => share(list.filter((round) => round[lead] && round.won), (round) => round[lead] === round.won)
const winCheck = (name: string, text: string, least?: number, most?: number, info?: true): Check => ({ text, needs: [name], least, most, info, measure: (of) => wins(of(name)) })
const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0

export const DUEL_CHECKS: Check[] = [
  { text: 'first point, middle round', needs: ['round1'], most: 2.5, unit: 's', measure: (of) => median(of('round1').map((round) => round.firstScore)) },
  { text: 'an ember is caught in the first 5 s', needs: ['round1'], least: 0.6, measure: (of) => share(of('round1'), (round) => round.firstEmber <= 5) },
  { text: 'share of points from embers in round 1', needs: ['round1'], least: 0.2, most: 0.5, measure: (of) => mean(of('round1'), (r) => r.emberPoints[0] + r.emberPoints[1]) / mean(of('round1'), (r) => r.score[0] + r.score[1]) },
  winCheck('aim', 'aiming throws beats never aiming', 0.53, 0.58),
  winCheck('duck', 'always ducking beats never ducking', 0.515, 0.58),
  winCheck('hold3', 'holding to 3 beats never holding', 0.5, 0.6),
  winCheck('hold5', 'always holding to 5 loses to a side that throws', undefined, 0.5),
  winCheck('thrower', 'constant throwing loses to a side that never holds', undefined, 0.5),
  {
    text: 'throwing cuts the ember income of a holder', needs: ['hold3', 'hold3Safe'], least: 0.25,
    measure: (of) => 1 - mean(of('hold3'), (round) => round.emberPoints[0]) / mean(of('hold3Safe'), (round) => round.emberPoints[0]),
  },
  { text: 'round 2: a crown is hit', needs: ['round2'], least: 0.6, measure: (of) => share(of('round2'), (round) => round.crownHits[0] + round.crownHits[1] > 0) },
  { text: 'round 2: behind at half time still wins', needs: ['round2'], least: 0.28, most: 0.42, measure: (of) => 1 - keeps(of('round2'), 'leadHalf') },
  { text: '  the same without the crown', needs: ['round2NoCrown'], info: true, measure: (of) => 1 - keeps(of('round2NoCrown'), 'leadHalf') },
  winCheck('trailer', 'round 2: trailing on purpose loses', undefined, 0.5),
  { text: 'round 3: leader when the bomb comes still wins', needs: ['round3'], least: 0.55, most: 0.7, measure: (of) => keeps(of('round3'), 'leadBomb') },
  { text: 'round 3: whoever the bomb pays wins', needs: ['round3'], least: 0.65, most: 0.75, measure: (of) => share(of('round3').filter((round) => round.bomb), (round) => round.bomb === round.won) },
  { text: 'round 3: who would win changes in the last 5 s', needs: ['round3'], least: 0.25, measure: (of) => share(of('round3'), (round) => round.lateFlip) },
  winCheck('shoveIgnore', 'round 3: a timed shove beats ignoring the bomb', 0.5),
  winCheck('shoveConstant', 'round 3: a timed shove beats constant shoving', 0.5),
  winCheck('ordinaryComputer', 'ordinary player beats the default computer', 0.5),
  winCheck('ordinaryStrong', 'ordinary player beats the computer at 0.8', 0.5),
  winCheck('visitorComputer', 'visitor beats the default computer', 0.35, 0.6),
  winCheck('noviceComputer', 'novice who only scores beats the default computer', undefined, undefined, true),
  { text: 'visitor: share of the round with a tired arm', needs: ['visitorComputer'], most: 0.05, measure: (of) => mean(of('visitorComputer'), (round) => round.tired[0]) },
  { text: 'ordinary: share of the round with a tired arm', needs: ['round1'], most: 0.05, measure: (of) => mean(of('round1'), (round) => round.tired[0]) },
]
export const CAMERA_CHECKS: Check[] = [
  { text: 'camera: first point, middle round', needs: ['camRound1'], most: 2.5, unit: 's', measure: (of) => median(of('camRound1').map((round) => round.firstScore)) },
  { text: 'camera: an ember is caught in the first 5 s', needs: ['camRound1'], least: 0.6, measure: (of) => share(of('camRound1'), (round) => round.firstEmber <= 5) },
  { text: 'camera: ordinary, share with a tired arm', needs: ['camRound1'], most: 0.05, measure: (of) => mean(of('camRound1'), (round) => round.tired[0]) },
  { text: 'camera: visitor, share with a tired arm', needs: ['camVisitor'], most: 0.05, measure: (of) => mean(of('camVisitor'), (round) => round.tired[0]) },
  winCheck('camVisitor', 'camera: visitor beats the default computer', 0.35, 0.6),
  winCheck('camAim', 'camera: aiming throws beats never aiming', 0.53, 0.58),
  winCheck('camHold3', 'camera: holding to 3 beats never holding', 0.5, 0.6),
  ...Object.keys(CAMERA).filter((name) => name.includes(' against ')).map((name) => winCheck(name, `camera: ${name}`, undefined, MINDLESS_MOST)),
]

export interface MatchCheck extends Omit<Check, 'measure'> {
  measure: (results: (name: string) => MatchResult[]) => number
}
const hasEmber = ({ rounds }: MatchResult) => rounds[0]!.caught[0] > 0
const crownHit = ({ rounds }: MatchResult) => rounds.some(({ round, crownHits }) => round === 2 && crownHits[0] + crownHits[1] > 0)
export const MATCH_CHECKS: MatchCheck[] = [
  { text: 'game: clearly better player wins', needs: ['matchBetter'], least: 0.75, most: 0.9, measure: (of) => wins(of('matchBetter')) },
  { text: 'game: equal players reach round 3', needs: ['matchEqual'], least: 0.42, most: 0.58, measure: (of) => share(of('matchEqual'), ({ rounds }) => rounds.length > 2) },
  { text: 'first game against the computer: visitor wins', needs: ['matchVisitor'], least: 0.3, most: 0.6, measure: (of) => wins(of('matchVisitor')) },
  { text: 'first game: visitor holds an ember in round 1', needs: ['matchVisitor'], least: 0.5, measure: (of) => share(of('matchVisitor'), hasEmber) },
  { text: 'first game: a crown is hit in round 2', needs: ['matchVisitor'], least: 0.5, measure: (of) => share(of('matchVisitor'), crownHit) },
  { text: 'two visitors: the left one holds an ember in round 1', needs: ['matchVisitors'], least: 0.5, measure: (of) => share(of('matchVisitors'), hasEmber) },
  { text: 'two visitors: a crown is hit in round 2', needs: ['matchVisitors'], least: 0.5, measure: (of) => share(of('matchVisitors'), crownHit) },
]
