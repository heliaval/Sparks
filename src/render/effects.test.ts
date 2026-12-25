import { describe, expect, it, vi } from 'vitest'
import type { Point, RoundSnapshot } from '../contracts'
import { CONFETTI_SECONDS, drawConfetti } from './confetti'
import { FACES, inFace, SettledFace } from './faces'
import { introSeconds } from './intro'
import { drawEye, createEyeCells } from './eye'
import { RoundArt } from './round'
import { storeFigure, stripHeight } from './strip'
import { Rolling } from './text'
import { createDemoCells, demoSeconds, drawDemo, FRAME, REACH, STROKE, type Demo } from './tutorial'

const digits = (rolling: Rolling) => rolling.places().map((place) => ((place % 10) + 10) % 10)

describe('rolling scores', () => {
  it('always rolls forward and ends on the number, however scores change', () => {
    const rolling = new Rolling()
    rolling.set(8)
    for (const value of [9, 12, 11, 19, 20, 17, 9, 10, 103]) {
      rolling.roll(value)
      let before = rolling.places()
      // Every other change arrives while the wheels still turn.
      for (let t = 0; t < (value % 2 ? 0.2 : 1); t += 1 / 60) {
        rolling.step(1 / 60)
        const now = rolling.places()
        now.forEach((place, k) => expect(place).toBeGreaterThanOrEqual(before[k]!))
        before = now
      }
      const settled = Object.assign(Object.create(Rolling.prototype) as Rolling, rolling)
      settled.step(1)
      expect(digits(settled)).toEqual([...String(value)].reverse().map(Number))
    }
  })
})

describe('faces', () => {
  it('has two eyes and a mouth within the head', () => {
    for (const face of Object.values(FACES)) {
      const cells = Array.from({ length: 9216 }, (_, i): Point => ({ x: (i % 96) - 48, y: Math.floor(i / 96) - 48 })).filter(({ x, y }) => inFace(x, y, face))
      expect(cells.some(({ x, y }) => x < -8 && y < 5)).toBe(true)
      expect(cells.some(({ x, y }) => x > 8 && y < 5)).toBe(true)
      expect(cells.some(({ x, y }) => Math.abs(x) < 6 && y > 12)).toBe(true)
      expect(Math.max(...cells.map(({ x, y }) => Math.hypot(x, y)))).toBeLessThan(46)
    }
  })

  it('changes only when an expression holds', () => {
    const settled = new SettledFace()
    for (let k = 0; k < 20; k++) expect(settled.see(k % 2 ? FACES.wink : FACES.laugh, 0.05)).toBe(FACES.smile)
    for (let k = 0; k < 5; k++) settled.see(FACES.surprise, 0.05)
    expect(settled.shown).toBe(FACES.surprise)
    for (let k = 0; k < 5; k++) settled.see(null, 0.05)
    expect(settled.shown).toBe(FACES.smile)
  })
})

describe('the eye', () => {
  it('has a pupil when open and none when shut', () => {
    const cells = createEyeCells()
    expect(drawEye(cells, { x: 0, y: 0, open: 1, focus: 0 })).toEqual({ x: 640, y: 322 })
    expect(drawEye(cells, { x: 0, y: 0, open: 0, focus: 1 })).toBeNull()
  })
})

