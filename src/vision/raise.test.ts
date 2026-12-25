import { describe, expect, test } from 'vitest'
import { Raise, share, type Posture } from './raise'

/** A head of radius 50 at 640, 200, so its top is at 150. */
const R = 50
interface Pose {
  left?: [number, number] | null
  right?: [number, number] | null
  /** How far the whole person has moved to the side. */
  moved?: number
  clear?: boolean
  cut?: boolean
}
const posture = ({ left = null, right = null, moved = 0, clear = true, cut = false }: Pose): Posture => ({
  head: { x: 640 + moved, y: 200, r: R },
  hands: [left && { x: left[0] + moved, y: left[1], cut }, right && { x: right[0] + moved, y: right[1], cut }],
  clear,
})
const UP: Pose = { left: [540, 60], right: [740, 60] }
const ONE: Pose = { right: [740, 50] }
const DOWN: Pose = {}

function person(fps = 30) {
  const raise = new Raise()
  let time = 0
  const run = (seconds: number, pose: Pose | ((t: number) => Pose)) => {
    let most = 0
    for (let k = Math.round(seconds * fps); k > 0; k--) {
      time += 1 / fps
      most = Math.max(most, raise.update(posture(typeof pose === 'function' ? pose(time) : pose), 1 / fps))
    }
    return { now: raise.value, most }
  }
  return { raise, run }
}
/** Seconds until the gesture is complete, or null within 5 seconds. */
function timeToFill(pose: Pose, fps = 30) {
  const { run } = person(fps)
  for (let k = 1; k <= 5 * fps; k++) if (run(1 / fps, pose).now >= 1) return k / fps
  return null
}

describe('fills', () => {
  test.each([30, 15])('both hands in 0.6 s and one hand in 1.2 s, at %i pictures a second', (fps) => {
    expect(Math.abs(timeToFill(UP, fps)! - 0.6)).toBeLessThanOrEqual(1.01 / fps)
    expect(Math.abs(timeToFill(ONE, fps)! - 1.2)).toBeLessThanOrEqual(1.01 / fps)
  })
  test('hands that leave the picture at the top count as above the head', () => {
    expect(timeToFill({ left: [540, 160], right: [740, 160], cut: true })).toBeCloseTo(0.6, 1)
  })
  test('the way up costs nothing, however fast', () => {
    for (const speed of [600, 1500]) {
      const { run } = person()
      const hand = (t: number) => Math.max(60, 400 - t * speed)
      expect(run(340 / speed + 0.65, (t) => ({ left: [540, hand(t)], right: [740, hand(t)] })).now).toBe(1)
    }
  })
  test('a hand that seems to jump aside in single pictures is not waving', () => {
    const { run } = person()
    let picture = 0
    // It arrives from further out, and the middle of the hand is found 20 pixels off now and then, as with a drawn person in the whole game
    const place = () => [757, 750][picture] ?? (picture % 5 === 4 ? 720 : 740)
    expect(run(1.35, () => ({ right: [[place(), picture++][0]!, 50] })).most).toBe(1)
  })
  test('a hood that makes the head look larger does not raise the bar', () => {
    const raise = new Raise()
    let most = 0
    for (let k = 0; k < 45; k++) most = Math.max(most, raise.update({ ...posture({ right: [740, 96] }), head: { x: 640, y: 200, r: 70 }, unit: 50 }, 1 / 30))
    expect(most).toBe(1)
  })
  test('says which way it is filling', () => {
    const { raise, run } = person()
    expect(raise.by).toBeNull()
    run(0.2, ONE)
    expect(raise.by).toBe('one')
    run(0.2, UP)
    expect(raise.by).toBe('both')
    run(2, DOWN)
    expect(raise.by).toBeNull()
  })
  test('going from one hand to both keeps what was filled', () => {
    const { run } = person()
    run(0.6, ONE)
    expect(run(0.35, UP).now).toBe(1)
  })
})

