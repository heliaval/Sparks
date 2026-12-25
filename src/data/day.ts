/** The local date of a moment as YYYY-MM-DD. */
export function dayOf(time: number): string {
  const date = new Date(time)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/** Calls the listener within half a minute of a change of date, also after sleep or a corrected clock. Returns the function that stops it. */
export function onNewDay(listener: () => void): () => void {
  let day = dayOf(Date.now())
  const timer = setInterval(() => {
    const now = dayOf(Date.now())
    if (now === day) return
    day = now
    listener()
  }, 30_000)
  return () => clearInterval(timer)
}
