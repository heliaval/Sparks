import { SIDES, type Side } from '../contracts'
import { createRng } from '../core/rng'
import { HUMS, lengthOf, type Hum, type Rank, type Recipe, type Tone, type Wave } from './recipes'

/** The most sounds at once. */
export const MAX_VOICES = 8
/** The most of them that may be details, so a crowd never uses up the places of what matters. */
export const DETAIL_VOICES = 5
/** How loud lower ranks stay while a more important sound holds. */
const DUCKED = 0.3
/** Nothing leaves the mixer louder than this. Full scale is 1. */
export const CEILING = 0.9
/** A sound that would have to wait longer than this for its turn is left out. */
const LONGEST_WAIT = 2.5

/**
 * The moment to give a mixer that plays right now. The speakers' thread works one buffer ahead of the clock a page reads,
 * so a sound planned for exactly now would lose its soft start and begin with a jump. 5 ms are for the work of planning it.
 */
export const soon = (context: AudioContext) => context.currentTime + context.baseLatency + 0.005

/** Overtones from the first up. */
const OVERTONES: Record<Exclude<Wave, 'sine' | 'noise'>, readonly number[]> = {
  glass: [1, 0.34, 0, 0.24, 0, 0, 0, 0.05],
  reed: [1, 0, 0.55, 0, 0.32, 0, 0.14],
  bell: [1, 0.5, 0.28, 0.12],
}

/** A sound that was started. */
export interface Voice {
  /** Adds tones to it, counted from `at`. False when it is over or was ended. */
  add(tones: readonly Tone[], at: number): boolean
}

interface Playing extends Voice {
  key: string
  rank: Rank
  from: number
  until: number
  stop(at: number): void
}

/** Plays recipes on one audio context. Times are on that context's clock. */
export interface Mixer {
  /** Plays a sound at `now`, or later when it waits. Null when it was left out. */
  play(recipe: Recipe, now: number, gain?: number): Voice | null
  /** Sets the hum of a side, or ends it. Without another call it ends by itself after a moment. */
  hum(side: Side, hum: Hum | null, now: number): void
  setMuted(muted: boolean, now: number): void
  /** Sounds playing or waiting. */
  voices(now: number): number
}

/** Straight up to 0.6, then bent so that it never passes the ceiling. Input is half the signal, since a shaper reads -1 to 1. */
function limitCurve() {
  const curve = new Float32Array(4097)
  for (let i = 0; i < curve.length; i++) {
    const signal = (i / 2048 - 1) * 2
    const size = Math.abs(signal)
    const bent = size < 0.6 ? size : 0.6 + (CEILING - 0.6) * Math.tanh((size - 0.6) / (CEILING - 0.6))
    curve[i] = Math.sign(signal) * bent
  }
  return curve
}

