/** Decides in the home view what a computer that is too slow gives up. A switch stands still for half a second, so a round never asks. */
import type { Method } from './messages'

/** Milliseconds per picture that are too many. High, because a busy computer slows every method and a late good outline beats a quick poor one. */
const TOO_SLOW = { gpu: 70, cpu: 90 }
/** The processor must take less than this share of the chip's time to be worth it. */
const CLEARLY = 0.75
/** A picture counts as at most this many times too many. The chip stands still for over a second when something else is prepared on it, which says nothing about the pictures. */
const STALL = 3
/** Pictures until an average can be trusted. */
const ENOUGH = 80
/** Milliseconds the chip stays after the processor was no better. */
const STAY = 600_000

export class Slowness {
  /** Closer looks are the first thing to go. */
  noCloser = false
  private average = 0
  private count = 0
  /** What the chip took when it was given up for being slow. */
  private chip = 0
  private stayUntil = 0

  /** Call when a method starts, for whatever reason. */
  start(): void {
    this.average = this.count = 0
  }

  /** Takes in one picture of the home view and returns the method to go on with. */
  judge(method: 'gpu' | 'cpu', took: number, now: number): Method {
    // Rises from 0 over about a second, so a few slow pictures change nothing
    this.average += (Math.min(took, TOO_SLOW[method] * STALL) - this.average) * 0.03
    const settled = ++this.count > ENOUGH
    if (method === 'cpu') {
      if (this.chip && settled && this.average > this.chip * CLEARLY) {
        this.chip = 0
        this.stayUntil = now + STAY
        return 'gpu'
      }
      return this.average > TOO_SLOW.cpu ? 'room' : method
    }
    this.chip = 0
    if (this.average <= TOO_SLOW.gpu) {
      if (this.noCloser && settled && this.average < TOO_SLOW.gpu / 2) {
        this.noCloser = false
        this.start()
      }
      return method
    }
    if (!this.noCloser) {
      this.noCloser = true
      this.start()
      return method
    }
    if (!settled || now < this.stayUntil) return method
    this.chip = this.average
    return 'cpu'
  }
}
