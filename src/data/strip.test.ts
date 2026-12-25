import { afterEach, expect, test, vi } from 'vitest'
import type { StripPayload } from '../contracts'
import { createRng } from '../core/rng'
import { FigureArt } from '../render/figure'
import { FACES } from '../render/faces'
import { BODY, FINE } from '../render/look'
import { decodeStrip, encodeStrip, offerStrip, publicAddress } from './strip'
import { STRIPS } from './strip.fixture'

const strip = STRIPS.two
const LETTERS = /^[0-9A-Z]{1,500}$/

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** The cells of each figure as the strip draws them. */
const drawn = ({ frames }: StripPayload) =>
  frames.flatMap(({ figures, close }) =>
    figures.map(({ side, shape, face }) => {
      const art = new FigureArt(close ? FINE : BODY, side)
      art.update(shape, undefined, face)
      // Only what the picture shows: the closer view is 900 wide.
      return art.inside.filter((_, i) => !close || (i < art.columns * 77 && (i % art.columns) * FINE.width >= 190 && (i % art.columns) * FINE.width < 1090))
    }),
  )

test.each(Object.keys(STRIPS) as (keyof typeof STRIPS)[])('four full frames survive the link and look the same: %s', (name) => {
  const text = encodeStrip(STRIPS[name])
  expect(text).toMatch(LETTERS)
  const back = decodeStrip(text)!
  const plain = ({ frames, ...rest }: StripPayload) => ({ ...rest, frames: frames.map(({ figures, close }) => ({ close, figures: figures.map(({ side, face }) => ({ side, face })) })) })
  expect(plain(back)).toEqual(plain(STRIPS[name]))
  const [before, after] = [drawn(STRIPS[name]), drawn(back)]
  before.forEach((cells, f) => {
    let body = 0
    let wrong = 0
    cells.forEach((inside, i) => {
      body += inside
      wrong += inside === after[f]![i] ? 0 : 1
    })
    // Along an edge a cell more or less is not seen.
    expect(wrong / body, `figure ${f}`).toBeLessThan(0.09)
  })
})

test('everything else in the link comes back', () => {
  const [frame] = strip.frames
  for (const item of [
    { ...strip, side: 0, score: [0, 1023], day: '2026-01-01' },
    { ...strip, side: 1, day: '2037-03-19', frames: [frame!] },
    { ...strip, frames: [{ close: true, figures: [{ ...frame!.figures[1]!, face: FACES.wink }] }] },
  ] as StripPayload[]) {
    const back = decodeStrip(encodeStrip(item))!
    expect({ ...back, frames: 0 }).toEqual({ ...item, frames: 0 })
    expect(back.frames.map(({ close, figures }) => [close, figures.map((one) => [one.side, one.face])])).toEqual(item.frames.map(({ close, figures }) => [close, figures.map((one) => [one.side, one.face])]))
  }
  expect(decodeStrip(encodeStrip({ ...strip, score: [5000, 2] }))!.score).toEqual([1023, 2])
})

test('a computer with a wrong clock still makes strips', () => {
  for (const day of ['1970-01-01', '2025-12-31', '2037-03-20', '2099-12-31']) expect(decodeStrip(encodeStrip({ ...strip, day }))).toMatchObject({ score: strip.score, frames: { length: strip.frames.length } })
})

test('what the game cannot produce is not written', () => {
  expect(() => encodeStrip({ ...strip, day: 'soon' })).toThrow(RangeError)
  expect(() => encodeStrip({ ...strip, frames: [] })).toThrow(RangeError)
  expect(() => encodeStrip({ ...strip, score: [-1, 0] })).toThrow(RangeError)
})

