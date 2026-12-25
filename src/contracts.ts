/**
 * Shared types and constants. Every module builds against this file and imports nothing else from
 * another module's folder except the exports listed here.
 *
 *   src/core     createEngine: CreateEngine, createMatch: CreateMatch
 *   src/vision   createCameraSource(): VisionSource
 *                createMouseSource(stage: HTMLElement): VisionSource
 *                createTestSource(): TestSource
 *   src/flow     createFlow: CreateFlow, createPace(): Pace, saves(level, saving), createSession(modules: Modules, place: Place): Session
 *   src/screens  Screens: ComponentType<ScreensProps>, Board: ComponentType<BoardProps>, StripPage: ComponentType<StripPageProps>
 *   src/data     createLeaderboard(storage?: Storage): Leaderboard, createBoardLink(): BoardLink, savedStrip(): StripOffer | null,
 *                encodeStrip: EncodeStrip, decodeStrip: DecodeStrip, offerStrip(strip: StripPayload): StripOffer, qrCode(text: string): QrCode,
 *                dayOf(time), onNewDay(listener), startOffline(), savePicture(picture), maskToPose(mask, spark?): Pose | null
 *   src/audio    createSounds(): Sounds
 *   src/render   createRenderer: CreateRenderer, introSeconds(round), drawStrip(canvas, strip, width), createStripPicture(strip)
 *
 * Units: stage pixels, seconds and points, unless a line says otherwise.
 * Stage x grows to the right and y grows downward. Everything is already mirrored, as in a mirror.
 */

import type { HomePhase, Strip } from './render'

/* ---------- Sides, stage and grid ---------- */

/** 0 is the left player (white), 1 the right player (blue). */
export type Side = 0 | 1
/** One value per side: `[left, right]`. */
export type PerSide<T> = [T, T]
/** A place on the stage. */
export interface Point {
  x: number
  y: number
}

/** Both sides, for loops. */
export const SIDES = [0, 1] as const
/** The opposite side. */
export const otherSide = (side: Side): Side => (side === 0 ? 1 : 0)

/** The game space every position is measured in. */
export const STAGE = { width: 1280, height: 720, middle: 640 } as const
/** The grid of a mask. One cell covers 8 by 8 stage pixels. */
export const GRID = { width: 160, height: 90, cell: 8, length: 160 * 90 } as const

/** Most people found at once with `players: 'all'`. */
export const MOST_PEOPLE = 4
/** Points of a person's outline, and of a gap in it. */
export const OUTLINE_POINTS = 192
export const GAP_POINTS = 48

/** Length of one round of a game. A game is the best of three. */
export const ROUND_SECONDS = 30
/** Rounds a side must win to win the game. */
export const ROUNDS_TO_WIN = 2
/** How long someone may be out of view before the computer takes over. */
export const AWAY_SECONDS = 3
/** How long a second player can join. */
export const JOIN_SECONDS = 6
/** What is left of that once the second one has joined. */
export const BOTH_JOINED_SECONDS = 1.5
/** How long the end of a round shows, of the last round, and of one that nobody won and that is played again. */
export const ROUND_END_SECONDS = 2.5
export const LAST_ROUND_END_SECONDS = 3.5
export const AGAIN_SECONDS = 1.5
/** The photo booth: how many poses, and the countdown of each. */
export const POSES = 2
export const POSE_SECONDS = 3
/** How long the strip shows, and from when on a raised hand starts the next game. */
export const STRIP_SECONDS = 25
export const STRIP_ASKS_AFTER = 5
/** The longest visit, from the first raised hand to Home. */
export const VISIT_SECONDS = 180

/* ---------- Seeing players ---------- */

/** One player's outline: `GRID.length` cells, row by row from the top left. 0 is empty, 255 is body, 128 or more counts as inside. */
export type Mask = Uint8Array

/** Why there is no camera picture. */
export type CameraProblem =
  /** The person or the browser refused the camera. */
  | 'refused'
  /** No camera is connected. */
  | 'missing'
  /** Another program is using the camera. */
  | 'busy'
  /** The camera was disconnected while running. */
  | 'unplugged'
  /** The camera is connected but stopped sending pictures, for example after sleep. */
  | 'stalled'
  /** This browser or address cannot use a camera at all. Trying again does not help. */
  | 'unsupported'
  /** The browser is still waiting for the person to allow the camera. */
  | 'asking'
  /** The browser allows the camera but does not start it. */
  | 'silent'
  /** The part that finds people could not start, or any other error. */
  | 'failed'

