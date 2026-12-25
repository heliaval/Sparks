import { Component, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { BoardState, Place } from './contracts'
import { decodeStrip } from './data'
import { createSession, type Modules } from './flow'
import { useRoute } from './router'
import { Board, Screens, StripPage } from './screens'

function toggleFullScreen() {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  change.catch(() => {}) // The browser may refuse. The page works the same without it.
}

/** For the pages on a big screen: F is full screen, the first click too, and the display does not go to sleep. */
function useBigScreen(on: boolean) {
  useEffect(() => {
    if (!on) return
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'f' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) toggleFullScreen()
    }
    // Once: whoever leaves full screen wants to stay out of it.
    const click = () => {
      if (!document.fullscreenElement && innerHeight < screen.height) toggleFullScreen()
    }
    let lock: WakeLockSentinel | undefined
    let ended = false
    // The browser drops the lock whenever the page is hidden.
    const stayAwake = async () => {
      if (document.visibilityState !== 'visible') return
      const next = await navigator.wakeLock?.request('screen').catch(() => undefined)
      if (ended) void next?.release()
      else lock = next
    }
    void stayAwake()
    addEventListener('keydown', press)
    addEventListener('click', click, { once: true })
    document.addEventListener('visibilitychange', stayAwake)
    return () => {
      ended = true
      removeEventListener('keydown', press)
      removeEventListener('click', click)
      document.removeEventListener('visibilitychange', stayAwake)
      void lock?.release()
    }
  }, [on])
}

/** Milliseconds a mouse pointer stays on a big screen after it last moved. */
const POINTER_STAYS = 3000

function useHiddenPointer(on: boolean) {
  useEffect(() => {
    if (!on) return
    const { classList } = document.documentElement
    const hide = () => classList.add('pointer-hidden')
    let timer = setTimeout(hide, POINTER_STAYS)
    const moved = () => {
      classList.remove('pointer-hidden')
      clearTimeout(timer)
      timer = setTimeout(hide, POINTER_STAYS)
    }
    addEventListener('pointermove', moved)
    return () => {
      clearTimeout(timer)
      classList.remove('pointer-hidden')
      removeEventListener('pointermove', moved)
    }
  }, [on])
}

/** Milliseconds until a screen that broke is drawn again. */
const REDRAW_AFTER = 1000

/** A screen that breaks must not leave an empty page for the rest of the day. The game loop around it goes on. */
class Redraw extends Component<{ onBroken: () => void; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  private timer: ReturnType<typeof setTimeout> | undefined
  static getDerivedStateFromError = () => ({ broken: true })
  override componentDidCatch() {
    this.props.onBroken()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.setState({ broken: false }), REDRAW_AFTER)
  }
  override componentWillUnmount() {
    clearTimeout(this.timer)
  }
  override render() {
    return this.state.broken ? null : this.props.children
  }
}

function Game({ modules, place }: { modules: Modules; place: Place }) {
  const [session] = useState(() => createSession(modules, place))
  const { state, phase, entries, offer } = useSyncExternalStore(session.subscribe, session.view)
  const canvasRef = useCallback((canvas: HTMLCanvasElement | null) => session.setCanvas(canvas), [session])
  useEffect(() => session.run(), [session])
  return (
    <Redraw onBroken={() => session.choose('leave')}>
      <Screens state={state} phase={phase} choose={session.choose} entries={entries} offer={offer} canvasRef={canvasRef} />
    </Redraw>
  )
}

function SecondScreen({ modules }: { modules: Modules }) {
  const [state, setState] = useState<BoardState | null>(null)
  useEffect(() => {
    const link = modules.createBoardLink()
    const stop = link.watch(setState)
    return () => {
      stop()
      link.close()
    }
  }, [modules])
  return <Board state={state} />
}

export function App({ modules }: { modules: Modules }) {
  const route = useRoute()
  useBigScreen(route.name !== 'strip')
  useHiddenPointer(route.name === 'booth' || route.name === 'board')
  const text = route.name === 'strip' ? route.strip : null
  const strip = useMemo(() => (text === null ? null : decodeStrip(text)), [text])
  return (
    <main data-route={route.name}>
      {route.name === 'board' && <SecondScreen modules={modules} />}
      {route.name === 'strip' && <StripPage key={text} strip={strip} />}
      {(route.name === 'home' || route.name === 'booth') && <Game key={route.name} modules={modules} place={route.name} />}
    </main>
  )
}
