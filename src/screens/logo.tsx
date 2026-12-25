import { NAME } from '../name'
import { WORD_MARK } from '../render'

/** design/logo/pass2/final in the color of the text around it. Drawn for a height of 28, and good from 24 to 30. */
export function Logo({ height = 28 }: { height?: number }) {
  return (
    <svg role="img" aria-label={NAME} viewBox="0 0 113 28" width={Math.round((113 * height) / 28)} height={height} className="block flex-none">
      <path fill="currentColor" d={WORD_MARK} />
    </svg>
  )
}