/** State of a source: not started, waiting for permission or the first picture, giving frames, or one of the problems. */
export type CameraStatus = 'off' | 'starting' | 'ready' | CameraProblem

/** The empty room picture: never taken, in use, or no longer matching because the camera or the light changed. */
export type RoomStatus = 'unknown' | 'learned' | 'changed'

/**
 * A closed line in stage pixels as x0, y0, x1, y1 and so on, clockwise on the screen, the last point joined to the first.
 * The points are evenly spaced. Where a body goes on outside the picture the line passes up to 12 pixels outside the stage, so no edge needs special care.
 */
export type Outline = Float32Array

/** A place on a body. `confidence` is 0 to 1. At 0 it was not found, and `x`, `y` is the last place or a guess: do not draw it. */
export interface Landmark extends Point {
  confidence: number
}

/** One person in view. Left and right are as seen on the screen. The outlines are reused: copy what you need after the next frame. */
export interface Person {
  /** Stays the same while the person is in view, also from the home view into a round. Never reused until the page loads again. */
  id: number
  /** The side they play on, or null for someone passing by. With `players: 'all'` a side is given when `raise` reaches 1. */
  side: Side | null
  /** How large they appear: 1 is a player at the booth, 0.5 someone about twice as far away. */
  size: number
  /** `OUTLINE_POINTS` points around the body. They start below the torso and pass the left arm, the head and the right arm in this order. */
  outline: Outline
  /** Up to two closed spaces between body and arms, such as with a hand on the hip. `GAP_POINTS` points each. */
  gaps: readonly Outline[]
  /** Center of the head. `r` stays usable when the head is hidden for a moment. */
  head: Landmark & { r: number }
  /** Estimated from the head and the width below it, so never above 0.7. */
  shoulders: PerSide<Landmark>
  /** Middle of each hand. 0 while the hand is in front of the body or close to it: only the outline is seen. */
  hands: PerSide<Landmark>
  /** Progress of the raised hand: 0 to 1, in 1.2 s, or in 0.6 s with both hands clearly above the head. Stays 1 while the hands stay up. */
  raise: number
  /** Which way `raise` is filling, or null. */
  raising: 'both' | 'one' | null
}

/** Everything known about the players at one moment. Do not change it. The arrays are reused: copy what you need after the next frame. */
export interface VisionFrame {
  /** When the picture was taken, on the `performance.now()` clock, in ms. A new value means new masks. */
  time: number
  status: CameraStatus
  room: RoomStatus
  /** One outline per side, always both. All 0 when nobody is there or the status is not `ready`. */
  masks: PerSide<Mask>
  /** Whether a person is on each side. Short gaps are already smoothed out. Both false when the status is not `ready`. */
  present: PerSide<boolean>
  /**
   * Everyone shown, those further away first. In a round only the players. Empty for the mouse and when the status is not `ready`.
   * Someone is listed from their second picture on, before `present`, and for a moment after they were last seen.
   */
  people: readonly Person[]
  /** Set only by the mouse source: where the left player's hand should go. The masks are then empty and `present` is `[true, false]`. */
  hand: Point | null
}

/** Result of learning the empty room: done, someone was still in view, or no picture was available. */
export type LearnResult = 'learned' | 'occupied' | 'failed'

