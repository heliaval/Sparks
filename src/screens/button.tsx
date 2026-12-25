import type { ComponentProps } from 'react'

/** Only for the phone and for the mouse game. Whoever plays with the body never sees one. */
export function Button({ className = '', ...rest }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`grid h-14 cursor-pointer place-items-center rounded-md bg-foreground leading-none font-bold whitespace-nowrap text-ink transition duration-150 hover:bg-track active:scale-[0.98] ${className}`}
      {...rest}
    />
  )
}
