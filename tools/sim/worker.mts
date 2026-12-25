/** Started by tools/sim.mts, several at a time. */
import { parentPort } from 'node:worker_threads'
import { TUNE } from '../../src/core/tune'
import { playNumber, type Setting } from './play.mts'

export interface Job {
  name: string
  setting: Setting
  seed: number
  from: number
  count: number
  tune: Partial<typeof TUNE>
}

parentPort!.on('message', ({ name, setting, seed, from, count, tune }: Job) => {
  Object.assign(TUNE, tune)
  const results = Array.from({ length: count }, (_, i) => playNumber(setting, seed, from + i))
  parentPort!.postMessage({ name, seed, results })
})
