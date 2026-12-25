import { useState } from 'react'

/** Seconds the letters take to leave. */
const LEAVE = 0.26

/** Letters rise from behind an edge, one after the other, and leave upward together at the end of `seconds`. The same movement as `riseText` in src/render. */
export function Rise({ text, seconds, className }: { text: string; seconds: number; className: string }) {
  // The countdown goes on while the words stand.
  const [leaveAt] = useState(seconds - LEAVE)
  return (
    <p role="status" aria-label={text} className={`rise flex justify-center ${className}`}>
      {[...text].map((letter, i) => (
        <span key={i} aria-hidden="true">
          <span style={{ animationDelay: `${i * 32}ms, ${leaveAt}s` }}>{letter}</span>
        </span>
      ))}
    </p>
  )
}
