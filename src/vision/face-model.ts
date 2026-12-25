/** The model from @mediapipe/face_mesh that finds points on faces, running in a worker. */
import scriptUrl from '@mediapipe/face_mesh/face_mesh.js?url'
import graphUrl from '@mediapipe/face_mesh/face_mesh.binarypb?url'
import weightsUrl from '@mediapipe/face_mesh/face_mesh_solution_packed_assets.data?url'
import weightsScriptUrl from '@mediapipe/face_mesh/face_mesh_solution_packed_assets_loader.js?url'
import runtimeUrl from '@mediapipe/face_mesh/face_mesh_solution_simd_wasm_bin.js?url'
import wasmUrl from '@mediapipe/face_mesh/face_mesh_solution_simd_wasm_bin.wasm?url'
import type { Spot } from './expression'
import { openLibrary, type Files } from './library'

const MAIN = 'face_mesh.js'
const FILES: Files = {
  [MAIN]: scriptUrl,
  'face_mesh.binarypb': graphUrl,
  'face_mesh_solution_packed_assets.data': weightsUrl,
  'face_mesh_solution_packed_assets_loader.js': weightsScriptUrl,
  'face_mesh_solution_simd_wasm_bin.js': runtimeUrl,
  'face_mesh_solution_simd_wasm_bin.wasm': wasmUrl,
}

interface FaceMesh {
  setOptions(options: { maxNumFaces: number; refineLandmarks: boolean; minDetectionConfidence: number; minTrackingConfidence: number }): void
  onResults(listener: (results: { image: ImageBitmap; multiFaceLandmarks?: Spot[][] }) => void): void
  initialize(): Promise<void>
  send(input: { image: OffscreenCanvas }): Promise<void>
}

export interface FaceModel {
  /** The points of up to two faces, in shares of the picture's width and height. */
  find(picture: OffscreenCanvas): Promise<Spot[][]>
}

export async function loadFaceModel(lost: () => void): Promise<FaceModel> {
  const { Library, locateFile } = await openLibrary<new (config: { locateFile: (name: string) => string }) => FaceMesh>(FILES, MAIN, 'FaceMesh', lost)
  const mesh = new Library({ locateFile })
  // The finer points are what tells an open eye from a closed one
  mesh.setOptions({ maxNumFaces: 2, refineLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 })
  let found: Spot[][] = []
  mesh.onResults(({ image, multiFaceLandmarks }) => {
    image.close()
    // Now and then it reports a face without a single point
    found = (multiFaceLandmarks ?? []).filter((points) => points.length > 0)
  })
  await mesh.initialize()
  return {
    async find(picture) {
      found = []
      await mesh.send({ image: picture })
      return found
    },
  }
}
