import { GRID } from '../contracts'

/** The part of the camera picture that has the shape of the stage. */
export function cut(picture: VideoFrame | ImageBitmap): { left: number; top: number; width: number; height: number } {
  const [width, height] = 'displayWidth' in picture ? [picture.displayWidth, picture.displayHeight] : [picture.width, picture.height]
  const scale = Math.min(width / GRID.width, height / GRID.height)
  const [cutWidth, cutHeight] = [GRID.width * scale, GRID.height * scale]
  return { left: (width - cutWidth) / 2, top: (height - cutHeight) / 2, width: cutWidth, height: cutHeight }
}
