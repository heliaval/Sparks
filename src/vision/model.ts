/** The person finding model from @mediapipe/selfie_segmentation, running in a worker. */
import scriptUrl from '@mediapipe/selfie_segmentation/selfie_segmentation.js?url'
import graphUrl from '@mediapipe/selfie_segmentation/selfie_segmentation.binarypb?url'
import weightsUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_landscape.tflite?url'
import runtimeUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.js?url'
import wasmUrl from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.wasm?url'
import { openLibrary, type Files } from './library'

const MAIN = 'selfie_segmentation.js'
const FILES: Files = {
  [MAIN]: scriptUrl,
  'selfie_segmentation.binarypb': graphUrl,
  'selfie_segmentation_landscape.tflite': weightsUrl,
  'selfie_segmentation_solution_simd_wasm_bin.js': runtimeUrl,
  'selfie_segmentation_solution_simd_wasm_bin.wasm': wasmUrl,
}

interface Segmenter {
  setOptions(options: { modelSelection: 0 | 1; useCpuInference: boolean }): void
  onResults(listener: (results: { image: ImageBitmap; segmentationMask: ImageBitmap }) => void): void
  initialize(): Promise<void>
  send(input: { image: OffscreenCanvas }): Promise<void>
  close(): Promise<void>
}

export interface Model {
  /** Finds people. The alpha of the returned picture is how sure the model is. Close it after use. */
  find(picture: OffscreenCanvas): Promise<ImageBitmap>
  close(): void
}

/** Loads the model. `lost` is called when the graphics chip drops the worker's drawing context, for example after sleep. */
export async function loadModel(where: 'gpu' | 'cpu', lost: () => void): Promise<Model> {
  const { Library, locateFile } = await openLibrary<new (config: { locateFile: (name: string) => string }) => Segmenter>(FILES, MAIN, 'SelfieSegmentation', lost)
  const segmenter = new Library({ locateFile })
  segmenter.setOptions({ modelSelection: 1, useCpuInference: where === 'cpu' })
  let found: ImageBitmap | null = null
  segmenter.onResults(({ image, segmentationMask }) => {
    image.close()
    found?.close()
    found = segmentationMask
  })
  await segmenter.initialize()
  return {
    async find(picture) {
      await segmenter.send({ image: picture })
      const result = found
      found = null
      if (!result) throw new Error('The model gave no answer')
      return result
    },
    close: () => void segmenter.close(),
  }
}
