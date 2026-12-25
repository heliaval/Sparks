import { qrCode } from '../data'

interface Dots {
  size: number
  path: string
}
const known = new Map<string, Dots>()

/** A code as one path. The last few are kept: making one takes about a picture's time. */
export function pathOf(text: string): Dots {
  let dots = known.get(text)
  if (!dots) {
    const rows = qrCode(text)
    dots = { size: rows.length, path: rows.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') }
    if (known.size > 3) known.clear()
    known.set(text, dots)
  }
  return dots
}

/** A code with the four light cells around it that readers need. */
export function Code({ text, label, className }: { text: string; label: string; className: string }) {
  const { size, path } = pathOf(text)
  return (
    <svg role="img" aria-label={label} viewBox={`-4 -4 ${size + 8} ${size + 8}`} shapeRendering="crispEdges" className={`block rounded-md bg-foreground ${className}`}>
      <path d={path} fill="var(--background)" />
    </svg>
  )
}
