import { useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from 'react'
import { STAGE } from '../contracts'
import { stretchOf } from '../wide'

const watchSize = (changed: () => void) => {
  addEventListener('resize', changed)
  return () => removeEventListener('resize', changed)
}

/** How much the 1280 by 720 stage grows or shrinks to fit the window. */
export const stageScale = () => Math.min(innerWidth / STAGE.width, innerHeight / STAGE.height)
export const useStageScale = () => useSyncExternalStore(watchSize, stageScale)
const useWindow = () => useSyncExternalStore(watchSize, () => `${innerWidth} ${innerHeight}`).split(' ').map(Number) as [number, number]

/**
 * The stage: as high as 16:9 allows, on the lower edge of the window, and as wide as the window up to a limit. Words and pictures are laid out in stage pixels
 * on the 1280 by 720 in its middle and scaled as one, so they stay where they are in a wider window.
 * The canvas lies behind them at its real size, so it stays sharp, and covers the whole window. Its parent is exactly the stage: the mouse is measured there.
 */
export function Stage({ canvasRef, canvasShown = false, children }: { canvasRef?: Ref<HTMLCanvasElement>; canvasShown?: boolean; children: ReactNode }) {
  const [width, height] = useWindow()
  const scale = useStageScale()
  const [middle, high] = [STAGE.width * scale, STAGE.height * scale]
  const wide = middle * stretchOf(width, height)
  return (
    <div className="relative h-svh overflow-hidden">
      <div className="absolute bottom-0" style={{ width: wide, height: high, left: (width - wide) / 2 }}>
        {canvasRef && (
          <canvas ref={canvasRef} aria-hidden="true" className={`absolute bottom-0 max-w-none ${canvasShown ? '' : 'invisible'}`} style={{ width, height, left: (wide - width) / 2 }} />
        )}
        <div className="absolute top-0 h-[720px] w-[1280px] origin-top-left" style={{ left: (wide - middle) / 2, transform: `scale(${scale})`, '--scale': scale } as CSSProperties}>
          {children}
        </div>
      </div>
    </div>
  )
}
