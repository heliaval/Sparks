/** Players from a test. */
import type { TestSource } from '../contracts'
import { createFeed } from './feed'

export function createTestSource(): TestSource {
  const feed = createFeed()
  const source: TestSource = {
    ...feed.source,
    learnResult: 'learned',
    push: (frame) => feed.show({ ...feed.latest(), time: feed.latest().time + 1000 / 30, ...frame }),
    start: async () => source.push({ status: 'ready' }),
    stop: () => feed.clear({ time: feed.latest().time, status: 'off' }),
    learnRoom: async () => {
      if (source.learnResult === 'learned') source.push({ room: 'learned' })
      return source.learnResult
    },
  }
  return source
}
