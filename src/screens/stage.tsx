import { useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from 'react'
import { STAGE } from '../contracts'

const watchSize = (changed: () => void) => {
  addEventListener('resize', changed)
  return () => removeEventListener('resize', changed)
}

/** How much the 1280 by 720 stage grows or shrinks to fit the window. */
export const stageScale = () => Math.min(innerWidth / STAGE.width, innerHeight / STAGE.height)
export const useStageScale = () => useSyncExternalStore(watchSize, stageScale)
const useWindow = () => useSyncExternalStore(watchSize, () => `${innerWidth} ${innerHeight}`).split(' ').map(Number) as [number, number]

/**
 * The largest 16:9 area of the window, on its lower edge, where people stand. Everything inside is laid out in stage pixels and scaled as one.
 * The canvas lies behind it at its real size, so it stays sharp, and covers the whole window. Its parent is exactly the stage: the mouse is measured there.
 */
export function Stage({ canvasRef, canvasShown = false, children }: { canvasRef?: Ref<HTMLCanvasElement>; canvasShown?: boolean; children: ReactNode }) {
  const [width, height] = useWindow()
  const scale = useStageScale()
  const [wide, high] = [STAGE.width * scale, STAGE.height * scale]
  return (
    <div className="relative h-svh overflow-hidden">
      <div className="absolute bottom-0" style={{ width: wide, height: high, left: (width - wide) / 2 }}>
        {canvasRef && (
          <canvas ref={canvasRef} aria-hidden="true" className={`absolute bottom-0 max-w-none ${canvasShown ? '' : 'invisible'}`} style={{ width, height, left: (wide - width) / 2 }} />
        )}
        <div className="absolute top-0 left-0 h-[720px] w-[1280px] origin-top-left" style={{ transform: `scale(${scale})`, '--scale': scale } as CSSProperties}>
          {children}
        </div>
      </div>
    </div>
  )
}
