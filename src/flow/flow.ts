import { createMatch } from '../core'
import {
  AGAIN_SECONDS,
  AWAY_SECONDS,
  BOTH_JOINED_SECONDS,
  COMPUTER_SKILL,
  JOIN_SECONDS,
  LAST_ROUND_END_SECONDS,
  POSE_SECONDS,
  POSES,
  ROUND_END_SECONDS,
  SIDES,
  STRIP_ASKS_AFTER,
  STRIP_SECONDS,
  VISIT_SECONDS,
  type CameraStatus,
  type CreateFlow,
  type FlowAction,
  type FlowEvent,
  type FlowState,
  type InputMode,
  type Match,
  type MatchResult,
  type PerSide,
  type PlayerKind,
  type Playing,
  type RoundOptions,
  type RoundOutcome,
  type Screen,
  type Side,
} from '../contracts'
import { introSeconds } from '../render'

/** How long a game waits for a camera that stopped. */
export const NO_CAMERA_SECONDS = 10
/** How long the strip stays when nobody is there any more. */
export const STRIP_AWAY_SECONDS = 4
/** The strip gets shorter after a very long game, but never shorter than this: time to take out a phone and scan. */
export const LEAST_STRIP_SECONDS = 10
/** An opening cannot be skipped before this. */
export const SKIP_AFTER = 0.5

const isProblem = (status: CameraStatus) => status !== 'off' && status !== 'starting' && status !== 'ready'
const HOME: FlowState['source'] = { mode: 'camera', players: 'all' }

