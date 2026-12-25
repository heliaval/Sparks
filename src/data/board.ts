import type { BoardLink, BoardMessage, BoardState, StripOffer } from '../contracts'
import { decodeStrip, encodeStrip, offerStrip } from './strip'

const CHANNEL = 'sparks:board'
const STRIP = 'sparks:strip'

export function createBoardLink(): BoardLink {
  const channel = new BroadcastChannel(CHANNEL)
  const stops = new Set<() => void>()
  let closed = false
  let last: BoardState | null = null
  const send = (message: BoardMessage) => {
    if (!closed) channel.postMessage(message)
  }
  const listen = (listener: (message: BoardMessage) => void) => {
    const receive = (event: MessageEvent<BoardMessage>) => listener(event.data)
    const stop = () => {
      channel.removeEventListener('message', receive)
      stops.delete(stop)
    }
    channel.addEventListener('message', receive)
    stops.add(stop)
    return stop
  }
  return {
    publish(state) {
      if (!last) {
        listen((message) => {
          if (message.type === 'hello' && last) send({ type: 'state', state: last })
        })
      }
      if (state.offer !== last?.offer) saveStrip(state.offer)
      last = state
      send({ type: 'state', state })
    },
    watch(listener) {
      const stop = listen((message) => {
        if (message.type === 'state') listener(message.state)
      })
      send({ type: 'hello' })
      return stop
    },
    close() {
      closed = true
      for (const stop of stops) stop()
      channel.close()
    },
  }
}

/** Kept for this window only, so the last strip is still there after a reload. */
function saveStrip(offer: StripOffer | null) {
  try {
    if (offer) sessionStorage.setItem(STRIP, encodeStrip(offer.strip))
  } catch {
    // Blocked storage: the strip is then gone after a reload, and nothing else changes.
  }
}

/** The strip this window published before it was reloaded, as a phone would show it. The game window starts with it. */
export function savedStrip(): StripOffer | null {
  try {
    const strip = decodeStrip(sessionStorage.getItem(STRIP) ?? '')
    return strip && offerStrip(strip)
  } catch {
    return null
  }
}