describe('the demos', () => {
  const moments = (demo: Demo) => {
    const cells = createDemoCells()
    return Array.from({ length: Math.round(demoSeconds(demo) * 30) }, (_, i) => drawDemo(cells, demo, i / 30))
  }
  it.each(['swat', 'hold', 'crown', 'bomb'] as const)('%s never jumps', (demo) => {
    const all = moments(demo)
    all.slice(1).forEach((now, i) => {
      const before = all[i]!
      if (now.ball.r && before.ball.r) expect(Math.hypot(now.ball.x - before.ball.x, now.ball.y - before.ball.y)).toBeLessThan(60)
      if (now.crown && before.crown) expect(Math.hypot(now.crown.x - before.crown.x, now.crown.y - before.crown.y)).toBeLessThan(40)
    })
  })
  it('ends with the points and grows the ember to 3', () => {
    expect(moments('swat').at(-1)!.gain).toBe('+1')
    expect(moments('hold').at(-1)!.gain).toBe('+3')
    expect(moments('bomb').at(-1)!.gain).toBe('+5')
    expect(new Set(moments('hold').map(({ ball }) => ball.value))).toEqual(new Set(['', '1', '2', '3']))
  })
  it.each(['swat', 'hold', 'crown', 'bomb'] as const)('%s keeps the strokes of a hit inside its frame', (demo) => {
    const all = moments(demo).flatMap(({ hits }) => hits)
    expect(all.length).toBeGreaterThan(5)
    for (const { x, y, size } of all) {
      const far = size + REACH + STROKE / 2
      expect(Math.min(x - far, y - far, FRAME.width - x - far, FRAME.height - y - far)).toBeGreaterThanOrEqual(0)
    }
  })
  it.each(['swat', 'hold', 'crown', 'bomb'] as const)('%s has no loose characters, which would blink like a broken cursor', (demo) => {
    const cells = createDemoCells()
    const on = (i: number, j: number) => Number(i >= 0 && j >= 0 && i < cells.columns && (j >= cells.rows || cells.glyph[j * cells.columns + i]! > 0))
    for (let t = 0; t < demoSeconds(demo); t += 1 / 30) {
      drawDemo(cells, demo, t)
      for (let j = 0; j < cells.rows; j++) for (let i = 0; i < cells.columns; i++) if (on(i, j) && on(i - 1, j) + on(i + 1, j) + on(i, j - 1) + on(i, j + 1) < 2) throw new Error(`${t.toFixed(2)} s: ${i}, ${j}`)
    }
  })
  it('bursts the bomb right over the rival, as in the approved frames', () => {
    const { ball } = drawDemo(createDemoCells(), 'bomb', 3.6)
    expect(ball.r).toBeGreaterThan(35)
    expect(Math.abs(ball.x - 383)).toBeLessThan(5)
  })
  it('takes about as long as planned', () => {
    expect(introSeconds(1)).toBeCloseTo(11.2)
    expect(introSeconds(2)).toBeCloseTo(6.75)
    expect(introSeconds(3)).toBeCloseTo(7.85)
  })
})

describe('the crown', () => {
  const snapshot = (time: number, side: 0 | 1 | null): RoundSnapshot => {
    const crown = { x: side ? 960 : 320, y: 150, safe: false }
    return { time, secondsLeft: 30 - time, score: [0, 0], opening: { y: 300, height: 200 }, sparks: [], embers: [null, null], crowns: [side === 0 ? crown : null, side === 1 ? crown : null], bomb: null, bodies: [null, null], over: false }
  }
  it('flies over when it changes heads, and starts new after a while', () => {
    vi.stubGlobal('Path2D', class {})
    const seen: number[] = []
    const context = new Proxy({} as CanvasRenderingContext2D, {
      get: (_, name) => (name === 'translate' ? (x: number) => x !== -38 && seen.push(x) : name === 'measureText' ? () => ({ fontBoundingBoxAscent: 1, fontBoundingBoxDescent: 1 }) : () => {}),
      set: () => true,
    })
    const art = new RoundArt(false)
    const show = (time: number, side: 0 | 1 | null) => {
      seen.length = 0
      art.step(snapshot(time, side), [], 0.1)
      art.draw(context, snapshot(time, side), [0, 0])
      return seen[0]
    }
    expect(show(1, 0)).toBe(320)
    expect(show(1.1, null)).toBeUndefined()
    expect(show(1.2, 1)).toBeLessThan(500)
    expect(show(1.3, 1)).toBeGreaterThan(330)
    for (let t = 1.4; t < 2.4; t += 0.1) show(t, 1)
    expect(show(2.4, 1)).toBe(960)
    for (let t = 2.5; t < 4; t += 0.1) show(t, null)
    expect(show(4, 0)).toBe(320)
    vi.unstubAllGlobals()
  })
})

describe('an ember', () => {
  it('has no number beside a score, where "12" and "4" would read as 124', () => {
    const written: string[] = []
    const context = new Proxy({} as CanvasRenderingContext2D, {
      get: (_, name) => (name === 'fillText' ? (text: string) => written.push(text) : name === 'measureText' ? () => ({}) : () => {}),
      set: () => true,
    })
    const at = (x: number, y: number) => {
      const ember = { x, y, r: 36, value: 4, burn: 0 }
      const snapshot: RoundSnapshot = { time: 1, secondsLeft: 29, score: [12, 3], opening: { y: 300, height: 200 }, sparks: [], embers: [ember, null], crowns: [null, null], bomb: null, bodies: [null, null], over: false }
      const art = new RoundArt(false)
      art.step(snapshot, [], 0.1)
      written.length = 0
      art.draw(context, snapshot, [0, 0])
      return written.includes('4')
    }
    expect([at(152, 183), at(1180, 183)]).toEqual([false, false])
    expect([at(300, 183), at(152, 300), at(1050, 183)]).toEqual([true, true, true])
  })
})