test('any outline fits, however rough, and somebody out of the picture is left out', () => {
  const random = createRng(5)
  const line = (count: number, r: number) => Array.from({ length: count * 2 }, (_, i) => Math.round((i % 2 ? 360 : 640) + (0.3 + random()) * r * (i % 2 ? Math.sin : Math.cos)(((i >> 1) / count) * Math.PI * 2)))
  for (let i = 0; i < 40; i++) {
    const figure = (side: 0 | 1) => ({
      side,
      face: null,
      shape: { lines: [line(64, 900 * random()), line(12, 90), line(12, 60)], size: 3 * random(), head: { x: 640, y: 200, r: 300 * random() }, hands: [0, 1].map(() => ({ x: 2000 * random() - 300, y: 900 * random(), confidence: random() })) },
    })
    const text = encodeStrip({ ...strip, frames: Array.from({ length: 4 }, (_, k) => ({ close: k > 1, figures: [figure(0), figure(1)] })) })
    expect(text).toMatch(LETTERS)
    expect(decodeStrip(text)!.frames).toHaveLength(4)
  }
  const [frame] = strip.frames
  const below = { ...frame!.figures[0]!, shape: { ...frame!.figures[0]!.shape, lines: [[0, 900, 9, 900, 9, 950]] } }
  expect(decodeStrip(encodeStrip({ ...strip, frames: [{ close: false, figures: [below, frame!.figures[1]!] }] }))!.frames[0]!.figures.map((one) => one.side)).toEqual([1])
})

test('a changed link is refused, or is still a strip with allowed values', () => {
  const text = encodeStrip(strip)
  for (const bad of ['', '0', ' ', text.toLowerCase(), `${text}0`, `0${text}`, text.slice(0, -1), text.slice(1), `${text} `, '<script>', '%00', '-1', 'A'.repeat(501), 'Z'.repeat(500)]) expect(decodeStrip(bad)).toBeNull()
  const random = createRng(7)
  const letters = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const any = () => letters[Math.floor(random() * 36)]!
  let accepted = 0
  for (let i = 0; i < 3000; i++) {
    const at = Math.floor(random() * text.length)
    const changed = i % 2 ? Array.from({ length: 1 + Math.floor(random() * 500) }, any).join('') : text.slice(0, at) + any() + text.slice(at + 1)
    const result = changed === text ? null : decodeStrip(changed)
    if (!result) continue
    accepted++
    expect(result.frames.length).toBeGreaterThan(0)
    for (const { figures } of result.frames)
      for (const { shape } of figures) {
        const numbers = [...(shape.lines?.flat() ?? []), ...(shape.pieces?.flat() ?? []), shape.size] as number[]
        expect(numbers.length).toBeLessThan(1000)
        expect(numbers.every((value) => Number.isFinite(value) && Math.abs(value) <= 1500)).toBe(true)
      }
  }
  expect(accepted).toBeLessThan(20)
})

test('a hostile link costs next to no time', () => {
  const texts = ['Z'.repeat(20_000_000), ...Array<string>(100).fill('Z'.repeat(500)), ...Array<string>(100).fill(`1${'0'.repeat(499)}`)]
  const from = performance.now()
  for (const text of texts) expect(decodeStrip(text)).toBeNull()
  expect((performance.now() - from) / texts.length).toBeLessThan(5)
})

test('only an address a phone can open is used', () => {
  const page = 'http://localhost:5173/index.html?x=1#/booth'
  expect(publicAddress(undefined, page)).toBeNull()
  for (const local of ['file:///C:/game/index.html', 'http://127.0.0.1:4173/', 'http://[::1]:80/', 'http://app.localhost/', 'about:blank', 'nonsense'])
    expect(publicAddress(undefined, local)).toBeNull()
  expect(publicAddress('http://localhost:3000', 'https://a.example/')).toBeNull()
  expect(publicAddress('https://a.example/game', page)).toBe('https://a.example/game/')
  expect(publicAddress(' a.example ', page)).toBe('https://a.example/')
  expect(publicAddress('', 'https://a.example/game/index.html?x=1#/booth')).toBe('https://a.example/game/')
  expect(publicAddress(undefined, 'http://192.168.0.7:8080/#/booth')).toBe('http://192.168.0.7:8080/')
})

test('an offer has a link, except on localhost', () => {
  vi.stubGlobal('location', { href: 'http://localhost:5173/#/booth' })
  expect(offerStrip(strip)).toEqual({ strip, url: null })
  vi.stubEnv('VITE_PUBLIC_URL', 'https://a.example/game')
  expect(offerStrip(strip).url).toBe(`https://a.example/game/#/strip/${encodeStrip(strip)}`)
})
