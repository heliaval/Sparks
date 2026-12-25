/** What reading faces and its worker say to each other. */
import type { PerSide, Point } from '../contracts'
import type { FaceName } from './expression'

export type Head = Point & { r: number }

export type ToFaces = { picture: VideoFrame; /** On the stage. */ heads: PerSide<Head | null> }

export type FromFaces =
  /** The model is loaded and has run once. */
  | { type: 'ready' }
  | { type: 'faces'; faces: PerSide<FaceName | null>; took: number }
  /** It does not work, or no longer. */
  | { type: 'lost' }