describe('sparks', () => {
  /** Every arc and every text with its color, in order. */
  const drawn = (sparks: Partial<RoundSnapshot['sparks'][number]>[], score: [number, number] = [2, 14]) => {
    const all: { what: string; color: string; r: number }[] = []
    const state = { fillStyle: '' }
    const context = new Proxy(state as unknown as CanvasRenderingContext2D, {
      get: (_, name) =>
        name === 'arc' ? (_x: number, _y: number, r: number) => all.push({ what: 'ball', color: state.fillStyle, r })
        : name === 'fillText' ? (what: string) => all.push({ what, color: state.fillStyle, r: 0 })
        : name === 'measureText' ? () => ({})
        : () => {},
      set: (_, name, value) => {
        if (name === 'fillStyle') state.fillStyle = value as string
        return true
      },
    })
    const snapshot = { time: 1, secondsLeft: 29, score, opening: { y: 300, height: 200 }, sparks: sparks.map((spark, id) => ({ id, vx: 0, vy: 90, r: 11, value: 1, thrownBy: null, ...spark })), embers: [null, null], crowns: [null, null], bomb: null, bodies: [null, null], over: false } as RoundSnapshot
    const art = new RoundArt(false)
    art.step(snapshot, [], 0.1)
    art.draw(context, snapshot, [0, 0])
    return all
  }
  it('never hide a score: the digits go on in black on a white spark, also on a thrown one', () => {
    const black = (x: number, y: number, more = {}) => drawn([{ x, y, ...more }]).filter(({ what, color }) => what !== 'ball' && color === '#0a0a0a').map(({ what }) => what).join('')
    expect(black(60, 70)).toContain('2')
    expect(black(1200, 100)).toContain('4')
    expect(black(60, 70, { thrownBy: 1, vx: -900 })).toContain('2')
    expect([black(400, 70), black(60, 300)]).toEqual(['', ''])
  })
  it('shrink away in front of the nameplate instead of standing out behind it', () => {
    const size = (x: number, y: number) => drawn([{ x, y }]).find(({ what }) => what === 'ball')?.r ?? 0
    expect(size(640, 600)).toBe(11)
    for (let y = 600; y < 730; y++) for (const x of [640, 524, 756]) expect(size(x, y) === 0 || Math.hypot(Math.max(530 - x, 0, x - 750), Math.max(640 - y, 0)) - size(x, y) >= 4.9).toBe(true)
    expect(size(640, 660)).toBe(0)
    expect(size(500, 700)).toBe(11)
  })
  it('leave a corner for each score that grows with it', () => {
    const art = new RoundArt(false)
    const at = (score: [number, number]) => {
      const snapshot = { time: score[0], secondsLeft: 9, score, opening: { y: 300, height: 200 }, sparks: [], embers: [null, null], crowns: [null, null], bomb: null, bodies: [null, null], over: false } as RoundSnapshot
      art.step(snapshot, [], 1)
      art.step(snapshot, [], 1)
      return [art.room(0)[2], art.room(1)[0]]
    }
    expect(at([1, 1])).toEqual([116, 1164])
    expect(at([12, 128])).toEqual([168, 1048])
  })
})

describe('the confetti', () => {
  it('keeps clear of the list, and flies everywhere else', () => {
    const inList = (rows: number) => {
      const corners: [number, number][] = []
      const context = { beginPath() {}, closePath() {}, fill() {}, moveTo: (x: number, y: number) => corners.push([x, y]), lineTo: (x: number, y: number) => corners.push([x, y]) }
      for (let t = 0; t < CONFETTI_SECONDS; t += 1 / 20) drawConfetti(context as unknown as CanvasRenderingContext2D, t, rows)
      expect(corners.length).toBeGreaterThan(10_000)
      return corners.filter(([x, y]) => x > 888 && x < 1160 && y > 180 && y < 180 + 52 * 2 - 24).length
    }
    expect(inList(0)).toBeGreaterThan(20)
    expect(inList(2)).toBe(0)
  })
})

describe('the strip', () => {
  it('keeps a figure as whole numbers where it was on the screen', () => {
    const outline = Float32Array.from({ length: 384 }, (_, i) => 300 + 100 * (i % 2 ? Math.sin((i * Math.PI) / 192) : Math.cos((i * Math.PI) / 192)))
    const stored = storeFigure(0, { lines: [outline], size: 1, head: { x: 300, y: 260, r: 46 }, hands: [] }, { scale: 2, x: 10, y: 20 }, FACES.smile)!
    expect(stored.shape.lines![0]).toHaveLength(128)
    expect(Array.from(stored.shape.lines![0]!).every(Number.isInteger)).toBe(true)
    expect(stored.shape.head).toEqual({ x: 610, y: 540, r: 92 })
    expect(JSON.stringify(stored).length).toBeLessThan(800)
  })
  it('keeps nothing of a bare mask', () => {
    expect(storeFigure(0, { mask: new Uint8Array(14400), size: 1, head: null, hands: [] }, { scale: 1, x: 0, y: 0 }, null)).toBeNull()
  })
  it('has the proportions of the layout', () => {
    expect(stripHeight(252)).toBe(648)
  })
})
