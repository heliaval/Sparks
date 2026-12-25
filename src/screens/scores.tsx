import { SIDES, type LeaderboardEntry, type MatchResult, type Side } from '../contracts'

/** The two sizes of design/layout: the best three on Home, and the list beside the strip. */
const LOOKS = {
  corner: { list: 'min-w-42 text-[20px]', row: 'mt-2.5', apart: 'mt-2.5' },
  large: { list: 'min-w-68 text-[28px]', row: 'mt-6', apart: 'mt-13' },
}

interface Row {
  id: string
  number: number
  score: number
  /** The side of somebody who just played. */
  own: Side | null
  apart?: boolean
}

/** Best scores of today. With `result`, those who just played read "You", and whoever is not among the best follows after a gap. */
export function Scores({ entries, result, look, className }: { entries: readonly LeaderboardEntry[]; result?: MatchResult; look: keyof typeof LOOKS; className: string }) {
  if (!entries.length) return null
  const idOf = (side: Side) => `${result?.id}-${side}`
  const rows: Row[] = entries.map(({ id, number, score }) => ({ id, number, score, own: SIDES.find((side) => id === idOf(side)) ?? null }))
  const others = SIDES.flatMap((side): Row[] => {
    const number = result?.numbers[side]
    return number == null || rows.some(({ own }) => own === side) ? [] : [{ id: idOf(side), number, score: result!.best[side], own: side }]
  }).sort((a, b) => b.score - a.score)
  if (others[0]) others[0].apart = true
  const { list, row, apart: gap } = LOOKS[look]
  return (
    <ol aria-label="Best scores today" className={`absolute leading-none font-medium whitespace-nowrap ${list} ${className}`}>
      {[...rows, ...others].map(({ id, number, score, own, apart }, i) => {
        const color = own === 1 ? 'text-rival' : own === 0 || (look === 'corner' && i === 0) ? 'text-foreground' : 'text-muted-foreground'
        return (
          <li key={id} className={`flex justify-between gap-6 ${color} ${i === 0 ? '' : apart ? gap : row}`}>
            <span>{own === null ? `Player #${number}` : 'You'}</span>
            <span className="font-bold tabular-nums">{score}</span>
          </li>
        )
      })}
    </ol>
  )
}