export function createMixer(context: BaseAudioContext, output: AudioNode = context.destination): Mixer {
  const gainNode = (value: number, to: AudioNode) => {
    const node = context.createGain()
    node.gain.value = value
    node.connect(to)
    return node
  }

  // Ranks -> master (mute) -> compressor -> level -> limiter -> speakers.
  const limiter = context.createWaveShaper()
  limiter.curve = limitCurve()
  limiter.connect(output)
  const level = gainNode(0.5, limiter)
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -14
  compressor.knee.value = 8
  compressor.ratio.value = 6
  compressor.attack.value = 0.002
  compressor.release.value = 0.12
  compressor.connect(level)
  const master = gainNode(1, compressor)
  const ranks = [1, 2, 3].map(() => gainNode(1, master))
  const duckedUntil = [0, 0, 0]

  const waves = Object.fromEntries(
    Object.entries(OVERTONES).map(([name, sizes]) => {
      const sines = new Float32Array([0, ...sizes])
      return [name, context.createPeriodicWave(new Float32Array(sines.length), sines)]
    }),
  ) as Record<keyof typeof OVERTONES, PeriodicWave>

  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const random = createRng(1)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1

  let voices: Playing[] = []
  const lastPlayed = new Map<string, number>()
  let momentUntil = 0

  const prune = (now: number) => {
    voices = voices.filter((voice) => voice.until > now)
  }

  const oscillatorOf = (wave: Exclude<Wave, 'noise'>) => {
    const oscillator = context.createOscillator()
    if (wave !== 'sine') oscillator.setPeriodicWave(waves[wave])
    return oscillator
  }

  function startTone(tone: Tone, at: number, to: AudioNode): AudioScheduledSourceNode {
    const start = at + tone.at
    const end = start + tone.length
    const envelope = gainNode(0, to)
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(tone.gain, start + Math.min(tone.attack, tone.length / 2))
    envelope.gain.exponentialRampToValueAtTime(tone.gain * 0.001, end)
    const glide = (pitch: AudioParam) => {
      pitch.setValueAtTime(tone.from, start)
      if (tone.to !== tone.from) pitch.exponentialRampToValueAtTime(tone.to, start + tone.bend)
    }
    let source: AudioScheduledSourceNode
    if (tone.wave === 'noise') {
      const player = context.createBufferSource()
      player.buffer = noise
      player.loop = true
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 1.2
      glide(filter.frequency)
      player.connect(filter)
      filter.connect(envelope)
      source = player
    } else {
      const oscillator = oscillatorOf(tone.wave)
      glide(oscillator.frequency)
      oscillator.connect(envelope)
      source = oscillator
    }
    source.start(start)
    source.stop(end)
    return source
  }

  function startVoice(recipe: Recipe, at: number, gain: number): Playing {
    const panner = context.createStereoPanner()
    panner.pan.setValueAtTime(recipe.pan[0], at)
    if (recipe.pan[1] !== recipe.pan[0]) panner.pan.linearRampToValueAtTime(recipe.pan[1], at + lengthOf(recipe.tones))
    panner.connect(ranks[recipe.rank - 1]!)
    const fader = gainNode(gain, panner)
    const sources = new Set<AudioScheduledSourceNode>()
    let ended = false
    const voice: Playing = {
      key: recipe.key,
      rank: recipe.rank,
      from: at,
      until: at,
      add(tones, from) {
        if (ended) return false
        for (const tone of tones) {
          const source = startTone(tone, from, fader)
          sources.add(source)
          source.onended = () => {
            sources.delete(source)
            if (sources.size > 0) return
            ended = true
            panner.disconnect()
          }
        }
        voice.until = Math.max(voice.until, from + lengthOf(tones))
        return true
      },
      stop(now) {
        ended = true
        fader.gain.setTargetAtTime(0, now, 0.01)
        for (const source of sources) source.stop(now + 0.07)
      },
    }
    voice.add(recipe.tones, at)
    return voice
  }

  /** Frees a place by ending the least important, oldest sound. False when all others matter more. */
  function makeRoom(rank: Rank, now: number): boolean {
    const details = voices.filter((voice) => voice.rank === 1)
    const rivals = rank === 1 && details.length >= DETAIL_VOICES ? details : voices.length >= MAX_VOICES ? voices : null
    if (!rivals) return true
    const victim = rivals.reduce((least, voice) => (voice.rank < least.rank || (voice.rank === least.rank && voice.from < least.from) ? voice : least))
    if (victim.rank > rank) return false
    victim.stop(now)
    voices = voices.filter((voice) => voice !== victim)
    return true
  }

  function duck(below: Rank, at: number, until: number) {
    for (let i = 0; i < below - 1; i++) {
      if (until <= duckedUntil[i]!) continue
      duckedUntil[i] = until
      const { gain } = ranks[i]!
      gain.cancelScheduledValues(at)
      gain.setTargetAtTime(DUCKED, at, 0.01)
      gain.setTargetAtTime(1, until, 0.08)
    }
  }

  interface HumVoice {
    oscillator: OscillatorNode
    volume: GainNode
  }
  const hums: (HumVoice | null)[] = SIDES.map(() => null)

  function startHum(side: Side): HumVoice {
    const panner = context.createStereoPanner()
    panner.pan.value = HUMS[side]!.pan
    panner.connect(ranks[0]!)
    const volume = gainNode(0, panner)
    const oscillator = oscillatorOf(HUMS[side]!.wave)
    oscillator.connect(volume)
    oscillator.onended = () => panner.disconnect()
    oscillator.start()
    return { oscillator, volume }
  }

  return {
    play(recipe, now, gain = 1) {
      const at = recipe.waits ? Math.max(now, momentUntil) : now
      if (at - now > LONGEST_WAIT || at - (lastPlayed.get(recipe.key) ?? -Infinity) < recipe.gap) return null
      prune(now)
      // One result and one new best in the queue are enough.
      if (recipe.waits && voices.some((voice) => voice.key === recipe.key)) return null
      if (!makeRoom(recipe.rank, now)) return null
      // Several important sounds at one moment share the room between them.
      const others = recipe.rank === 1 ? 0 : voices.filter((voice) => voice.rank >= recipe.rank && voice.from <= at && voice.until > at).length
      const voice = startVoice(recipe, at, gain / Math.sqrt(1 + others / 2))
      voices.push(voice)
      lastPlayed.set(recipe.key, at)
      if (recipe.holds > 0) duck(recipe.rank, at, at + recipe.holds)
      if (recipe.rank === 3) momentUntil = Math.max(momentUntil, at + recipe.holds)
      return voice
    },
    hum(side, hum, now) {
      let voice = hums[side]!
      if (!hum) {
        if (!voice) return
        voice.volume.gain.cancelScheduledValues(now)
        voice.volume.gain.setTargetAtTime(0, now, 0.02)
        voice.oscillator.stop(now + 0.2)
        hums[side] = null
        return
      }
      if (!voice) {
        voice = hums[side] = startHum(side)
        voice.oscillator.frequency.value = hum.pitch
      }
      voice.oscillator.frequency.setTargetAtTime(hum.pitch, now, 0.01)
      voice.volume.gain.cancelScheduledValues(now)
      voice.volume.gain.setTargetAtTime(hum.gain, now, 0.01)
      // A hidden or stuck page stops calling. Then the hum fades instead of going on.
      voice.volume.gain.setTargetAtTime(0, now + 0.3, 0.05)
    },
    setMuted(muted, now) {
      master.gain.cancelScheduledValues(now)
      master.gain.setTargetAtTime(muted ? 0 : 1, now, 0.01)
    },
    voices(now) {
      prune(now)
      return voices.length
    },
  }
}
