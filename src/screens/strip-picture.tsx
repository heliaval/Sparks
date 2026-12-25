import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { StripOffer, StripPayload } from '../contracts'
import { idle } from '../idle'
import { drawStrip } from '../render'
import { pathOf } from './code'
import { stageScale } from './stage'

/** Width of the strip on the stage. */
export const STRIP_WIDTH = 252

interface Picture {
  pixels: number
  canvas: HTMLCanvasElement
  drawn: Promise<void>
}
const pictures = new WeakMap<StripPayload, Picture>()

/** The strip as a finished canvas. The same strip in the same size is drawn once. */
function pictureOf(strip: StripPayload, width: number): Picture {
  const pixels = Math.round(width * devicePixelRatio)
  const known = pictures.get(strip)
  if (known?.pixels === pixels) return known
  const canvas = document.createElement('canvas')
  canvas.className = 'block w-full'
  const picture = { pixels, canvas, drawn: drawStrip(canvas, strip, pixels) }
  pictures.set(strip, picture)
  return picture
}

/** Draws the strip and works out its code, so that both are there in the picture in which they are first shown. */
export async function prepareStrip({ strip, url }: StripOffer): Promise<void> {
  await pictureOf(strip, STRIP_WIDTH * stageScale()).drawn
  await idle()
  if (url) pathOf(url)
}

/** The photo strip. `sharp` is how much larger than its layout it appears on the page. */
export function StripPicture({ strip, sharp = 1, className = '', style }: { strip: StripPayload; sharp?: number; className?: string; style?: CSSProperties }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { canvas, drawn } = pictureOf(strip, box.current!.clientWidth * sharp)
    drawn.catch(reportError)
    box.current!.replaceChildren(canvas)
  }, [strip, sharp])
  return <div ref={box} role="img" aria-label="Photo strip" className={className} style={style} />
}
