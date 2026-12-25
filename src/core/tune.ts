import { COMPUTER_SKILL, ROUND_SECONDS, STAGE } from '../contracts'

/** Every number of the rules, tuned with `tools/sim.mts`. Stage pixels and seconds, so speeds are pixels per second. */
export const TUNE = {
  /** Length of a round and of one step of the rules. */
  round: ROUND_SECONDS,
  step: 1 / 120,

  // Openings: they slide to the next height at each third of the round.
  goalHeight: 260,
  goalY: [430, 300, 370],

  // Sparks
  gravity: 420,
  spawnEvery: 0.7,
  spawnSpread: 340,
  /** How strongly a swat toward the own wall curves into the opening. */
  assist: 4,
  /** A real swat, not a spark bouncing off a body. It then flies at least `swatSpeed` toward the own wall. */
  swat: 220,
  swatSpeed: 520,
  /** No hit sends a spark faster than this, so the eye can follow it. */
  swatMost: 1000,
  /** How much a hit sends it the way the hand goes, from 0 to 1. The rest is the shape of the hand, which a camera sees only roughly. */
  swatAim: 0.35,
  /** Seconds in which a side that hit a spark cannot hit it again, only take it along faster: a hand that swings back passes it. */
  hitRest: 0.2,
  /** The same after a swing home, so that the own head and shoulders are not in the way. */
  homeRest: 0.35,
  /** Bodies reach this far past their edge for sparks, in radii of the spark. */
  reach: 0.6,
  /** How a spark comes off a body: 1 is not at all, 2 as fast as it came. And the same off somebody in front of a camera who holds still. */
  bounce: 1.75,
  softBounce: 1.5,
  /** An edge that went less than this in the last moment, in pixels, only trembles. A slow arm goes further. */
  trembles: 8,
  /** Seconds a spark can lie on a body or be stuck in it. Then it falls through for as long as `slips`. */
  lies: 0.35,
  slips: 1,
  /** A spark inside a body comes out by at most this many pixels a step. */
  pushOut: 4,

  // Tired arms: a side has effort from 0 to 1.
  /** Speed at which a hand counts as moving. */
  fast: 300,
  /** Seconds of moving without a rest until tired. */
  tireIn: 2,
  /** Seconds of rest from fully tired to fresh. */
  restIn: 0.8,

  // Habit: a hand that keeps going the same way, whatever the sparks do, wears out too.
  /** Swings it remembers, and how near, how much in the same direction and how often counts as the same way. */
  habitSwings: 18,
  habitNear: 20,
  habitSame: 0.92,
  habitPasses: 3,
  /** Seconds of swinging along a worn way until it counts, and along a new one until it is over. */
  habitIn: 0.2,
  habitOut: 0.12,

  // Throws: the first ones come a little later, so a stranger sees sparks alone first.
  throwFrom: 2,
  strike: 450,
  strikeMoved: 12,
  strikeLife: 0.45,
  /** A hit this soon after a swat home is the hand coming back. */
  strikeRest: 0.35,
  strikeToward: 0.3,
  throwSpeed: 650,
  /** Seconds in which a spark gets most of the way to that speed. */
  throwIn: 0.08,
  throwGravity: 0.35,
  bendRange: 320,
  bendRate: 6,

  // Embers: a hand is still when it went less than `calm` times `calmFor` pixels in the last moment. Only then it catches, and only then they grow.
  calm: 80,
  calmFor: 0.2,
  /** No catching this close to the middle. */
  emberGap: 90,
  /** Seconds held still until worth 1, 2, 3, 4 and 5. */
  growAt: [0, 0.92, 1.25, 2.8, 5],
  burnAt: 8,
  follow: 40,
  launch: 420,
  launchPoints: 3,
  launchWait: 0.3,
  lostFor: 0.15,
  /** A throw that hit comes back: seconds until it is over the thrower's side, and its speed upward. */
  returnTime: 1.7,
  returnLift: 430,
  /** Extra reach of a throw around an ember. */
  knockReach: 52,
  /** Seconds a knocked ember needs to come down, and how far on the thrower's side of the middle. */
  knockTime: 2.3,
  knockOwn: 120,

  // Crown
  crownLead: 2,
  crownKeep: 1,
  crownR: 36,
  /** Center above the top of the head. */
  crownUp: 40,
  crownReach: 6,
  /** Seconds in which it follows the head most of the way. */
  crownFollow: 0.05,
  /** A hit takes the value of the spark plus this, up to the most. */
  stealPlus: 2,
  stealMost: 4,
  crownSafe: 2,

  // Bomb
  bombFrom: 17,
  bombR: 60,
  bombGravity: 0.25,
  bombTop: 170,
  bombFloor: 620,
  bombBase: 2,
  bombStep: 1,
  bombMost: 4,
  /** How far past the middle counts as crossed. */
  bombPast: 40,
  bombKnock: 260,

  /** Strength of the computer in the balance check. */
  skill: COMPUTER_SKILL,
}

export const MIDDLE = STAGE.middle
export const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value)
/** Radius of a spark or ember of this value. */
export const radiusOf = (value: number) => 11 + 5 * (value - 1)