/** Where players come from: camera, mouse or test. */
export interface VisionSource {
  /**
   * Starts giving frames. Never rejects: problems arrive as a frame's `status`. A second call while running only changes `players`.
   * With 1 player, everyone in view belongs to side 0. With 2, people are told apart and an arm over the middle stays with its owner.
   * With 'all', the home view, up to `MOST_PEOPLE` people are found at any distance. Whoever raises the hands gets the side they stand on: its mask
   * and `present` are then filled. A second one gets the other side, and both are put in order from left to right.
   * With all places taken, someone clearly larger than the smallest passerby gets that one's place.
   * Going from 'all' to a number keeps those with a side, with the same `id` and outline. With 2 and only one of them, the other side stays empty, whoever
   * walks by: a second person joins with the gesture, so stay in 'all' until then. With 1 it is that person alone, on their side, and they glide to
   * the middle of it. In a round nobody who only stood beside a player takes the place of one who left, and somebody left alone keeps their side wherever
   * they stand, also after the camera or its worker broke off. Going back to 'all' frees both sides. A gesture that was completed before a change counts again only after the hands were down.
   * While started, the source keeps trying to recover from every problem except `unsupported`, without another call.
   */
  start(options: { players: 1 | 2 | 'all' }): Promise<void>
  /**
   * Stops and releases the camera. Safe to call at any time, and `start` works again afterwards. The learned room is kept.
   * It never leaves the worker, so it is lost if that has to be replaced: `room` is then `unknown` until it is learned again, which 'all' does by itself.
   */
  stop(): void
  /** Learns the empty room from the next pictures, in about a second. Never rejects. The mouse source answers `learned` at once. Playing works without it. */
  learnRoom(): Promise<LearnResult>
  /** Calls the listener for every new frame and every change of status or room. Returns the function that stops it. */
  subscribe(listener: (frame: VisionFrame) => void): () => void
  /** The newest frame, for a drawing loop. Status `off` before the first start. */
  latest(): VisionFrame
  /** With 'all': nobody is a player any more, also somebody who raised a hand before the game asked for it. A hand that is still up counts again only after it was down. Only the camera has it. */
  free?(): void
  /** For a slow computer: looks at every second picture of the camera, 15 a second, or at all of them again. Only the camera has it. */
  slowDown?(on: boolean): void
}

/** A source driven by a test. */
export interface TestSource extends VisionSource {
  /** Sends a frame. Missing fields keep their last value, and `time` moves on by 1000 / 30 ms. */
  push(frame: Partial<VisionFrame>): void
  /** What the next `learnRoom` calls answer. Starts as `learned`. */
  learnResult: LearnResult
}

/* ---------- A round ---------- */

/** Who controls a side. */
export type PlayerKind = 'person' | 'computer'
/** How the people in this round play. The mouse is always side 0. */
export type InputMode = 'camera' | 'mouse'

/**
 * Which round of the game this is. It decides what is in play:
 * 1 has sparks, throws and embers, 2 adds the crown, 3 adds the bomb.
 */
export type RoundNumber = 1 | 2 | 3

/** Everything that decides a round. The same options, step lengths and frames give the same round. */
export interface RoundOptions {
  round: RoundNumber
  mode: InputMode
  /** Who starts on each side. Either side can be the computer. */
  players: PerSide<PlayerKind>
  /** Strength of the computer, 0 to 1. */
  skill: number
  /** Any whole number from 0 to 2 ** 32 - 1. */
  seed: number
}

/** Default strength of the computer, set for strangers and not for practised players. */
export const COMPUTER_SKILL = 0.4

/** A cut-out person made of simple shapes, for the computer and the mouse player. */
export interface Figure {
  head: Point & { r: number }
  /** Rounded box. `x` and `y` are its top left corner. */
  torso: { x: number; y: number; width: number; height: number; r: number }
  /** Shoulder, elbow, hand: two straight pieces with round ends. */
  arm: [Point, Point, Point]
  /** Thickness of the arm. */
  armWidth: number
  /** Radius of the round hand at the end of the arm. */
  handRadius: number
}

/** What to draw for a player: a camera outline, a figure, or nobody (null). */
export type Body = { kind: 'mask'; mask: Mask } | { kind: 'figure'; figure: Figure } | null

/** A flying spark, or an ember that was launched or knocked loose (value above 1). */
export interface Spark extends Point {
  /** Stays the same while the spark lives. Never reused within a round. */
  id: number
  vx: number
  vy: number
  r: number
  /** Points it is worth, 1 to 5. */
  value: number
  /** Who threw it at the rival, while it flies as a throw. Otherwise null. */
  thrownBy: Side | null
}

