/** The page behind a code: the strip, and one button that keeps it. */
import { useEffect, useRef, useState } from 'react'
import type { StripPageProps } from '../contracts'
import { savePicture } from '../data'
import { createStripPicture, stripHeight } from '../render'
import { Button } from './button'
import { StripPicture } from './strip-picture'

export function StripPage({ strip }: StripPageProps) {
  // Made as the page opens: a phone only opens its share sheet right after a tap.
  const picture = useRef<Promise<File>>(null)
  useEffect(() => {
    if (!strip) return
    picture.current = createStripPicture(strip)
    picture.current.catch(() => {}) // Told when the button is pressed.
  }, [strip])
  const [failed, setFailed] = useState(false)
  if (!strip) {
    return (
      <div className="mx-auto flex h-svh max-w-[390px] flex-col justify-center p-4">
        <h1 className="text-[32px] leading-tight font-bold text-balance">This link has no photo strip</h1>
        <p className="mt-4 text-[20px]">Scan the code at the booth again.</p>
      </div>
    )
  }
  const save = async () => {
    setFailed(false)
    try {
      await savePicture(await picture.current!)
    } catch {
      setFailed(true)
    }
  }
  // As wide as in design/layout, or less, so the whole strip fits above the button.
  const ratio = 1000 / stripHeight(1000, strip.frames.length)
  return (
    <div className="mx-auto flex min-h-svh max-w-[390px] flex-col items-center justify-between gap-4 px-4 pt-6 pb-4">
      <StripPicture strip={strip} style={{ width: `min(274px, (100svh - 136px) * ${ratio})` }} />
      <div className="grid w-full gap-4">
        {failed && (
          <p role="alert" className="text-center">
            The picture could not be saved. Take a screenshot.
          </p>
        )}
        <Button className="w-full text-[20px]" onClick={save}>
          Save strip
        </Button>
      </div>
    </div>
  )
}
