// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createCameraSource, createMouseSource, createTestSource } from '.'

const pointer = (type: string, clientX: number, clientY: number, isPrimary = true) =>
  window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY }), { isPrimary }))

test('the mouse moves the hand in stage pixels, kept inside the stage', async () => {
  const stage = document.createElement('div')
  stage.getBoundingClientRect = () => new DOMRect(100, 50, 640, 360)
  const source = createMouseSource(stage)
  const heard = vi.fn()
  const stop = source.subscribe(heard)
  expect(source.latest().status).toBe('off')
  await source.start({ players: 1 })
  expect(source.latest()).toMatchObject({ status: 'ready', present: [true, false] })
  expect(source.latest().hand).not.toBeNull()
  expect(stage.style.touchAction).toBe('none')
  pointer('pointermove', 420, 230)
  expect(source.latest().hand).toEqual({ x: 640, y: 360 })
  pointer('pointerdown', 5000, -20)
  expect(source.latest().hand).toEqual({ x: 1280, y: 0 })
  pointer('pointermove', 420, 230, false)
  expect(source.latest().hand).toEqual({ x: 1280, y: 0 })
  expect(source.latest().masks.every((mask) => mask.every((v) => v === 0))).toBe(true)
  expect(await source.learnRoom()).toBe('learned')
  const count = heard.mock.calls.length
  stop()
  source.stop()
  expect(source.latest()).toMatchObject({ status: 'off', present: [false, false], hand: null })
  pointer('pointermove', 420, 230)
  expect(source.latest().hand).toBeNull()
  expect(heard).toHaveBeenCalledTimes(count)
  expect(stage.style.touchAction).toBe('')
})
test('the test source sends what it is told and moves time on', async () => {
  const source = createTestSource()
  await source.start({ players: 2 })
  const { time } = source.latest()
  source.push({ present: [true, false] })
  source.push({})
  expect(source.latest().time - time).toBeCloseTo(2000 / 30)
  expect(source.latest().present).toEqual([true, false])
  source.learnResult = 'occupied'
  expect(await source.learnRoom()).toBe('occupied')
})
test('a browser without a camera interface says so', async () => {
  const source = createCameraSource()
  await source.start({ players: 2 })
  expect(source.latest().status).toBe('unsupported')
  expect(await source.learnRoom()).toBe('failed')
  source.stop()
  expect(source.latest().status).toBe('off')
})