/** A spark held still by a player, growing. `x`, `y` is where it touches the body: its center is `r` above. */
export interface Ember extends Point {
  r: number
  /** Points it is worth now, 1 to 5. */
  value: number
  /** 0 when caught, 1 when it burns out. */
  burn: number
}

/** The leader's crown. `x`, `y` is its center. */
export interface Crown extends Point {
  /** True just after a hit, while it cannot be hit again. */
  safe: boolean
}

/** The bomb of the last seconds. `x`, `y` is its center. */
export interface Bomb extends Point {
  r: number
  /** Points it pays when it bursts. */
  value: number
  /** The side it hangs over. The other side is paid. Null until it first leaves the middle. */
  over: Side | null
  secondsLeft: number
}

/** All there is to draw at one moment. Read only, and valid until the next `step`. */
export interface RoundSnapshot {
  /** Seconds played, 0 to `ROUND_SECONDS`. */
  time: number
  /** Seconds left, not rounded. Show `Math.ceil`. */
  secondsLeft: number
  score: PerSide<number>
  /** The opening in both walls: center and full height. It slides when it moves. */
  opening: { y: number; height: number }
  sparks: readonly Spark[]
  embers: PerSide<Ember | null>
  /** Null when that side is not leading by enough, or its head cannot be seen. */
  crowns: PerSide<Crown | null>
  bomb: Bomb | null
  bodies: PerSide<Body>
  /** An arm that waved without a rest or kept swinging the same way: draw it darker. Its hits only bounce until it rests or swings another way. Missing means neither. */
  tired?: PerSide<boolean>
  over: boolean
}

/** Fields every game event has. */
interface EventBase extends Point {
  /** Seconds into the round. */
  at: number
}

/** Each moment that needs a sound or a visual. `side` is the player who did it or it happened to, as each line says. */
export type GameEvent = EventBase &
  (
    | { /** A spark entered an opening. `side` gets `value` points. Above 1 it was an ember. */ type: 'sparkScored'; side: Side; value: number }
    | { /** `side` caught a spark by holding still. */ type: 'emberCaught'; side: Side; value: number }
    | { /** The ember `side` holds is now worth `value`. */ type: 'emberGrown'; side: Side; value: number }
    | { /** `side` flicked its ember away. */ type: 'emberLaunched'; side: Side; value: number }
    | { /** The ember fell from `side` because the body under it was gone. */ type: 'emberDropped'; side: Side; value: number }
    | { /** `side` held its ember too long and lost it. */ type: 'emberBurned'; side: Side; value: number }
    | { /** A spark struck by `side` crossed the middle as a throw. */ type: 'sparkThrown'; side: Side; value: number }
    | { /** The body of `side` stopped a throw. */ type: 'throwBlocked'; side: Side; value: number }
    | { /** A throw by `side` knocked the rival's ember loose. `value` is the ember's. */ type: 'emberKnocked'; side: Side; value: number }
    | { /** `side` now leads by enough to wear the crown. */ type: 'crownGained'; side: Side }
    | { /** `side` no longer leads by enough. */ type: 'crownLost'; side: Side }
    | { /** A throw by `side` hit the rival's crown and moved `value` points to `side`. */ type: 'crownHit'; side: Side; value: number }
    | { /** The bomb appeared. */ type: 'bombDropped'; value: number }
    | { /** The fuse ticked. Ticks come faster near the end. */ type: 'bombTicked'; secondsLeft: number }
    | { /** `side` pushed the bomb hard with the body. */ type: 'bombShoved'; side: Side }
    | { /** A throw by `side` hit the bomb. */ type: 'bombKnocked'; side: Side; value: number }
    | { /** The bomb crossed and now hangs over `side`. It is worth `value`. */ type: 'bombCrossed'; side: Side; value: number }
    | { /** The bomb burst and paid `value` to `side`, or nobody. */ type: 'bombBurst'; side: Side | null; value: number }
    | { /** The openings start sliding to height `y`. */ type: 'openingMoved' }
    | { /** The round ended. `side` won, or null when nobody scored at all. Always the last event. */ type: 'roundEnded'; side: Side | null }
  )

