/** The second screen: the last strip and the best today, from the same parts as the strip screen. */
import type { BoardProps } from '../contracts'
import { Logo } from './logo'
import { Scores } from './scores'
import { Stage, useStageScale } from './stage'
import { StripPicture } from './strip-picture'

export function Board({ state }: BoardProps) {
  const scale = useStageScale()
  if (!state?.entries.length)
    return (
      <Stage>
        <div className="absolute top-7 left-8">
          <Logo />
        </div>
        <h1 className="absolute inset-x-0 top-80 text-center text-[32px] font-medium">{state ? 'No scores yet today' : 'Open the booth first'}</h1>
      </Stage>
    )
  return (
    <Stage>
      {state.offer && <StripPicture strip={state.offer.strip} sharp={scale} className="absolute top-7 left-28 w-63" />}
      <Scores entries={state.entries} look="large" className="top-45 left-[888px]" />
    </Stage>
  )
}
