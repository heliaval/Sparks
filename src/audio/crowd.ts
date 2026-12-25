import type { Side } from '../contracts'
import type { Mixer, Voice } from './mixer'
import { climberOf, recipeFor, RUNGS, type Recipe, type Sound } from './recipes'

/*
 * Many sparks at once should sound like one lively thing, not like a pile. Details (rank 1) pass through here:
 * - equal ones at the same moment become one richer sound,
 * - the others are strummed: each start keeps a small distance from the one before,
 * - the more there are, the larger the distances and the softer and shorter each one,
 * - quick catches climb the scale and come back down in a pause.
 * What matters (ranks 2 and 3) goes straight to the mixer, which lowers the details under it.
 */

/** How fast the crowd is forgotten, in seconds. */
const MEMORY = 0.5
/** This many recent details count as a full crowd: about 60 a second. */
const FULL = 30
/** A detail may start at most this much late. Then it joins another or is left out. */
const LATEST = 0.05
/** For this long an equal sound can still join one that has started. */
const JOINS = 0.12
/** Pause after which a row of catches starts to come down, and the time for each rung down. */
const PAUSE = 0.7
const RUNG_DOWN = 0.2

/** Start distances for a crowd from 0 (nobody) to 1 (full): between any two details, and between equal ones. */
const distance = (crowd: number) => 0.018 + 0.052 * crowd
const equalDistance = (crowd: number) => 0.045 + 0.13 * crowd
const softness = (recent: number) => Math.max(0.6, 1 / Math.sqrt(1 + recent / 12))
const shortness = (crowd: number) => 1 - 0.3 * crowd

/** Climbs with quick catches. At the top it moves among the highest notes instead of repeating one. */
function createLadder() {
  let count = 0
  let last = -Infinity
  return {
    /** Tells it about a catch. `sounded` is false when the catch joined an earlier one. */
    step(now: number, sounded: boolean) {
      const pause = now - last
      last = now
      if (pause > PAUSE) count = Math.max(0, Math.min(count, RUNGS) - Math.ceil((pause - PAUSE) / RUNG_DOWN))
      else if (sounded) count++
      if (count <= RUNGS) return count
      return RUNGS - [1, 2, 3, 2, 1, 0][(count - RUNGS - 1) % 6]!
    },
  }
}

export type Outcome = 'played' | 'joined' | 'left out'

/** Decides how each sound is played, given all the others. Times are on the mixer's clock. */
export function createCrowd(mixer: Mixer) {
  const ladders: Record<Side, ReturnType<typeof createLadder>> = [createLadder(), createLadder()]
  const newest = new Map<string, { at: number; voice: Voice; recipe: Recipe; joined: number }>()
  let recent = 0
  let counted = 0
  let free = 0

  return {
    play(sound: Sound, now: number): Outcome {
      const first = recipeFor(sound)
      if (first.rank > 1) return mixer.play(first, now) ? 'played' : 'left out'

      recent = recent * Math.exp(-Math.max(0, now - counted) / MEMORY) + 1
      counted = now
      const crowd = Math.min(1, recent / FULL)
      const at = Math.max(now, free)
      const equal = newest.get(first.key)
      const climber = climberOf(sound)

      if ((equal && at - equal.at < Math.max(first.gap, equalDistance(crowd))) || at - now > LATEST) {
        if (climber !== null) ladders[climber].step(now, false)
        // A lasting crowd is dense enough without chords.
        const extra = equal && equal.joined < (crowd < 1 ? 3 : 1) && now - equal.at < JOINS && equal.recipe.more[equal.joined]
        if (!extra || !equal.voice.add(extra, Math.max(now, equal.at + 0.018 * (equal.joined + 1)))) return 'left out'
        equal.joined++
        return 'joined'
      }

      const full = climber === null ? first : recipeFor(sound, ladders[climber].step(now, true))
      const short = shortness(crowd)
      const recipe = { ...full, tones: full.tones.map((tone) => ({ ...tone, length: tone.length * short, bend: Math.min(tone.bend, tone.length * short) })) }
      const voice = mixer.play(recipe, at, softness(recent))
      if (!voice) return 'left out'
      newest.set(recipe.key, { at, voice, recipe, joined: 0 })
      free = at + distance(crowd)
      return 'played'
    },
  }
}
