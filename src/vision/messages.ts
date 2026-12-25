/** What the camera source and its worker say to each other. */
import type { LearnResult, Mask, PerSide, RoomStatus, Side } from '../contracts'
import type { Spotted } from './people'

/** How people are found: the model on the graphics chip, the model on the processor, or by comparing with the empty room. */
export type Method = 'gpu' | 'cpu' | 'room'

/** Whom to look for: a single player, two players, or everyone in view. */
export type Mode = 1 | 2 | 'all'

export type ToWorker =
  /**
   * One camera picture. `masks` and `people` are used buffers to fill again. `fresh` is true for the first picture after the camera opened.
   * `seat` is the side of the only player before that, so they get it back wherever they stand.
   * `stood` is where on the stage each player of the home view was, so others in view do not get their side.
   */
  | { type: 'picture'; picture: VideoFrame | ImageBitmap; time: number; players: Mode; fresh: boolean; seat: Side | null; stood: PerSide<number | null>; masks: PerSide<Mask>; people: Float32Array }
  /** In the home view: takes the sides back from everybody. */
  | { type: 'free' }
  /** From now on say after every picture of the home view what is seen of each person. */
  | { type: 'why' }
  /** Learn the empty room from the next pictures. */
  | { type: 'learn' }

export type FromWorker =
  /** Answer to every picture. `usable` says whether anything can find people: yes, not yet, or no. */
  | {
      type: 'result'
      time: number
      masks: PerSide<Mask>
      /** Everyone shown, as `packPeople` writes them. */
      people: Float32Array
      /** Where the heads are in the camera picture itself, for reading faces. */
      heads: Spotted[]
      present: PerSide<boolean>
      usable: 'yes' | 'loading' | 'no'
      room: RoomStatus
      method: Method
      /** Milliseconds this picture took. */
      took: number
    }
  /** One line for each person, or none outside the home view. */
  | { type: 'why'; lines: string[] | null }
  | { type: 'learned'; result: LearnResult }