export const createFlow: CreateFlow = ({ place, random, now, takeNumber }) => {
  const listeners = new Set<() => void>()
  let state: FlowState = { place, screen: { name: 'home' }, camera: 'off', source: HOME }

  // What the newest frame says.
  const present: PerSide<boolean> = [false, false]
  const raise: PerSide<number> = [0, 0]
  let anyone = false
  /** Hands seen down on this screen. Only then does a raised one count, so one gesture never does two things. */
  const rested: PerSide<boolean> = [false, false]

  // The visit.
  let match: Match = createMatch(random)
  /** Sides that began as a person. Only they can come back. */
  let joined: PerSide<boolean> = [false, false]
  let players: PerSide<PlayerKind> = ['computer', 'computer']
  /** Seconds each side has been out of view. */
  const away: PerSide<number> = [0, 0]
  /** Seconds since the first raised hand. */
  let visit = 0
  /** Seconds on this screen. */
  let shown = 0
  /** Seconds nobody has been there. */
  let empty = 0
  /** Seconds without a camera picture. */
  let dark = 0
  let bothJoined = false
  let ids = 0

  function set(next: Partial<FlowState>) {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }

  /** Opens a screen. News from another kind of source no longer counts. */
  function show(screen: Screen, source = state.source) {
    shown = empty = dark = 0
    rested.fill(false)
    if (source.mode !== state.source.mode) {
      present.fill(false)
      raise.fill(0)
      anyone = false
      return set({ screen, source, camera: 'off' })
    }
    set(source.players === state.source.players ? { screen } : { screen, source })
  }
  function goHome() {
    show({ name: 'home' }, HOME)
    // Without a camera, home offers the mouse at once.
    answer()
  }

  const newId = () => `${now().toString(36)}-${++ids}-${Math.floor(random() * 1e9).toString(36)}`
  const called = () => SIDES.some((side) => present[side] && rested[side] && raise[side] >= 1)

  function join() {
    visit = 0
    bothJoined = present[0] && present[1]
    show({ name: 'joining', joined: [...present], secondsLeft: bothJoined ? BOTH_JOINED_SECONDS : JOIN_SECONDS }, HOME)
  }

  function startMatch(mode: InputMode) {
    if (mode === 'mouse') visit = 0
    joined = mode === 'mouse' ? [true, false] : [...present]
    players = [joined[0] ? 'person' : 'computer', joined[1] ? 'person' : 'computer']
    away.fill(0)
    match = createMatch(random)
    openRound({ mode, players: joined[0] && joined[1] ? 2 : 1 })
  }

  /** A new round with a new id and seed. */
  function playing(mode: InputMode): Playing {
    const options: RoundOptions = { round: match.state().round, mode, players: [...players], skill: COMPUTER_SKILL, seed: Math.floor(random() * 2 ** 32) }
    return { id: newId(), match: match.state(), options, players: options.players }
  }
  function openRound(source = state.source) {
    const next = playing(source.mode)
    show({ name: 'intro', ...next, secondsLeft: introSeconds(next.options.round) }, source)
  }
  const startRound = ({ id, match, options, players }: Playing) => show({ name: 'round', id, match, options, players })

  function endRound(id: string, outcome: RoundOutcome) {
    const { screen } = state
    if (screen.name !== 'round' || screen.id !== id) return
    const { rounds } = match.state()
    const after = match.add(outcome)
    // A coin decides the second time nobody scores, so the winner is not always the one in the outcome.
    const winner = after.rounds.length > rounds.length ? after.rounds.at(-1)!.winner : null
    const secondsLeft = winner === null ? AGAIN_SECONDS : after.winner === null ? ROUND_END_SECONDS : LAST_ROUND_END_SECONDS
    show({ name: 'roundEnd', id, match: after, options: screen.options, players: screen.players, winner, secondsLeft })
  }

  function afterRound({ winner }: Extract<Screen, { name: 'roundEnd' }>) {
    if (winner === null) return startRound(playing(state.source.mode))
    const over = match.state()
    if (over.winner === null) return openRound()
    const best = (side: Side) => Math.max(0, ...over.rounds.filter((round) => players[side] === 'computer' || round.players[side] === 'person').map((round) => round.score[side]))
    const number = (side: Side) => (players[side] === 'person' ? takeNumber() : null)
    const result: MatchResult = { id: newId(), players: [...players], numbers: [number(0), number(1)], best: [best(0), best(1)], wins: over.wins, winner: over.winner, endedAt: now() }
    // Nobody can pose with a mouse.
    if (state.source.mode === 'mouse') showStrip(result)
    else show({ name: 'posing', result, pose: 0, secondsLeft: POSE_SECONDS })
  }

  function showStrip(result: MatchResult) {
    const secondsLeft = Math.max(LEAST_STRIP_SECONDS, Math.min(STRIP_SECONDS, VISIT_SECONDS - visit))
    show({ name: 'strip', result, asks: false, secondsLeft }, state.source.mode === 'mouse' ? state.source : HOME)
  }

  /** Follows who left and who came back. False when everybody is gone. */
  function follow(seconds: number): boolean {
    if (state.source.mode === 'mouse') return true
    let changed = false
    for (const side of SIDES) {
      if (!joined[side]) continue
      away[side] = present[side] ? 0 : away[side] + seconds
      const kind: PlayerKind = away[side] >= AWAY_SECONDS ? 'computer' : 'person'
      if (kind === players[side]) continue
      players = [side ? players[0] : kind, side ? kind : players[1]]
      changed = true
    }
    if (!players.includes('person')) return false
    const { screen } = state
    if (changed && 'players' in screen) set({ screen: { ...screen, players } })
    return true
  }

  function tick(seconds: number) {
    const { name } = state.screen
    if (name === 'home' || name === 'mouse') return
    visit += seconds
    // The strip needs no camera. Everything else stands still without one, so nobody counts as gone.
    if (state.camera !== 'ready' && name !== 'strip') {
      dark += seconds
      if (dark >= NO_CAMERA_SECONDS) goHome()
      return
    }
    dark = 0
    shown += seconds
    if (name === 'joining' || name === 'strip') {
      const gone = name === 'joining' ? !present[0] && !present[1] : state.source.mode === 'camera' && state.camera === 'ready' && !anyone
      empty = gone ? empty + seconds : 0
      if (empty >= (name === 'joining' ? AWAY_SECONDS : STRIP_AWAY_SECONDS)) return goHome()
    } else if (!follow(seconds)) return goHome()

    const { screen } = state
    if (!('secondsLeft' in screen)) return
    const secondsLeft = screen.secondsLeft - seconds
    if (secondsLeft <= 0) return next(screen)
    if (screen.name === 'strip' && !screen.asks && shown >= STRIP_ASKS_AFTER) {
      // A hand that was already up is not an answer to the question.
      rested.fill(false)
      return set({ screen: { ...screen, asks: true, secondsLeft } })
    }
    set({ screen: { ...screen, secondsLeft } })
    answer()
  }

  /** The time of a screen is up. */
  function next(screen: Extract<Screen, { secondsLeft: number }>) {
    switch (screen.name) {
      case 'joining':
        return present[0] || present[1] ? startMatch('camera') : goHome()
      case 'intro':
        return startRound(screen)
      case 'roundEnd':
        return afterRound(screen)
      case 'posing':
        if (screen.pose + 1 < POSES) return show({ ...screen, pose: screen.pose + 1, secondsLeft: POSE_SECONDS })
        return showStrip(screen.result)
      case 'strip':
        return goHome()
    }
  }

  /** What the people in view ask for. */
  function answer() {
    const { screen, camera } = state
    if (camera === 'ready')
      switch (screen.name) {
        case 'home':
          if (called()) join()
          return
        case 'mouse':
          return goHome()
        case 'joining': {
          if (screen.joined[0] === present[0] && screen.joined[1] === present[1]) return
          const first = !bothJoined && present[0] && present[1]
          bothJoined ||= first
          return set({ screen: { ...screen, joined: [...present], secondsLeft: first ? BOTH_JOINED_SECONDS : screen.secondsLeft } })
        }
        case 'intro':
          if (shown >= SKIP_AFTER && called()) startRound(screen)
          return
        case 'strip':
          if (screen.asks && called()) join()
          return
        default:
          return
      }
    if (place === 'home' && screen.name === 'home' && isProblem(camera)) show({ name: 'mouse' })
  }

  function see({ status, present: there, people }: Extract<FlowEvent, { type: 'vision' }>['frame']) {
    // While the source keeps trying, the problem stays on show instead of flickering.
    const camera = status === 'starting' && isProblem(state.camera) ? state.camera : status
    anyone = people.length > 0
    raise.fill(0)
    for (const person of people) if (person.side !== null) raise[person.side] = person.raise
    for (const side of SIDES) {
      present[side] = camera === 'ready' && there[side]
      if (camera === 'ready' && raise[side] === 0) rested[side] = true
    }
    if (camera !== state.camera) set({ camera })
    answer()
  }

  function choose(action: FlowAction) {
    const { screen, source } = state
    switch (action) {
      case 'playWithMouse':
        if (place === 'home' && (screen.name === 'mouse' || (screen.name === 'strip' && screen.asks && source.mode === 'mouse'))) startMatch('mouse')
        return
      case 'skip':
        if (screen.name === 'intro' && source.mode === 'mouse' && shown >= SKIP_AFTER) startRound(screen)
        return
      case 'leave':
        if (screen.name !== 'home') goHome()
        return
    }
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    send(event) {
      switch (event.type) {
        case 'tick':
          if (event.seconds > 0 && Number.isFinite(event.seconds)) tick(event.seconds)
          return
        case 'vision':
          return see(event.frame)
        case 'roundOver':
          return endRound(event.id, event.outcome)
        case 'choose':
          return choose(event.action)
      }
    },
  }
}
