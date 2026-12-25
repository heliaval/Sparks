import { SIDES, type Leaderboard, type LeaderboardEntry, type MatchResult, type PerSide, type Side } from '../contracts'
import { dayOf } from './day'

const PREFIX = 'sparks:score:'
/** Older days are deleted. More than one is kept, so a wrong clock that is put right loses nothing. */
const DAYS_KEPT = 3

const isWhole = (value: unknown, low: number) => Number.isSafeInteger(value) && (value as number) >= low

function isEntry(value: unknown): value is LeaderboardEntry {
  const { id, number, side, score, at } = (value ?? {}) as Partial<LeaderboardEntry>
  return typeof id === 'string' && isWhole(number, 1) && (side === 0 || side === 1) && isWhole(score, 0) && Number.isFinite(at)
}

/** The entries in a stored text. Anything damaged is left out. */
function parse(text: string | null): LeaderboardEntry[] {
  try {
    const value: unknown = JSON.parse(text ?? '[]')
    return Array.isArray(value) ? value.filter(isEntry) : []
  } catch {
    return []
  }
}

/** The browser's storage, or undefined where even asking for it is refused. */
function browserStorage(): Storage | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

/**
 * Every game has its own place in the storage, named by date and game. Two windows can therefore save at the
 * same time without undoing each other. Games that could not be saved stay in memory and are tried again.
 */
export function createLeaderboard(storage: Storage | undefined = browserStorage()): Leaderboard {
  const unsaved = new Map<string, string>()
  /** The last player number given out by this window. */
  let given = { day: '', number: 0 }

  const savedKeys = (): string[] => {
    try {
      return Array.from({ length: storage?.length ?? 0 }, (_, i) => storage!.key(i) ?? '').filter((key) => key.startsWith(PREFIX))
    } catch {
      return []
    }
  }
  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null
    } catch {
      return null
    }
  }
  const write = (key: string, text: string): boolean => {
    try {
      storage?.setItem(key, text)
      return storage !== undefined
    } catch {
      return false
    }
  }

  const keyDay = (key: string) => key.slice(PREFIX.length, PREFIX.length + 10)
  const forgetDays = (kept: number) => {
    const saved = savedKeys()
    const today = dayOf(Date.now())
    const others = [...new Set(saved.map(keyDay))].filter((day) => day !== today).sort()
    const old = new Set(others.slice(0, Math.max(0, others.length - kept + 1)))
    for (const key of saved) {
      try {
        if (old.has(keyDay(key))) storage?.removeItem(key)
      } catch {
        return
      }
    }
  }

  const save = () => {
    forgetDays(DAYS_KEPT)
    for (const [key, text] of unsaved) {
      if (write(key, text)) unsaved.delete(key)
    }
    if (!unsaved.size) return
    // The storage is full or blocked. Older days make room if there are any.
    forgetDays(1)
    for (const [key, text] of unsaved) {
      if (write(key, text)) unsaved.delete(key)
    }
  }

  const entriesOf = (day: string): LeaderboardEntry[] => {
    const start = `${PREFIX}${day}:`
    const keys = new Set([...savedKeys(), ...unsaved.keys()])
    return [...keys]
      .filter((key) => key.startsWith(start))
      .flatMap((key) => parse(unsaved.get(key) ?? read(key)))
      .sort((a, b) => b.score - a.score || a.at - b.at || (a.id < b.id ? -1 : 1))
  }

  return {
    takeNumber() {
      const day = dayOf(Date.now())
      const saved = entriesOf(day).map((entry) => entry.number)
      given = { day, number: Math.max(0, given.day === day ? given.number : 0, ...saved) + 1 }
      return given.number
    },
    add(result: MatchResult) {
      const day = dayOf(result.endedAt)
      const key = `${PREFIX}${day}:${result.id}`
      const entries = SIDES.flatMap((side): LeaderboardEntry[] => {
        const number = result.numbers[side]
        return number === null ? [] : [{ id: `${result.id}-${side}`, number, side, score: result.best[side], at: result.endedAt }]
      })
      if (entries.length && !unsaved.has(key) && read(key) === null) {
        unsaved.set(key, JSON.stringify(entries))
        save()
      }
      const all = entriesOf(day)
      const place = (side: Side) => (result.numbers[side] === null ? null : 1 + all.filter((entry) => entry.score > result.best[side]).length)
      return [place(0), place(1)] satisfies PerSide<number | null>
    },
    top: (limit) => entriesOf(dayOf(Date.now())).slice(0, limit),
  }
}
