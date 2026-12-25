import { SIDES, STAGE, type BoothCue, type Ember, type GameEvent, type Side, type SoundCue } from '../contracts'

/** Everything that can be played. */
export type Sound = SoundCue | GameEvent | BoothCue

/**
 * `glass` is the left player: a clear bell of even overtones. `reed` is the right player: hollow, of odd overtones.
 * `bell` belongs to nobody. The overtones carry each voice on speakers that cannot play its lowest part.
 */
export type Wave = 'sine' | 'glass' | 'reed' | 'bell' | 'noise'

/** One struck note or puff of noise. It is loudest at once and then fades. Pitches in Hz, times in seconds. */
export interface Tone {
  wave: Wave
  from: number
  to: number
  /** Time to get from the first pitch to the second. */
  bend: number
  /** When it starts within the sound. */
  at: number
  length: number
  gain: number
  /** Time to full loudness. */
  attack: number
}

/** 1 is a detail and may be merged, softened or left out. 2 matters for playing, 3 is a moment everyone must hear. */
export type Rank = 1 | 2 | 3

/** A whole sound: what to play and how it gets along with others. */
export interface Recipe {
  /** Equal sounds have equal keys. */
  key: string
  /** Equal sounds do not start again within this many seconds. */
  gap: number
  rank: Rank
  tones: readonly Tone[]
  /** What the 1st, 2nd and 3rd equal sound add to this one when they come at the same moment. */
  more: readonly (readonly Tone[])[]
  /** Place at the start and at the end, -1 is left and 1 is right. */
  pan: readonly [number, number]
  /** Lower ranks are quieter for this long. */
  holds: number
  /** Starts only after the big moments before it are done, so the burst, the result and a new best follow each other. */
  waits: boolean
}

/** A lasting tone. */
export interface Hum {
  pitch: number
  gain: number
}

/**
 * C D E G A, the one family of pitches. No two of them are a semitone or a tritone apart, so whatever sounds together fits.
 * Step 0 is C5.
 */
const SCALE = [0, 2, 4, 7, 9]
export const note = (step: number) => 523.25 * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5]! / 12)

/** How far quick catches climb before they stay near the top. */
export const RUNGS = 7
const VOICES = ['glass', 'reed'] as const
/** The left player starts higher, on G5, and the right on C5. */
const BASES = [3, 0] as const
const SIDE_PAN = 0.75
const panOf = (side: Side) => (side === 0 ? -SIDE_PAN : SIDE_PAN)

const clamp = (value: number, low: number, high: number) => (value > low ? Math.min(value, high) : low)

const tone = (wave: Wave, from: number, length: number, gain: number, more: { to?: number; at?: number; bend?: number; attack?: number } = {}): Tone => ({
  wave,
  from,
  to: more.to ?? from,
  bend: Math.min(more.bend ?? length, length),
  at: more.at ?? 0,
  length,
  gain,
  attack: more.attack ?? 0.003,
})

/** The contact at the start of a note: a hard tip for glass, a soft wooden one for the others. */
const strike = (wave: Wave, pitch: number, gain: number, at: number) =>
  wave === 'glass' ? tone('sine', pitch * 4, 0.04, gain * 0.35, { at, attack: 0.001 }) : tone('noise', 2000, 0.03, gain * 0.7, { at, attack: 0.001 })

/** A struck note. */
const pluck = (wave: Wave, step: number, length: number, gain: number, at = 0): Tone[] => [
  tone(wave, note(step), length, gain, { at }),
  strike(wave, note(step), gain, at),
]

/** Notes one after another. */
const run = (wave: Wave, row: readonly number[], every: number, length: number, gain: number, at = 0) =>
  row.flatMap((step, i) => pluck(wave, step, length, gain, at + i * every))

/** Notes together, rolled a little like fingers on strings. */
const chord = (wave: Wave, row: readonly number[], length: number, gain: number, at = 0) =>
  row.map((step, i) => tone(wave, note(step), length, gain, { at: at + i * 0.012 }))

/** Whole numbers from 0, at least one and at most `most`. */
const steps = (count: number, most: number) => Array.from({ length: Math.round(clamp(count, 1, most)) }, (_, i) => i)

interface Shape {
  rank: Rank
  tones: Tone[]
  more?: Tone[][]
  pan?: [number, number]
  holds?: number
  gap?: number
  waits?: boolean
}

/** Notes that turn one catch into a small chord: a third, a fifth and an octave or their nearest in the scale. */
const harmony = (wave: Wave, step: number) => [2, 4, 5].map((up) => [tone(wave, note(step + up), 0.2, 0.16)])

