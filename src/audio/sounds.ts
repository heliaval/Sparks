import { SIDES, type Sounds } from '../contracts'
import { createCrowd } from './crowd'
import { createMixer, soon, type Mixer } from './mixer'
import { humFor, type Sound } from './recipes'

const MUTED_KEY = 'spark-catchers:muted'
/** A sound asked for while the audio is still waking up is played late by at most this many ms, otherwise never. */
const LATE = 300
/** Time between checks that the audio is alive, in ms. */
const CHECK_EVERY = 1000

/** Sound must never stop the game: whatever fails here is silence, not an error. */
function safely(action: () => void) {
  try {
    action()
  } catch {
    // The next check rebuilds the audio if it is broken.
  }
}

export function createSounds(): Sounds {
  let muted = false
  safely(() => {
    muted = localStorage.getItem(MUTED_KEY) === '1'
  })

  let live: { context: AudioContext; mixer: Mixer; crowd: ReturnType<typeof createCrowd> } | null = null
  let waiting: { sound: Sound; since: number } | null = null
  let started = false
  /** The browser let sound start once. From then on new audio may start without a click as well. */
  let allowed = false
  let playing = false
  let devicesChanged = false
  let lastTime = -1
  let still = 0
  let patience = 2

  const running = () => (live?.context.state === 'running' ? live : null)
  const wake = () => live?.context.resume().catch(() => {})

  function build() {
    void live?.context.close().catch(() => {})
    live = null
    still = 0
    devicesChanged = false
    const context = new AudioContext({ latencyHint: 'interactive' })
    const mixer = createMixer(context)
    mixer.setMuted(muted, 0)
    live = { context, mixer, crowd: createCrowd(mixer) }
    lastTime = context.currentTime
    context.onstatechange = () => {
      if (live?.context !== context || context.state !== 'running') return
      allowed = true
      if (!waiting) return
      const { sound, since } = waiting
      waiting = null
      if (performance.now() - since < LATE) play(sound)
    }
  }

  /** Finds audio that was put to sleep, closed, or whose clock stands still, and brings it back. */
  function check() {
    safely(() => {
      const time = live?.context.currentTime ?? -1
      if (running() && time !== lastTime) {
        lastTime = time
        still = 0
        patience = 2
        // A context can stay on a speaker that is gone. Move over while nothing is playing.
        if (devicesChanged && !playing && live!.mixer.voices(time) === 0) build()
        return
      }
      still++
      if (live && !running()) void wake()
      // Without a click or key the browser may refuse, and then a new context would not help. The booth's browser allows it.
      if (still < patience || (!allowed && navigator.userActivation?.hasBeenActive === false)) return
      patience = Math.min(patience * 2, 60)
      build()
    })
  }

  function play(sound: Sound) {
    safely(() => {
      if (!live || muted) return
      const ready = running()
      if (ready) ready.crowd.play(sound, soon(ready.context))
      else waiting = { sound, since: performance.now() }
    })
  }

  return {
    unlock() {
      if (typeof AudioContext === 'undefined') return
      if (!started) {
        started = true
        setInterval(check, CHECK_EVERY)
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && live && !running()) void wake()
        })
        navigator.mediaDevices?.addEventListener('devicechange', () => {
          devicesChanged = true
        })
      }
      safely(() => {
        if (!live || live.context.state === 'closed') build()
        if (!running()) void wake()
      })
    },
    play,
    update(snapshot) {
      playing = snapshot !== null && !snapshot.over
      const ready = running()
      if (!ready) return
      safely(() => {
        for (const side of SIDES) {
          const ember = playing && !muted ? snapshot!.embers[side] : null
          ready.mixer.hum(side, ember && humFor(side, ember, snapshot!.time), soon(ready.context))
        }
      })
    },
    muted: () => muted,
    setMuted(next) {
      muted = next
      waiting = null
      safely(() => live?.mixer.setMuted(muted, soon(live.context)))
      safely(() => localStorage.setItem(MUTED_KEY, muted ? '1' : '0'))
    },
  }
}
