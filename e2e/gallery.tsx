/** Shows single screens with fixed content. Loaded by screens.e2e.mts only. */
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { FlowState, LeaderboardEntry, MatchResult, Playing, Screen, Side } from '../src/contracts'
import { offerStrip } from '../src/data'
import { STRIPS } from '../src/data/strip.fixture'
import { Board, Screens, StripPage } from '../src/screens'
import '../src/index.css'

const offer = { ...offerStrip(STRIPS.two), url: `https://sparks.example/#/strip/${'7Q'.repeat(250)}` }
const entry = (number: number, score: number, side: Side = 0, id = `g${number}-0`): LeaderboardEntry => ({ id, number, side, score, at: 0 })
const entries = [entry(12, 31), entry(27, 28), entry(8, 24), entry(41, 20, 0, 'r-0'), entry(33, 17)]
const result: MatchResult = { id: 'r', players: ['person', 'person'], numbers: [41, 42], best: [20, 14], wins: [2, 1], winner: 0, endedAt: 0 }
const playing: Playing = {
  id: 'a',
  match: { round: 1, wins: [0, 0], winner: null, rounds: [] },
  options: { round: 1, mode: 'camera', players: ['person', 'person'], skill: 0.4, seed: 1 },
  players: ['person', 'person'],
}
const game = (screen: Screen, more: Partial<FlowState> = {}): FlowState => ({ place: 'booth', screen, camera: 'ready', source: { mode: 'camera', players: 'all' }, ...more })

const STATES = {
  Home: game({ name: 'home' }),
  Trouble: game({ name: 'home' }, { camera: 'unsupported' }),
  TroubleLong: game({ name: 'round', ...playing }, { camera: 'refused' }),
  Joining: game({ name: 'joining', joined: [true, false], secondsLeft: 4 }),
  Intro: game({ name: 'intro', ...playing, secondsLeft: 9 }),
  Round: game({ name: 'round', ...playing }),
  RoundEnd: game({ name: 'roundEnd', ...playing, winner: 0, secondsLeft: 2 }),
  RoundEndLong: game({ name: 'roundEnd', ...playing, players: ['person', 'computer'], winner: 1, secondsLeft: 2 }),
  Posing: game({ name: 'posing', result, pose: 0, secondsLeft: 2 }),
  Strip: game({ name: 'strip', result, asks: true, secondsLeft: 20 }),
  StripHigh: game({ name: 'strip', result: { ...result, numbers: [1041, 1042], best: [188, 174] }, asks: true, secondsLeft: 20 }),
  Mouse: game({ name: 'mouse' }, { place: 'home', camera: 'missing' }),
}

const root = createRoot(document.body.appendChild(document.createElement('div')))
const noop = () => {}

export function show(name: string) {
  const state = STATES[name as keyof typeof STATES]
  document.getElementById('root')?.remove()
  flushSync(() =>
    root.render(
      state ? (
        <Screens key={name} state={state} phase="ready" choose={noop} entries={entries} offer={offer} canvasRef={noop} />
      ) : name === 'Board' ? (
        <Board key={name} state={{ entries, offer }} />
      ) : name === 'BoardEmpty' ? (
        <Board key={name} state={{ entries: [], offer: null }} />
      ) : (
        <StripPage key={name} strip={name === 'Phone' ? STRIPS.two : null} />
      ),
    ),
  )
}
