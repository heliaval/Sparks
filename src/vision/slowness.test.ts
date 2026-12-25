import { expect, test } from 'vitest'
import { Slowness } from './slowness'

/** Shows `count` pictures and returns the first change it asks for, with the number of pictures until then. */
function run(slow: Slowness, method: 'gpu' | 'cpu', took: number, count: number, from = 0): [string, number] | null {
  for (let k = 0; k < count; k++) {
    const next = slow.judge(method, took, from + k * took)
    if (next !== method) return [next, k]
  }
  return null
}

test('a fast chip is never given up and keeps the closer looks', () => {
  const slow = new Slowness()
  expect(run(slow, 'gpu', 40, 2000)).toBeNull()
  expect(slow.noCloser).toBe(false)
})
test('one very slow picture changes nothing', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 40, 200)
  expect(slow.judge('gpu', 900, 8000)).toBe('gpu')
  expect(slow.noCloser).toBe(false)
})
test('standing still a few times while the faces are prepared changes nothing, also on a busy computer', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 40, 200)
  // As measured on the booth laptop with other programs running
  for (const took of [1359, 512, 1560, 348]) {
    slow.judge('gpu', took, 0)
    run(slow, 'gpu', 40, 12)
  }
  expect(slow.noCloser).toBe(false)
})
test('over the limit the closer looks go first, and that can be enough', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 90, 60)
  expect(slow.noCloser).toBe(true)
  expect(run(slow, 'gpu', 55, 2000)).toBeNull()
  expect(slow.noCloser).toBe(true)
})
test('the closer looks return once the computer is clearly faster again', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 90, 60)
  run(slow, 'gpu', 25, 400)
  expect(slow.noCloser).toBe(false)
})
test('a chip that stays too slow without closer looks is given up', () => {
  const slow = new Slowness()
  expect(run(slow, 'gpu', 300, 400)?.[0]).toBe('cpu')
})
test('a processor that is not clearly faster gives way to the chip, which then stays', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 84, 400)
  slow.start()
  expect(run(slow, 'cpu', 80, 200, 40_000)?.[0]).toBe('gpu')
  slow.start()
  expect(run(slow, 'gpu', 84, 600, 60_000)).toBeNull()
})
test('a processor that is clearly faster stays', () => {
  const slow = new Slowness()
  run(slow, 'gpu', 300, 400)
  slow.start()
  expect(run(slow, 'cpu', 70, 2000)).toBeNull()
})
test('a processor that is far too slow leaves only the comparison with the room', () => {
  const slow = new Slowness()
  expect(run(slow, 'cpu', 200, 200)?.[0]).toBe('room')
})