/** A player's best moment as a small outline. The rules still make it; the strip uses `StripFrame` instead. */
export interface Pose {
  /**
   * Closed outline as x0, y0, x1, y1 and so on. Whole numbers from 0 to 63, at most 40 points.
   * The body fills the box without stretching: the longer side spans 0 to 63, centered across, standing on y = 63.
   */
  points: readonly number[]
  /** The spark or ember of that moment on the same grid, or null. It may reach outside the box a little, from -16 to 79. */
  spark: (Point & { r: number }) | null
}

/** What the rules can say about a finished round. */
export interface RoundOutcome {
  score: PerSide<number>
  /** The higher score. On a tie, whoever scored last. Null only when nobody scored at all. */
  winner: Side | null
  /** Who controlled each side at the end. */
  players: PerSide<PlayerKind>
  /** Each side's best moment. Null when no body was seen. */
  poses: PerSide<Pose | null>
}

/** The game rules. No drawing, sound, camera, clock or `Math.random` inside. */
export interface GameEngine {
  /**
   * Moves the round on by the given seconds (longer than 0.1 counts as 0.1) and returns what happened, in order.
   * Pass the newest frame every time, also when it is unchanged: a changed `time` tells the engine the masks are new.
   * A person not in view is an empty body and the round goes on. After the end it does nothing and returns an empty list.
   */
  step(seconds: number, frame: VisionFrame): readonly GameEvent[]
  snapshot(): RoundSnapshot
  /** Hands a side to the computer or back to a person in the middle of a round. */
  setPlayer(side: Side, kind: PlayerKind): void
  /** Null until the round is over. */
  outcome(): RoundOutcome | null
}

export type CreateEngine = (options: RoundOptions) => GameEngine

/* ---------- A game of up to three rounds ---------- */

/** Where a game stands. A change makes a new object. */
export interface MatchState {
  /** The round to play now. After the end, the last one played. */
  round: RoundNumber
  /** Rounds won. */
  wins: PerSide<number>
  /** Who won the game, or null while it goes on. */
  winner: Side | null
  /** Every finished round that counted, in order. For the best single round and the moments on the strip. */
  rounds: readonly RoundOutcome[]
}

/** Counts rounds. The next round is played with `state().round` in its options. */
export interface Match {
  state(): MatchState
  /**
   * Adds a finished round and returns the new state. A round without a winner is played again once, with the same number.
   * If nobody wins that one either, a coin decides. After the end it changes nothing.
   */
  add(outcome: RoundOutcome): MatchState
}

/** `random` is like `Math.random` and used only for the coin. */
export type CreateMatch = (random: () => number) => Match

/** A finished game, as shown, saved and put on the strip. */
export interface MatchResult {
  /** Unique per game, so nothing is saved twice. */
  id: string
  /** Who had each side at the end. */
  players: PerSide<PlayerKind>
  /** "Player #12": counts up through the day. Null for the computer. */
  numbers: PerSide<number | null>
  /** The best single round. A person's rounds count only when that person finished them. */
  best: PerSide<number>
  /** Rounds won. */
  wins: PerSide<number>
  winner: Side
  /** When it ended, as `Date.now()`. */
  endedAt: number
}

/* ---------- Flow ---------- */

/** Both run by themselves. Only `home` offers the mouse when there is no camera; the booth never waits for a click. */
export type Place = 'booth' | 'home'

/** What the screens around a round share. */
export interface Playing {
  /** New for every round, also for one that is played again. The opening already has the id of the round after it. */
  id: string
  /** Where the game stands. In `roundEnd` the round that just ended is counted. */
  match: MatchState
  /** The round of this screen: in `intro` the coming one, in `roundEnd` the one that just ended. */
  options: RoundOptions
  /** Who has each side now. The computer takes over for someone who left, and gives the side back. */
  players: PerSide<PlayerKind>
}