function shapeOf(sound: Sound, rung: number): Shape {
  if (typeof sound === 'string') {
    switch (sound) {
      case 'count':
        return { rank: 2, tones: pluck('bell', 5, 0.3, 0.9) }
      case 'start':
        return { rank: 3, holds: 0.3, tones: [...pluck('bell', 10, 0.7, 0.4), ...chord('bell', [5, 8], 0.7, 0.3)] }
      case 'newBest':
        return { rank: 3, holds: 1, waits: true, tones: [...run('bell', [3, 5, 7, 8, 10], 0.09, 0.34, 0.36), ...chord('bell', [8, 10, 12], 0.8, 0.22, 0.45)] }
    }
  }
  const voice = 'side' in sound && sound.side !== null ? VOICES[sound.side] : 'bell'
  const base = 'side' in sound && sound.side !== null ? BASES[sound.side] : 3
  switch (sound.type) {
    case 'handSelected':
      return { rank: 2, holds: 0.15, tones: [tone('noise', 700, 0.12, 0.35, { to: 2400, attack: 0.05 }), ...run(voice, [base, base + 2, base + 5], 0.075, 0.38, 0.4, 0.03)] }
    case 'poseTaken':
      return { rank: 2, tones: [tone('noise', 3400, 0.035, 1.1, { attack: 0.001 }), tone('noise', 1900, 0.06, 1, { at: 0.075, attack: 0.001 }), ...chord('bell', [5, 9], 0.4, 0.22, 0.075)] }
    case 'stripFrame':
      return { rank: 2, tones: [tone('noise', 2600, 0.14, 0.5, { to: 1500, attack: 0.03 }), ...pluck('bell', 3 + clamp(sound.index, 0, 6), 0.26, 0.4, 0.12)] }
    case 'stripDone':
      return { rank: 2, holds: 0.3, tones: [tone('noise', 1400, 0.16, 0.7, { to: 3600, attack: 0.05 }), ...run('bell', [5, 7, 8], 0.07, 0.3, 0.34, 0.14), ...chord('bell', [5, 8, 10], 0.75, 0.24, 0.36)] }
    case 'eyeBlinked':
      return { rank: 1, gap: 0.12, tones: [tone('sine', note(3), 0.07, 0.22, { to: note(0), bend: 0.05 }), tone('sine', note(0), 0.08, 0.16, { at: 0.09, to: note(4), bend: 0.05 })] }
    case 'loading':
      return { rank: 1, gap: 0.9, tones: [0, 1, 2, 3, 5, 7].map((step, i) => tone('bell', note(step), 0.3, 0.12 + i * 0.035, { at: i * 0.16, attack: 0.02 })) }
    case 'sparkScored': {
      // A flick of two notes. The second one tells a goal from a catch.
      const step = base + rung
      if (sound.value === 1) return { rank: 1, tones: [...pluck(voice, step, 0.2, 0.34), tone(voice, note(step + 2), 0.24, 0.32, { at: 0.055 })], more: harmony(voice, step) }
      const row = steps(sound.value + 1, 6).map((i) => base + i)
      const big = sound.value >= 4
      return { rank: big ? 3 : 2, holds: big ? 0.35 : 0.2, tones: [...run(voice, row, 0.05, 0.24, 0.4), ...(big ? chord(voice, [base + 5, base + 7], 0.6, 0.26, row.length * 0.05) : [])] }
    }
    case 'emberCaught':
      // A drop that lands in the hand and settles on its note.
      return { rank: 1, tones: [tone(voice, note(base + rung) * 0.75, 0.24, 0.72, { to: note(base + rung), bend: 0.035 }), tone('noise', 1500, 0.03, 0.8, { attack: 0.001 })], more: harmony(voice, base + rung) }
    case 'emberGrown': {
      const step = base + clamp(sound.value, 1, 5)
      const size = clamp(sound.value, 1, 5)
      return {
        rank: size >= 4 ? 2 : 1,
        holds: size >= 4 ? 0.12 : 0,
        tones: [...pluck(voice, step, 0.22 + size * 0.05, 0.46 + size * 0.03), ...chord(voice, [2, 5, 7].slice(0, size - 2 > 0 ? size - 2 : 0).map((up) => step + up), 0.2 + size * 0.05, 0.14)],
      }
    }
    case 'emberLaunched': {
      const size = clamp(sound.value, 1, 5)
      return {
        rank: size >= 4 ? 2 : 1,
        holds: size >= 4 ? 0.15 : 0,
        tones: [tone('noise', 900, 0.2, 0.95 + size * 0.1, { to: 1800 + 500 * size, attack: 0.025 }), tone(voice, note(base), 0.3, 0.42 + size * 0.03, { to: note(base + 5), bend: 0.12 })],
      }
    }
    case 'emberDropped':
      return { rank: 1, tones: [tone(voice, note(base + 3), 0.16, 0.3), tone(voice, note(base + 1), 0.24, 0.28, { at: 0.08 })] }
    case 'emberBurned':
      return { rank: 2, holds: 0.3, tones: [tone('noise', 4200, 0.5, 0.8, { to: 900 }), ...[base + 4, base + 2, base].flatMap((step, i) => pluck(voice, step, 0.26, 0.34, i * 0.1))] }
    case 'sparkThrown': {
      const high = sound.side === 0 ? 1.5 : 1
      return {
        rank: 1,
        pan: [panOf(sound.side), -panOf(sound.side) / 2],
        tones: [tone('noise', 1100 * high, 0.24, 1.7, { to: 2600 * high, attack: 0.02 }), tone(voice, note(base + 5), 0.2, 0.42, { to: note(base + 2), bend: 0.14 })],
        more: [[tone('noise', 1700 * high, 0.2, 0.8, { to: 3400 * high, attack: 0.03 })]],
      }
    }
    case 'throwBlocked':
      return {
        rank: 1,
        tones: [tone('noise', 1100, 0.07, 2.2, { attack: 0.001 }), tone(voice, note(base + 2), 0.15, 0.85, { to: note(base), bend: 0.03 })],
        more: [[tone('noise', 800, 0.07, 1.1, { attack: 0.001 })]],
      }
    case 'emberKnocked':
      return {
        rank: 2,
        holds: 0.2,
        // The ember that jumps belongs to the rival.
        pan: [-panOf(sound.side), 0],
        tones: [tone('noise', 2600, 0.07, 1.4, { attack: 0.001 }), tone(voice, note(base), 0.34, 0.4, { at: 0.03, to: note(base + 5), bend: 0.12 }), ...pluck(voice, base + 7, 0.3, 0.26, 0.15)],
      }
    case 'crownGained':
      return { rank: 2, holds: 0.3, tones: [...run('bell', [10, 8], 0.06, 0.2, 0.42), ...chord(voice, [base + 5, base + 7, base + 9], 0.7, 0.26, 0.13)] }
    case 'crownLost':
      return { rank: 1, tones: run(voice, [base + 5, base + 2], 0.1, 0.24, 0.28) }
    case 'crownHit':
      return {
        rank: 3,
        holds: 0.4,
        // Points travel from the leader to the thrower.
        pan: [-panOf(sound.side), panOf(sound.side)],
        tones: [tone('noise', 3000, 0.07, 1.5, { attack: 0.001 }), ...run(voice, steps(sound.value + 2, 7).map((i) => base + 2 + i), 0.065, 0.3, 0.42, 0.05)],
      }
    case 'bombDropped':
      return {
        rank: 3,
        holds: 0.8,
        tones: [
          tone('bell', note(10), 0.55, 0.3, { to: note(0), bend: 0.46 }),
          tone('noise', 900, 0.3, 1.7, { at: 0.48, to: 450, attack: 0.001 }),
          tone('reed', note(0), 0.45, 0.5, { at: 0.48, to: note(-5), bend: 0.08 }),
        ],
      }
    case 'bombTicked': {
      const urgency = 1 - clamp(sound.secondsLeft, 0, 12) / 12
      const last = sound.secondsLeft <= 3
      const pitch = note(3 + Math.round(6 * urgency))
      return { rank: last ? 3 : 2, gap: 0.07, holds: 0.06, tones: [tone('bell', pitch, 0.13, 1.15 + 0.55 * urgency, { attack: 0.001 }), tone('noise', 2800, 0.02, 1.2 + 0.8 * urgency, { attack: 0.001 })] }
    }
    case 'bombShoved':
      return { rank: 1, gap: 0.15, tones: [tone('reed', note(-1), 0.2, 0.62, { to: note(-5), bend: 0.06 }), tone('noise', 700, 0.06, 0.8, { attack: 0.001 })] }
    case 'bombKnocked':
      return { rank: 2, holds: 0.2, tones: [tone('noise', 1800, 0.06, 1.2, { attack: 0.001 }), ...chord('bell', [3, 5, 8], 0.4, 0.32 + 0.04 * clamp(sound.value, 1, 5))] }
    case 'bombCrossed': {
      const top = 5 + Math.floor(sound.value / 2)
      return { rank: 2, holds: 0.15, pan: [-panOf(sound.side), panOf(sound.side)], tones: run('bell', [top, top - 2], 0.085, 0.26, 0.42) }
    }
    case 'bombBurst': {
      // The bang comes from the middle, so the pay is a run of notes that anyone can tell apart from no pay.
      const side = sound.side
      return {
        rank: 3,
        holds: 0.75,
        pan: side === null ? [0, 0] : [0, panOf(side)],
        tones: [
          tone('noise', 2600, 0.7, 2.4, { to: 420, attack: 0.001 }),
          tone('reed', note(0), 0.5, 0.7, { to: note(-5), bend: 0.1 }),
          ...(side === null ? [] : run(voice, steps(sound.value / 2, 6).map((i) => base + 2 + i), 0.07, 0.34, 0.42, 0.25)),
        ],
      }
    }
    case 'openingMoved':
      return { rank: 1, pan: [0, 0], tones: [tone('sine', note(0), 0.34, 0.2, { to: note(3), bend: 0.25, attack: 0.04 }), tone('noise', 900, 0.3, 0.4, { to: 1600, attack: 0.08 })] }
    case 'roundEnded': {
      const side = sound.side
      const tones =
        side === null
          ? [...run('bell', [3, 3], 0.24, 0.32, 0.4), ...chord('bell', [2, 5], 0.8, 0.34, 0.48)]
          : [...run(voice, [base, base + 2, base + 3], 0.13, 0.32, 0.42), ...chord(voice, [base + 5, base + 7, base + 10], 0.95, 0.28, 0.39)]
      return { rank: 3, holds: 1.3, waits: true, pan: side === null ? [0, 0] : [panOf(side) / 2, panOf(side) / 2], tones }
    }
  }
}