describe('drains', () => {
  test('one bad picture costs little', () => {
    const { run } = person()
    const before = run(0.4, UP).now
    const after = run(1 / 30, DOWN).now
    expect(before - after).toBeGreaterThan(0)
    expect(before - after).toBeLessThan(0.1)
    expect(run(0.3, UP).now).toBe(1)
  })
  test('a hand that is lost in single pictures, as beside somebody further back, still fills it', () => {
    const { run } = person()
    let picture = 0
    // Every sixth picture without the hand
    expect(run(1.8, () => (++picture % 6 ? ONE : DOWN)).most).toBe(1)
    // The other arm hangs, away from the body
    const other = person()
    expect(other.run(1.8, () => ({ right: [760, 420], left: ++picture % 6 ? [540, 50] : null })).most).toBe(1)
  })
  test('a hand that is seen but lower costs the same as before', () => {
    const { run } = person()
    const before = run(0.6, ONE).now
    expect(before - run(1 / 30, { right: [740, 190] }).now).toBeCloseTo(1 / 30 / 0.5)
  })
  test('is empty half a second after the hands come down', () => {
    const { run } = person()
    run(0.5, UP)
    expect(run(0.5, DOWN).now).toBe(0)
  })
  test('hands found in only every second picture do not fill it', () => {
    const { run } = person()
    let picture = 0
    expect(run(5, () => (picture++ % 2 ? DOWN : UP)).most).toBeLessThan(0.3)
  })
})

describe('does not fire', () => {
  const never = (pose: Pose | ((t: number) => Pose), seconds = 6) => expect(person().run(seconds, pose).most).toBeLessThan(0.75)
  const swing = (t: number, speed: number, reach: number) => Math.sin(t * speed * 2 * Math.PI) * reach
  test('waving one hand above the head, slow or fast', () => {
    for (const speed of [0.7, 1, 1.5, 2, 3]) never((t) => ({ right: [740 + swing(t, speed, 45), 60] }))
  })
  test('waving both hands above the head', () => {
    for (const speed of [0.8, 1.2, 2]) never((t) => ({ left: [530 + swing(t, speed, 70), 60], right: [750 + swing(t, speed, 70), 60] }))
  })
  test('hands beside or in front of the face', () => {
    never({ left: [560, 180], right: [720, 180] })
    never({ right: [740, 140] })
  })
  test('one hand only just above the head, as when scratching or holding a phone', () => {
    never({ right: [700, 135] })
  })
  test('cheering: both hands pumped up and down', () => {
    for (const [speed, reach] of [[1.2, 30], [1.5, 45], [1.4, 60], [2, 18]] as const)
      expect(person().run(6, (t) => ({ left: [510, 55 + swing(t, speed, reach)], right: [770, 55 + swing(t, speed, reach)] })).most).toBeLessThan(0.85)
  })
  test('hands together over the head, as when stretching', () => {
    never({ left: [620, 60], right: [660, 60] })
    never({ right: [650, 40] })
  })
  test('somebody on the shoulders', () => {
    never({ ...UP, clear: false })
  })
  test('walking by with the hands up', () => {
    never((t) => ({ ...UP, moved: t * 350 }))
  })
})

describe('after it is full', () => {
  test('stays full while the hands stay up, then drains and can fill again', () => {
    const { run } = person()
    expect(run(3, UP).now).toBe(1)
    expect(run(1, DOWN).now).toBe(0)
    expect(run(0.7, UP).now).toBe(1)
  })
  test('a used gesture needs the hands down before it counts again', () => {
    const { raise, run } = person()
    run(1, UP)
    raise.use()
    expect(run(3, UP).most).toBe(0)
    run(0.5, DOWN)
    expect(run(0.7, UP).now).toBe(1)
  })
  test('use leaves someone who is still filling alone', () => {
    const { raise, run } = person()
    const before = run(0.3, UP).now
    raise.use()
    expect(raise.value).toBe(before)
  })
})