/** The screen on show, with what it needs. Countdowns are in seconds, not rounded: show `Math.ceil`. */
export type Screen =
  /** Everybody passing by, until someone raises a hand. */
  | { name: 'home' }
  /** Someone has a side, and a second one can still join. The computer takes a side that stays empty. */
  | { name: 'joining'; joined: PerSide<boolean>; secondsLeft: number }
  /** The opening of a round. It has run for `introSeconds(options.round) - secondsLeft`. */
  | ({ name: 'intro'; secondsLeft: number } & Playing)
  | ({ name: 'round' } & Playing)
  /** `winner` is null when nobody scored: "Again", then the same round without its opening. */
  | ({ name: 'roundEnd'; winner: Side | null; secondsLeft: number } & Playing)
  /** The photo booth. Each pose is taken when its countdown ends. The result is final from here on: save it when this screen or `strip` opens. */
  | { name: 'posing'; result: MatchResult; pose: number; secondsLeft: number }
  /** `asks` is true once a raised hand starts the next game. */
  | { name: 'strip'; result: MatchResult; asks: boolean; secondsLeft: number }
  /** Home only: there is no camera picture, `camera` says why. A click plays with the mouse, and a working camera leads back to `home`. */
  | { name: 'mouse' }

/** Everything the flow knows. A change makes a new object. */
export interface FlowState {
  place: Place
  screen: Screen
  /** From the newest frame. A problem is told on the current screen, while the picture stands still and the source tries again. */
  camera: CameraStatus
  /** Which source should be running, and for whom. The app starts and stops sources to match. */
  source: { mode: InputMode; players: 1 | 2 | 'all' }
}

/** The few things that are not done with the body. A choice that makes no sense on the current screen does nothing. */
export type FlowAction =
  /** Home only, without a camera: start a game with the mouse, from `mouse` or from the strip of a mouse game once it `asks`. */
  | 'playWithMouse'
  /** End the opening of a round in a mouse game. With a camera a raised hand does it. */
  | 'skip'
  /** Go to Home, after something broke. */
  | 'leave'

/** Everything that can change the flow. */
export type FlowEvent =
  /** Time passed. Sent about 60 times a second. Nothing else moves countdowns. */
  | { type: 'tick'; seconds: number }
  /** News from the source: pass every frame on. It is read at once and not kept. */
  | { type: 'vision'; frame: Pick<VisionFrame, 'status' | 'present' | 'people'> }
  /** The engine finished the round with this id. */
  | { type: 'roundOver'; id: string; outcome: RoundOutcome }
  | { type: 'choose'; action: FlowAction }

/** Chance, time and numbers come from outside, so tests can repeat a run. */
export interface FlowOptions {
  place: Place
  /** Like `Math.random`. */
  random: () => number
  /** Like `Date.now`. */
  now: () => number
  /** The next free player number of today, `Leaderboard.takeNumber`. Called once per person when a game is over. */
  takeNumber: () => number
}

/** The state machine. */
export interface Flow {
  state(): FlowState
  send(event: FlowEvent): void
  /** Called after each change of state, not for an event that changed nothing. Returns the function that stops it. */
  subscribe(listener: () => void): () => void
}

export type CreateFlow = (options: FlowOptions) => Flow

/* ---------- Leaderboard, second screen, strip ---------- */

/** One score of today: a player's best single round of a game. */
export interface LeaderboardEntry {
  /** `MatchResult.id` and side, as in `abc-0`, so a game is saved once and those who just played are found. */
  id: string
  /** Shown as "Player #12". */
  number: number
  side: Side
  score: number
  /** When the game ended, as `Date.now()`. */
  at: number
}

/** Best scores and player numbers of the local date, kept after a restart. Highest first; on equal scores the earlier one stays ahead. */
export interface Leaderboard {
  /** The next number of today, from 1. Never the same twice on one day. */
  takeNumber(): number
  /** Saves every side played by a person and returns each place today, from 1. Null for the computer. Saving twice changes nothing. */
  add(result: MatchResult): PerSide<number | null>
  /** Today's best, at most `limit`. Empty after midnight. */
  top(limit: number): readonly LeaderboardEntry[]
}

/** A photo strip with what a phone needs to show it. It is the whole content of a strip link, and `drawStrip` draws it. */
export interface StripPayload extends Strip {
  /** Local date as YYYY-MM-DD. */
  day: string
  /** The side of whoever scans, or null for both. */
  side: Side | null
}

/**
 * Makes the text after `#/strip/`: digits and capital letters only, at most 500, so the code stays at version 15 or lower.
 * The figures are reduced to fit and look nearly the same. Takes some milliseconds: call it while nothing moves.
 */