/** The side whose quick catches climb the scale with this sound, or null. */
export const climberOf = (sound: Sound): Side | null =>
  typeof sound === 'object' && (sound.type === 'emberCaught' || (sound.type === 'sparkScored' && sound.value === 1)) ? sound.side : null

/** The recipe of any sound. `rung` is how far a row of catches has climbed, 0 to `RUNGS`. */
export function recipeFor(given: Sound, rung = 0): Recipe {
  // An odd value must not lead to an impossible pitch.
  const sound = typeof given === 'object' && 'value' in given ? { ...given, value: clamp(given.value, 1, 12) } : given
  const shape = shapeOf(sound, rung)
  const event = typeof sound === 'string' ? null : sound
  const side = event && 'side' in event ? event.side : null
  const x = event && 'x' in event ? event.x : STAGE.middle
  const place = side === null ? clamp((x / STAGE.middle - 1) * SIDE_PAN, -SIDE_PAN, SIDE_PAN) : panOf(side)
  return {
    // The rank keeps a small sound from standing in for a big one of the same type.
    key: `${event ? event.type : sound}${side ?? ''}/${shape.rank}`,
    gap: shape.gap ?? 0.045,
    rank: shape.rank,
    tones: shape.tones,
    more: shape.more ?? [],
    pan: shape.pan ?? [place, place],
    holds: shape.holds ?? 0,
    waits: shape.waits ?? false,
  }
}

/** When a sound is over, counted from its start. */
export const lengthOf = (tones: readonly Tone[]) => Math.max(...tones.map((t) => t.at + t.length))

/** From this share of an ember's life, about its last 2 seconds, the hum becomes a warning. */
export const WARNING_FROM = 0.75

/** The hum of a held ember: a note of the scale for each value, then an alarm that switches on and off faster and faster. */
export function humFor(side: Side, ember: Ember, time: number): Hum {
  const burn = clamp(ember.burn, 0, 1)
  const step = BASES[side] - 5 + clamp(ember.value, 1, 5)
  if (burn < WARNING_FROM) return { pitch: note(step), gain: 0.05 + 0.06 * burn }
  const left = (1 - burn) / (1 - WARNING_FROM)
  const beats = left > 0.5 ? 6 : 12
  return { pitch: note(step + 5), gain: (time * beats) % 1 < 0.5 ? 0.22 : 0 }
}

/** Where a side's hum sits, and its voice. */
export const HUMS = SIDES.map((side) => ({ pan: panOf(side), wave: VOICES[side] }))
