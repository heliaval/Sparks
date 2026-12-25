import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { BoardLink, BoardState } from '../contracts'
import { createBoardLink, savedStrip } from './board'
import { decodeStrip, encodeStrip, offerStrip } from './strip'
import { STRIPS } from './strip.fixture'

const links: BoardLink[] = []
const open = () => {
  const link = createBoardLink()
  links.push(link)
  return link
}
const state = (score: number): BoardState => ({ entries: [{ id: 'a-0', number: 7, side: 0, score, at: 1 }], offer: null })
const settle = () => new Promise((done) => setTimeout(done, 50))
const heard = (listener: ReturnType<typeof vi.fn>, times: number) => vi.waitFor(() => expect(listener.mock.calls.length).toBeGreaterThanOrEqual(times), 2000)

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) })
  vi.stubGlobal('location', { href: 'https://a.example/#/booth' })
})
afterEach(() => {
  for (const link of links.splice(0)) link.close()
  vi.unstubAllGlobals()
})

test('a second screen gets the state whether it opens first or late', async () => {
  const early = vi.fn()
  open().watch(early)
  const game = open()
  game.publish(state(1))
  game.publish(state(2))
  const late = vi.fn()
  open().watch(late)
  await heard(early, 2)
  await heard(late, 1)
  expect(early.mock.calls.map(([seen]) => seen.entries[0].score).slice(0, 2)).toEqual([1, 2])
  expect(late.mock.lastCall![0]).toEqual(state(2))
})

test('after the game window reloads the second screen follows the new one', async () => {
  const seen = vi.fn()
  open().watch(seen)
  const before = open()
  before.publish(state(1))
  await heard(seen, 1)
  before.close()
  before.publish(state(9))
  open().publish(state(3))
  await heard(seen, 2)
  expect(seen.mock.calls.map(([value]) => value.entries[0].score)).toEqual([1, 3])
})

test('nothing arrives after stopping', async () => {
  const seen = vi.fn()
  open().watch(seen)()
  open().publish(state(1))
  await settle()
  expect(seen).not.toHaveBeenCalled()
})

test('the last strip is still known after a reload', () => {
  expect(savedStrip()).toBeNull()
  const offer = offerStrip(STRIPS.two)
  const link = open()
  link.publish({ entries: [], offer })
  link.publish({ entries: [], offer })
  const saved = savedStrip()!
  expect(saved.strip).toEqual(decodeStrip(encodeStrip(STRIPS.two)))
  expect(saved.url).toContain('https://a.example/#/strip/')
  sessionStorage.setItem('sparks:strip', '<b> x y')
  expect(savedStrip()).toBeNull()
})