export type EncodeStrip = (strip: StripPayload) => string
/** Reads that text. It comes from a link anyone can edit, so everything is checked. Null when it is not a valid strip. */
export type DecodeStrip = (text: string) => StripPayload | null

/** A QR code as rows of cells, true is dark. No quiet zone: leave four light cells around it. */
export type QrCode = readonly (readonly boolean[])[]

/** A strip to take home: the code holds `url`. Null when this address does not open on a phone. */
export interface StripOffer {
  strip: StripPayload
  url: string | null
}

/** All the second screen shows. */
export interface BoardState {
  /** Today's best five. */
  entries: readonly LeaderboardEntry[]
  /** The last strip. It stays until the next one. */
  offer: StripOffer | null
}

/** Messages between the game window and the second screen. The whole state is always sent, so a missed message does no harm. */
export type BoardMessage =
  /** The second screen opened and wants the state. */
  | { type: 'hello' }
  | { type: 'state'; state: BoardState }

/** The link between the two windows, over BroadcastChannel. */
export interface BoardLink {
  /** Game window: sends the state now, and again whenever a second screen says hello. */
  publish(state: BoardState): void
  /** Second screen: says hello, then calls the listener with every state. Returns the function that stops it. */
  watch(listener: (state: BoardState) => void): () => void
  close(): void
}

/* ---------- Sound ---------- */

/** Sounds outside the rules: a countdown second, the start of a round, a new best score today. */
export type SoundCue = 'count' | 'start' | 'newBest'

/** Moments around a game. */
export type BoothCue =
  | { /** A raised hand was accepted: this side has a player. */ type: 'handSelected'; side: Side }
  | { /** The picture of a pose is taken. */ type: 'poseTaken' }
  | { /** The strip shows its next picture, counted from 0. */ type: 'stripFrame'; index: number }
  | { type: 'stripDone' }
  | { /** The eye shuts and opens once. */ type: 'eyeBlinked' }
  | { /** The second between the eye and the figures. */ type: 'loading' }

/** All sound, made in code. Every call is safe before `unlock`, when muted and without audio support. */
export interface Sounds {
  /** Call from any click or key, since browsers block sound until then. Safe to repeat. */
  unlock(): void
  play(sound: SoundCue | GameEvent | BoothCue): void
  /** Sounds that last, such as the hum of a growing ember. Call once per drawn picture, and with null when no round runs. */
  update(snapshot: RoundSnapshot | null): void
  /** Kept after a restart. */
  muted(): boolean
  setMuted(muted: boolean): void
}

/* ---------- Drawing ---------- */

/** Draws on one canvas in stage pixels and scales to the canvas's size on the page. */
export interface Renderer {
  /** One picture of a round: walls, openings, bodies, sparks, embers, crowns, bomb, scores and seconds. `seconds` since the last call, for effects. */
  drawRound(snapshot: RoundSnapshot, events: readonly GameEvent[], seconds: number): void
  /** Only the live outlines in the players' colors on a clear canvas, while someone joins. */
  drawPlayers(frame: VisionFrame): void
  clear(): void
  /** Stops watching the canvas size. */
  dispose(): void
}

export type CreateRenderer = (canvas: HTMLCanvasElement, options: { reducedMotion: boolean }) => Renderer

/* ---------- Screens ---------- */

/** The game window: shows `state.screen` and reports choices. It owns no timers and no game state. */
export interface ScreensProps {
  state: FlowState
  /** What the tab says on Home, from `drawHome`. */
  phase: HomePhase
  choose: (action: FlowAction) => void
  /** Today's best five. Empty until the first game of the day is over. */
  entries: readonly LeaderboardEntry[]
  /** The strip on the strip screen, once it is made. */
  offer: StripOffer | null
  /** Called with the one canvas that stays on every screen, and with null when it goes away. Keep it stable. */
  canvasRef: (canvas: HTMLCanvasElement | null) => void
}

/** The second screen. Null until the first state arrives. */
export interface BoardProps {
  state: BoardState | null
}

/** The page behind a strip link. Null when the link is not a valid strip. */
export interface StripPageProps {
  strip: StripPayload | null
}
