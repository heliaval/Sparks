/** The white tab that floats at the bottom: the one place for words, and in a round the nameplate. */
import { type ReactNode } from 'react'
import { ROUND_SECONDS } from '../contracts'
import { Logo } from './logo'

const PLACE = 'absolute bottom-8 left-1/2 flex -translate-x-1/2 items-center bg-foreground leading-none whitespace-nowrap text-ink'

/** `breathes` while it waits for somebody. It stops as soon as a hand goes up. */
export function Tab({ words, breathes = false, children }: { words: string; breathes?: boolean; children?: ReactNode }) {
  return (
    <div className={`${PLACE} h-14 min-w-95 justify-between gap-5 rounded-md pr-3 pl-5 text-[24px] font-medium ${breathes ? 'breathes' : ''}`}>
      {/* Only the words are read out, not every second beside them. */}
      <p role="status" className={children ? '' : 'pr-2'}>
        {words}
      </p>
      {children}
    </div>
  )
}

export function Count({ seconds }: { seconds: number }) {
  return (
    <span aria-hidden="true" className="w-8 text-center text-[26px] font-bold tabular-nums">
      {Math.ceil(seconds)}
    </span>
  )
}

/** Somebody with a raised hand in a ring. The ring closes with the hold: the session sets `--raise` from 0 to 1, without React. */
export function Hand() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="26" cy="26" r="23" stroke="var(--track)" />
      <circle cx="26" cy="26" r="23" stroke="var(--primary)" pathLength="100" strokeDasharray="100 100" transform="rotate(-90 26 26)" className="hold" />
      <circle cx="26" cy="20" r="4" fill="currentColor" stroke="none" />
      <path d="M16 38V32Q16 28 21 28H31Q37 28 37 22V13M22 28V39M30 28V39" />
    </svg>
  )
}

const SECONDS = Array.from({ length: ROUND_SECONDS + 1 }, (_, second) => second)

/** Logo and seconds of a round. All the seconds stand in one column that the session moves with `--left`, so a round needs no new layout. */
export function Nameplate() {
  return (
    <div className={`${PLACE} h-12 w-55 justify-between rounded-sm px-4.5`}>
      <Logo height={24} />
      <div aria-hidden="true" className="h-7 overflow-hidden text-right text-[28px] leading-7 font-bold tabular-nums">
        <div className="seconds">
          {SECONDS.map((second) => (
            <div key={second}>{second}</div>
          ))}
        </div>
      </div>
    </div>
  )
}
