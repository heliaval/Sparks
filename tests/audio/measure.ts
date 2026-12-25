/** Runs in the page: renders sounds without speakers and measures them. */
import type { Scene } from '../../src/audio/scenes'

export const RATE = 48000

/** What is measured: any engine that plays events at a time. */
export interface Engine {
  play(sound: Scene['events'][number]['sound'], now: number): unknown
  update?(embers: ReturnType<Scene['embers']>, time: number, now: number): void
  voices(now: number): number
}
export type MakeEngine = (context: BaseAudioContext) => Engine

export interface Render {
  channels: Float32Array[]
  /** The same above 300 Hz, and only below 200 Hz. */
  high: Float32Array[]
  low: Float32Array[]
  mostVoices: number
  /** Voices playing at a moment, on average. */
  overlap: number
  outcomes: Record<string, number>
}

async function filtered(buffer: AudioBuffer, type: BiquadFilterType, frequency: number) {
  const context = new OfflineAudioContext(2, buffer.length, RATE)
  const source = context.createBufferSource()
  source.buffer = buffer
  let end: AudioNode = source
  for (let i = 0; i < 2; i++) {
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    // Flat up to the corner, so nothing is counted twice.
    filter.Q.value = i === 0 ? -5.3 : 2.3
    end = end.connect(filter)
  }
  end.connect(context.destination)
  source.start()
  const result = await context.startRendering()
  return [result.getChannelData(0), result.getChannelData(1)]
}

/** Plays a scene picture by picture, as the game does: the clock stops, sounds are asked for, the clock goes on. */
export async function render(make: MakeEngine, scene: Scene, tail = 2): Promise<Render> {
  const context = new OfflineAudioContext(2, Math.ceil((scene.seconds + tail) * RATE), RATE)
  const engine = make(context)
  const outcomes: Record<string, number> = {}
  let mostVoices = 0
  let sum = 0
  let next = 0
  const frames = Math.floor(scene.seconds * 60)
  const step = (frame: number) => {
    const now = context.currentTime
    while (next < scene.events.length && scene.events[next]!.at <= frame / 60 + 1e-6) {
      const outcome = String(engine.play(scene.events[next++]!.sound, now))
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1
    }
    engine.update?.(scene.embers(frame / 60), frame / 60, now)
    const voices = engine.voices(now)
    mostVoices = Math.max(mostVoices, voices)
    sum += voices
  }
  step(0)
  for (let frame = 1; frame <= frames; frame++) {
    void context.suspend(frame / 60).then(() => {
      step(frame)
      return context.resume()
    })
  }
  const buffer = await context.startRendering()
  return {
    channels: [buffer.getChannelData(0), buffer.getChannelData(1)],
    high: await filtered(buffer, 'highpass', 300),
    low: await filtered(buffer, 'lowpass', 200),
    mostVoices,
    overlap: sum / (frames + 1),
    outcomes,
  }
}

export const db = (power: number) => 10 * Math.log10(power + 1e-12)

/** Mean power between two moments, both sides together. */
export function power(channels: readonly Float32Array[], from = 0, to = Infinity) {
  const start = Math.round(from * RATE)
  const end = Math.min(channels[0]!.length, Math.round(to * RATE))
  let sum = 0
  for (const channel of channels) for (let i = start; i < end; i++) sum += channel[i]! ** 2
  return sum / channels.length / (end - start)
}

/** Loudest 50 ms in dB below full scale. */
export function loudest(channels: readonly Float32Array[], from = 0, to = channels[0]!.length / RATE) {
  let most = 0
  for (let at = from; at + 0.05 <= to; at += 0.01) most = Math.max(most, power(channels, at, at + 0.05))
  return db(most)
}

export function numbers(result: Render, seconds: number) {
  let peak = 0
  let bent = 0
  let broken = 0
  let count = 0
  let last = 0
  for (const channel of result.channels) {
    for (let i = 0; i < channel.length; i++) {
      const size = Math.abs(channel[i]!)
      if (!Number.isFinite(size)) broken++
      if (size > peak) peak = size
      if (size > 0.6) bent++
      if (size > 0.001) last = Math.max(last, i)
      if (size > 0) count++
    }
  }
  return {
    peak,
    /** Share of the signal in the bent part of the limiter, in percent: audible as roughness. */
    bent: (100 * bent) / Math.max(1, count),
    broken,
    /** Average and loudest 50 ms above 300 Hz. */
    average: db(power(result.high, 0, seconds)),
    loudest: loudest(result.high),
    /** Share of all energy below 200 Hz, in percent. */
    low: (100 * power(result.low)) / Math.max(1e-12, power(result.channels)),
    overlap: result.overlap,
    mostVoices: result.mostVoices,
    /** Seconds until it stays below -60 dB. */
    ends: last / RATE,
    ...result.outcomes,
  }
}