describe('a hand held up beside the head', () => {
  type Place = [number, number] | null
  const beside = (right: Place, { left = null, clear = true, arm = true, moved = 0 }: { left?: Place; clear?: boolean; arm?: boolean; moved?: number } = {}): Posture => {
    const rise = (at: Place) => at && { x: at[0] + moved, y: at[1], arm }
    return { ...posture({ moved, clear }), rises: [rise(left), rise(right)] }
  }
  function watch(seconds: number, at: (t: number, k: number) => Posture | null, fps = 30) {
    const raise = new Raise()
    let most = 0
    for (let k = 0; k < Math.round(seconds * fps); k++) most = Math.max(most, raise.update(at(k / fps, k), 1 / fps))
    return { most, raise }
  }
  test.each([30, 15])('fills the ring in 1.2 s at %i pictures a second, beside the face, with either hand or both', (fps) => {
    for (const pose of [beside([740, 170]), beside(null, { left: [540, 170] }), beside([740, 170], { left: [540, 170] })]) {
      expect(watch(1.1, () => pose, fps).most).toBeLessThan(1)
      expect(watch(1.3, () => pose, fps).most).toBe(1)
    }
  })
  test('trembling is not waving', () => {
    const shake = (k: number) => Math.sin(k * 2.4) * 12
    expect(watch(1.3, (_, k) => beside([740 + shake(k), 170 + shake(k + 1)])).most).toBe(1)
  })
  test('a hand or a head that is lost for up to 5 pictures costs no time', () => {
    for (const lost of [1, 3, 5]) for (const gone of [beside(null), null]) expect(watch(1.35, (_, k) => (k % 17 >= 17 - lost ? gone : beside([740, 170]))).most).toBe(1)
  })
  test('a wave beside the face never fills it, whatever the size of the head', () => {
    for (const r of [44, 48, 52, 56, 60])
      for (const [fps, hz, from] of [[30, 1.4, 0], [30, 1, 0.3], [20, 1.4, 0.15], [20, 1, 0], [20, 1.8, 0.45], [12, 1.4, 0]] as const) {
        const raise = new Raise()
        let most = 0
        for (let t = from; t < from + 6; t += 1 / fps) {
          const x = 640 + 2.9 * r + 45 * Math.sin(2 * Math.PI * hz * t)
          most = Math.max(most, raise.update({ head: { x: 640, y: 200, r }, unit: r, hands: [null, null], clear: true, rises: [null, { x, y: 200, arm: true }] }, 1 / fps))
        }
        expect(most, `head of ${r}`).toBeLessThan(0.9)
      }
  })
  test('waving, pumping, walking and a hand up for a moment do not fill it', () => {
    const swing = (t: number, reach: number) => Math.sin(t * 1.4 * 2 * Math.PI) * reach
    expect(watch(5, (t) => beside([780 + swing(t, 45), 170])).most).toBeLessThan(0.75)
    expect(watch(5, (t) => beside([780, 100 + swing(t, 35)])).most).toBeLessThan(0.75)
    expect(watch(5, (t) => beside([740, 170], { moved: t * 350 })).most).toBeLessThan(0.75)
    expect(watch(3, (t) => beside(t < 0.6 ? [740, 170] : null)).most).toBeLessThan(0.75)
  })
  test('with something above the head only an arm from the own shoulder counts', () => {
    expect(watch(1.5, () => beside([740, 170], { clear: false })).most).toBe(1)
    const child = watch(1.5, () => beside([740, 60], { clear: false, arm: false }))
    expect(child.most).toBe(0)
    expect(child.raise.why).toBe('something above the head')
  })
  test('a small wave of one hand counts, the same movement with both hands is talking', () => {
    const swing = (t: number) => Math.sin(t * 1.5 * 2 * Math.PI) * 30
    expect(watch(1.6, (t) => beside([780 + swing(t), 170])).most).toBe(1)
    expect(watch(5, (t) => beside([780 + swing(t), 170], { left: [500 + swing(t), 170] })).most).toBeLessThan(0.9)
  })
  test('a hand that two people share belongs to the nearer head', () => {
    const [near, far] = [beside([740, 170]), beside(null, { left: [510, 170] })]
    far.head = { ...far.head, x: 900 }
    far.rises = [{ x: 750, y: 172, arm: true }, null]
    share([near, null, far])
    expect([near.rises![1], far.rises![0]]).toEqual([{ x: 740, y: 170, arm: true }, null])
  })
  test('says which rule stops it', () => {
    expect(watch(1, () => null).raise.why).toBe('no head')
    expect(watch(1, () => beside(null)).raise.why).toBe('no hand')
    expect(watch(1, () => beside([740, 170])).raise.why).toBe('')
  })
})
