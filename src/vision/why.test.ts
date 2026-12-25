import { expect, test } from 'vitest'
import { describeCamera } from './why'

test('says what a camera runs at and what a page can set', () => {
  expect(describeCamera({ width: 640, height: 360, frameRate: 30, exposureMode: 'continuous', exposureTime: 312.5 }, { frameRate: { min: 0, max: 30 }, exposureMode: ['continuous', 'manual'], exposureTime: { min: 2, max: 2500 } })).toBe(
    '640 by 360 at 30 (can 0 to 30), exposureMode continuous (can continuous/manual), exposureTime 312.5 (can 2 to 2500)',
  )
})
test('a camera that says little is no problem', () => expect(describeCamera({ width: 640, height: 480, frameRate: 15 }, {})).toBe('640 by 480 at 15 (can not said)'))
