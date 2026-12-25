import faces from '@mediapipe/face_mesh/face_mesh_solution_simd_wasm_bin.js?raw'
import people from '@mediapipe/selfie_segmentation/selfie_segmentation_solution_simd_wasm_bin.js?raw'
import { expect, test } from 'vitest'
import { LEAK } from './library'

test('the installed libraries still have the growing list that library.ts repairs', () => {
  for (const library of [people, faces]) expect(library.split(LEAK)).toHaveLength(2)
})
