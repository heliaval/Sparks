/**
 * Balance check of the rules in src/core: scripted players against each other, on several threads. It says nothing about fun.
 *
 *   node --experimental-strip-types tools/sim.mts [duels] [matches] [mindless] [search] [camera]
 *     --rounds 300     rounds for each pair and seed
 *     --seeds 4        how many seeds, and --first 1 for the first one
 *                      The search tries other hands with another first seed.
 *     --only text      only pairs whose name contains one of these, with commas between
 *   Each group takes one to two minutes, camera masks longer: use --rounds 30 there.
 *     --tune '{"crownLead":4}'   other numbers for the rules
 *     --list           also print every pair
 */
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { build, type Rolldown } from 'vite'
import type { Check, Group, MatchCheck } from './sim/checks.mts'
import type { Round, Setting } from './sim/play.mts'
import type { Job } from './sim/worker.mts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rounds: { type: 'string', default: '300' }, seeds: { type: 'string', default: '4' }, first: { type: 'string', default: '1' }, threads: { type: 'string', default: '5' },
    only: { type: 'string', default: '' }, tune: { type: 'string', default: '{}' }, list: { type: 'boolean', default: false },
  },
})
const started = performance.now()
const tune = JSON.parse(values.tune) as Job['tune']
const seeds = Array.from({ length: Number(values.seeds) }, (_, i) => Number(values.first) + i)

/** The rules are written for the bundler, so the page and this check run the same code. */
async function bundle(entry: string): Promise<URL> {
  const input = fileURLToPath(new URL(entry, import.meta.url))
  const output = (await build({ configFile: false, logLevel: 'error', ssr: { noExternal: true }, build: { ssr: input, write: false, minify: false } })) as Rolldown.RolldownOutput
  return new URL(`data:text/javascript,${encodeURIComponent(output.output[0].code)}`)
}
const [workerCode, checksCode] = await Promise.all([bundle('sim/worker.mts'), bundle('sim/checks.mts')])
const checks = (await import(checksCode.href)) as typeof import('./sim/checks.mts')

/** Plays every pair on every seed. */
async function play(settings: Record<string, Setting>, rounds: number, from = seeds): Promise<Map<string, Map<number, unknown[]>>> {
  const results = new Map<string, Map<number, unknown[]>>()
  const jobs: Job[] = []
  for (const [name, setting] of Object.entries(settings)) {
    results.set(name, new Map(from.map((seed) => [seed, []])))
    const size = setting.camera ? 5 : 50
    for (const seed of from) for (let i = 0; i < rounds; i += size) jobs.push({ name, setting, seed, from: i, count: Math.min(size, rounds - i), tune })
  }
  await Promise.all(
    Array.from({ length: Math.min(jobs.length, Number(values.threads)) }, () =>
      new Promise<void>((done, failed) => {
        const worker = new Worker(workerCode)
        const next = () => {
          const job = jobs.shift()
          if (job) worker.postMessage(job)
          else void worker.terminate().then(() => done())
        }
        worker.on('message', (message: { name: string; seed: number; results: unknown[] }) => {
          results.get(message.name)!.get(message.seed)!.push(...message.results)
          next()
        })
        worker.on('error', failed)
        next()
      }),
    ),
  )
  return results
}

const percent = (value: number) => `${(value * 100).toFixed(1)}%`
const row = (cells: string[], sizes = [60, 12, 9, 17, 6]) => console.log(cells.map((cell, i) => cell.padEnd(sizes[i]!)).join(' ').trimEnd())
let missed = 0

function report(list: readonly (Check | MatchCheck)[], results: Map<string, Map<number, unknown[]>>) {
  for (const { text, needs, least, most, unit, info, measure } of list) {
    if (!needs.every((name) => results.has(name))) continue
    const each = seeds.map((seed) => (measure as (of: (name: string) => unknown[]) => number)((name) => results.get(name)!.get(seed)!))
    const value = checks.mean(each, (one) => one)
    const show = unit ? (number: number) => `${number.toFixed(1)} s` : percent
    const target = least !== undefined && most !== undefined ? `${show(least)} to ${show(most)}` : least !== undefined ? `over ${show(least)}` : most !== undefined ? `under ${show(most)}` : ''
    const good = value >= (least ?? -Infinity) && value <= (most ?? Infinity)
    if (!good) missed++
    row([text, target.replaceAll('.0%', '%'), show(value), `${show(Math.min(...each))} to ${show(Math.max(...each))}`, info || !target ? '' : good ? 'pass' : 'MISS'], [56, 14, 9, 17, 6])
  }
}

function details(results: Map<string, Map<number, unknown[]>>) {
  const sizes = [44, 6, 10, 9, 9, 13, 8, 8, 9]
  console.log()
  row(['pair', 'wins', 'score', 'thrown', 'caught', 'ember points', 'knocked', 'stolen', 'tired'], sizes)
  for (const [name, bySeed] of results) {
    const all = [...bySeed.values()].flat() as Round[]
    const both = (key: 'score' | 'thrown' | 'caught' | 'emberPoints' | 'knocked' | 'stolen' | 'tired', digits = 1) => `${checks.mean(all, (r) => r[key][0]).toFixed(digits)}/${checks.mean(all, (r) => r[key][1]).toFixed(digits)}`
    row([name, percent(checks.wins(all)), both('score'), both('thrown'), both('caught'), both('emberPoints'), both('knocked'), both('stolen'), both('tired', 2)], sizes)
  }
}

const groups = positionals.length ? (positionals as Group[]) : (['duels', 'matches'] as Group[])
console.log(`${values.rounds} rounds a pair and seed, seeds ${seeds.join(', ')}. Mean, then lowest and highest seed.\n`)
for (const group of groups) {
  const chosen = Object.fromEntries(Object.entries(checks.settings(seeds[0]!)[group]).filter(([name]) => values.only.split(',').some((part) => name.includes(part))))
  if (group === 'mindless' || group === 'search') {
    // A short look at all of them, then a long one at the best
    const quick = await play(chosen, 60, [seeds[0]! + 5000])
    const rate = (results: Map<number, unknown[]>) => checks.wins([...results.values()].flat() as Round[])
    const order = [...quick].map(([name, results]) => ({ name, rate: rate(results) })).sort((a, b) => b.rate - a.rate)
    const best = await play(Object.fromEntries(order.slice(0, 16).map(({ name }) => [name, chosen[name]!])), Number(values.rounds))
    const final = [...best].map(([name, results]) => ({ name, rate: rate(results) })).sort((a, b) => b.rate - a.rate)
    console.log(`${order.length} pairs with a mindless hand; the 16 best of 60 rounds played again`)
    for (const { name, rate } of final.slice(0, 10)) {
      const good = rate < checks.MINDLESS_MOST
      if (!good) missed++
      row([name, 'under 40%', percent(rate), '', good ? 'pass' : 'MISS'], [56, 14, 9, 17, 6])
    }
    if (values.list) details(best)
    continue
  }
  const results = await play(chosen, Number(values.rounds))
  report(group === 'matches' ? checks.MATCH_CHECKS : group === 'camera' ? checks.CAMERA_CHECKS : checks.DUEL_CHECKS, results)
  if (values.list && group !== 'matches') details(results)
}
console.log(`\n${missed ? `${missed} missed. ` : ''}${((performance.now() - started) / 1000).toFixed(0)} s`)
