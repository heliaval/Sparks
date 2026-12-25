import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createSounds } from './audio'
import { createEngine } from './core'
import { createBoardLink, createLeaderboard, offerStrip, onNewDay, savedStrip, startOffline } from './data'
import type { Modules } from './flow'
import { createRenderer } from './render'
import { parseRoute } from './router'
import { prepareStrip } from './screens'
import { createCameraSource, createMouseSource, readFaces } from './vision'
import './index.css'

const modules: Modules = {
  createEngine,
  createRenderer,
  createCameraSource,
  createMouseSource,
  createBoardLink,
  leaderboard: createLeaderboard(),
  sounds: createSounds(),
  readFaces,
  offerStrip,
  prepareStrip,
  savedStrip,
  onNewDay,
}

// A phone that opens a strip would download the whole game, over two megabytes, to show one page. It does so when it goes on to the game.
function storeGame() {
  if (parseRoute(location.hash).name === 'strip') return
  removeEventListener('hashchange', storeGame)
  void startOffline()
}
addEventListener('hashchange', storeGame)
storeGame()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App modules={modules} />
  </StrictMode>,
)
