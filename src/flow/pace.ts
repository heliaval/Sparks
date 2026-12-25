/**
 * Decides how much a slower computer has to save, from the time between pictures alone.
 * It only offers the level. The drawing and the camera part each read it and save their share.
 *
 *   const pace = createPace()
 *   const level = pace.frame(seconds, betweenRounds)         // once for each picture, with its real length
 *   if (saves(level, 'smallerCanvas')) ...
 *
 * Give it the pictures of the running game, not those of the start, when the camera model holds everything up.
 * The rules and the clock never read it.
 *
 * It remembers how many pictures came late at each level. So it learns when saving does not help, as with pictures dropped
 * by something else, and gives back what brought nothing. If pictures are late at every level alike, that is taken as the
 * pace of the screen.
 */

/** What is given up, in this order. Each level adds one. */
export const SAVINGS = [
  /** The canvas is drawn smaller, but never under 1280 wide. */
  'smallerCanvas',
  /** People who are not playing are looked at less often. */
  'slowerBackground',
  /** Confetti and other extras are left out. */
  'fewerEffects',
  /** The camera model runs less often, but never under 15 times a second. */
  'slowerCamera',
] as const

/** How many of the savings are on: 0 is everything at its best, 4 is all of them. */
export type PaceLevel = 0 | 1 | 2 | 3 | 4
const LAST = SAVINGS.length

export const saves = (level: PaceLevel, saving: (typeof SAVINGS)[number]): boolean => SAVINGS.indexOf(saving) < level

/** Seconds of pictures that are judged together. */
export const WINDOW = 2
/** Length of a picture when all is well. Faster screens are never slower than this. */
const SMOOTH = 1 / 60
/** A picture this many times longer than the screen's own is late. Screens with 50 pictures a second are still in time. */
const LATE = 1.5
/** The most one picture can count as lost, so a single hiccup never costs a level. */
const WORST = 0.05
/** A longer picture is a pause, such as a hidden tab, and says nothing about the computer. */
const PAUSE = 0.5
/** Share of a window that is lost when it counts as bad. */
const TOO_MUCH = 0.1
/** Bad windows in a row that give up a level. Each further one gives up another. It takes more where trouble passes by itself. */
const BAD = 2
/** The most that number grows to. */
const MOST_BAD = 5
/** Seconds until a level that came back has proven itself. Trouble before that means it was given up for good reason. */
const PROMPT = 4
/** Saving helps when it leaves at most this part of the loss. */
const HELPS = 0.7
/** Windows a level is watched before it is compared with a better one. */
const WATCHED = 2
/** Windows the average loss of a level looks back on: ten minutes. */
const MEMORY = 300
/** Seconds before one level is tried again that was given up for good reason. */
export const PATIENCE = 30
/** The longest that wait gets. It doubles each time the level had to go again at once. */
export const MOST_PATIENCE = 600
/** Pictures in the longest window. Faster screens are judged by their first ones. */
const ROOM = 1024

export interface Pace {
  /**
   * Takes the seconds since the last picture and returns the level from now on. Savings start at any time, but they are only
   * given back while `free` is true: pass false during a round, since a change can cost a picture.
   */
  frame(seconds: number, free?: boolean): PaceLevel
}

export function createPace(): Pace {
  let level = 0
  /** Length of a picture on this screen. */
  let beat = SMOOTH
  const lengths = new Float64Array(ROOM)
  let count = 0
  let length = 0
  let lost = 0
  /** Average share lost at each level, 0 where nothing is known yet, and the windows it comes from. */
  const loss = new Float64Array(LAST + 1)
  const windows = new Float64Array(LAST + 1)
  /** Bad windows in a row. */
  let bad = 0
  let needed = BAD
  /** Something was given up since they began. */
  let saved = false
  /** Seconds at this level. */
  let since = 0
  /** The level that came back last has not proven itself yet. */
  let onTrial = false
  let proven = false
  let patience = PATIENCE

  function go(to: number) {
    onTrial = to < level
    proven = false
    since = 0
    level = to
  }

  /** Trouble passed by itself. A level that came back in the middle of it was blamed for nothing, so the wait starts over too. */
  function tolerate(windows: number) {
    if (needed === MOST_BAD) return
    needed = Math.min(windows, MOST_BAD)
    patience = PATIENCE
  }

  /** Everything learned was measured against another pace. */
  function learn(pace: number) {
    beat = pace
    loss.fill(0)
    windows.fill(0)
    bad = 0
    patience = PATIENCE
  }

  /** Whether saving more has left clearly less loss, or was never tried. */
  function moreHelps(): boolean {
    for (let l = level + 1; l <= LAST; l++) if (loss[l]! <= HELPS * loss[level]!) return true
    return false
  }

  function judge(free: boolean) {
    const share = lost / length
    windows[level]!++
    loss[level]! += (share - loss[level]!) / Math.min(windows[level]!, MEMORY)
    since += length
    if (share >= TOO_MUCH) bad++
    else {
      // It went away without any saving, so the next one as long as this is left alone.
      if (!saved && bad >= needed) tolerate(bad + 1)
      bad = 0
      saved = false
    }

    // Half of the pictures were at least this short.
    const typical = lengths.subarray(0, count).sort()[count >> 1]!
    if (beat > SMOOTH && typical * LATE < beat) return learn(SMOOTH)

    if (onTrial && bad === 0 && since > PROMPT) {
      onTrial = false
      proven = true
      patience = PATIENCE
    }
    // Trouble again at a level that was fine in between: it comes and goes, and may do so once more.
    if (bad >= needed && proven) {
      proven = false
      tolerate(needed + 1)
    }
    if (bad >= needed && moreHelps()) {
      if (onTrial) patience = Math.min(patience * 2, MOST_PATIENCE)
      go(level + 1)
      bad = needed - 1
      saved = true
      return
    }
    if (level === LAST && windows[LAST]! >= WATCHED && typical > LATE * beat && loss[LAST]! > HELPS * loss[0]!) learn(typical)
    if (!free || level === 0) return
    if (windows[level]! >= WATCHED && !moreHelps())
      for (let l = 0; l < level; l++) if (HELPS * loss[l]! <= loss[level]!) return go(l)
    if (since >= patience) go(level - 1)
  }

  return {
    frame(seconds, free = true) {
      if (seconds > PAUSE) count = length = lost = 0
      else if (seconds > 0) {
        if (count < ROOM) lengths[count++] = seconds
        length += seconds
        if (seconds > LATE * beat) lost += Math.min(seconds - beat, WORST)
        if (length >= WINDOW) {
          judge(free)
          count = length = lost = 0
        }
      }
      return level as PaceLevel
    },
  }
}
