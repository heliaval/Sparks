/** Renders every sound in headless Chrome and measures it, then uses the real audio of a page. */
import { afterAll, beforeAll, expect, test } from 'vitest'
import { chromium } from 'playwright-core'
import { openApp, type OpenedApp } from '../../e2e/browser.mts'
import { CHROME } from '../../tools/fake-camera.mts'

let app: OpenedApp
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

beforeAll(async () => {
  app = await openApp()
  // An empty page of the same address, so the app's own sounds do not mix in.
  await app.page.route('**/empty.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,">' }))
  await app.page.goto(`${app.url}empty.html`)
  // Vitest rewrites import() inside page.evaluate, so the modules come in through a script tag.
  const from = (path: string) => `...await import('${path}.ts')`
  const parts = ['mixer', 'recipes', 'crowd', 'examples', 'scenes', 'index'].map((file) => from(`/src/audio/${file}`))
  await app.page.addScriptTag({ type: 'module', content: `window.audio = { ${[...parts, from('/tests/audio/measure')]} }` })
  await app.page.waitForFunction('window.audio')
})
afterAll(() => app.close())

type Audio = typeof import('../../src/audio/mixer') &
  typeof import('../../src/audio/recipes') &
  typeof import('../../src/audio/crowd') &
  typeof import('../../src/audio/examples') &
  typeof import('../../src/audio/scenes') &
  typeof import('../../src/audio') &
  typeof import('./measure.ts')

const show = (rows: object[]) =>
  console.table(rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === 'number' ? +value.toFixed(2) : value]))))

/** Quieter on purpose: it repeats all day on the idle screen. */
const SOFT = ['eyeBlinked']

test('every sound is loud enough, short, in place, and never clips', async () => {
  const results = await app.page.evaluate(async () => {
    const { createMixer, recipeFor, lengthOf, EVERY_SOUND, render, numbers, power } = (window as unknown as { audio: Audio }).audio
    const results = []
    for (const [name, sound] of Object.entries(EVERY_SOUND)) {
      const recipe = recipeFor(sound)
      const play = { seconds: 0.02, events: [{ at: 0, sound }], embers: () => [null, null] as [null, null] }
      const result = await render((context) => {
        const mixer = createMixer(context)
        return { play: () => mixer.play(recipe, 0) && 'played', voices: mixer.voices }
      }, play, 1.6)
      const [left, right] = result.channels.map((channel) => power([channel], 0, 0.08))
      const first = result.channels.map((channel) => Math.abs(channel.find((sample) => sample !== 0) ?? 0))
      const { peak, loudest, low, ends, bent } = numbers(result, 1)
      results.push({ name, rank: recipe.rank, planned: lengthOf(recipe.tones), peak, loudest, low, ends, bent, first: Math.max(...first), balance: (left! - right!) / (left! + right!) })
    }
    return results
  })
  show(results)
  expect(results.length).toBe(37)
  for (const { name, rank, planned, peak, loudest, low, ends, first } of results) {
    expect(peak, `${name} peak`).toBeLessThanOrEqual(0.901)
    expect(ends, `${name} length`).toBeLessThan(planned + 0.05)
    expect(first, `${name} starts without a click`).toBeLessThan(0.02)
    expect(low, `${name} share below 200 Hz`).toBeLessThan(5)
    if (!SOFT.includes(name)) expect(loudest, `${name} loudness`).toBeGreaterThan(rank === 1 ? -23 : -21)
  }
  const balance = Object.fromEntries(results.map((row) => [row.name, row.balance]))
  expect(balance['sparkThrownLeft']).toBeGreaterThan(0.5)
  expect(balance['sparkThrownRight']).toBeLessThan(-0.5)
  expect(balance['crownHit'], 'points leave the leader on the right').toBeLessThan(-0.5)
})

test('both players are equally loud, and differ in one speaker too', async () => {
  const rows = await app.page.evaluate(async () => {
    const { createMixer, recipeFor, render, loudest, RATE } = (window as unknown as { audio: Audio }).audio
    /** How much of one pitch is in a stretch of sound. */
    const amount = (samples: Float32Array, pitch: number) => {
      let sine = 0
      let cosine = 0
      samples.forEach((sample, i) => {
        sine += sample * Math.sin((2 * Math.PI * pitch * i) / RATE)
        cosine += sample * Math.cos((2 * Math.PI * pitch * i) / RATE)
      })
      return Math.hypot(sine, cosine)
    }
    const rows = []
    for (const type of ['sparkScored', 'emberCaught', 'emberGrown', 'sparkThrown', 'throwBlocked'] as const) {
      const [left, right] = await Promise.all(([0, 1] as const).map(async (side) => {
        const recipe = recipeFor({ at: 0, x: 0, y: 0, type, side, value: 1 })
        const result = await render((context) => {
          const mixer = createMixer(context)
          return { play: () => mixer.play(recipe, 0), voices: mixer.voices }
        }, { seconds: 0.02, events: [{ at: 0, sound: 'count' }], embers: () => [null, null] }, 0.6)
        const note = result.channels[side]!.slice(RATE * 0.05, RATE * 0.15)
        return { loud: loudest(result.high), odd: amount(note, recipe.tones[0]!.from * 3) / amount(note, recipe.tones[0]!.from * 2) }
      }))
      rows.push({ type, left: left!.loud, right: right!.loud, leftOdd: left!.odd, rightOdd: right!.odd })
    }
    return rows
  })
  show(rows)
  for (const { type, left, right } of rows) expect(Math.abs(left - right), type).toBeLessThan(2.5)
  // Third against second overtone, in one plain note.
  const note = rows.find((row) => row.type === 'emberGrown')!
  expect(note.leftOdd).toBeLessThan(0.3)
  expect(note.rightOdd).toBeGreaterThan(3)
})

test('a sound that is taken away ends without a click', async () => {
  const { steps, cut } = await app.page.evaluate(async () => {
    const { createMixer, DETAIL_VOICES, RATE } = (window as unknown as { audio: Audio }).audio
    const context = new OfflineAudioContext(1, RATE, RATE)
    const mixer = createMixer(context)
    const long = (key: string, gain: number) => ({
      ...{ key, gain, gap: 0, rank: 1 as const, more: [], pan: [0, 0] as const, holds: 0, waits: false },
      tones: [{ wave: 'sine' as const, from: 500, to: 500, bend: 1, at: 0, length: 8, gain, attack: 0.01 }],
    })
    for (let i = 0; i < DETAIL_VOICES; i++) mixer.play(long(`${i}`, i === 0 ? 0.5 : 1e-5), i / 1000)
    // The sixth detail takes the place of the first, the only one that can be heard.
    mixer.play(long('new', 1e-5), 0.5)
    const samples = (await context.startRendering()).getChannelData(0)
    /** The sharpest corner in the signal between two moments. */
    const sharpest = (from: number, to: number, signal: Float32Array) => {
      let most = 0
      for (let i = from * RATE; i < to * RATE; i++) most = Math.max(most, Math.abs(signal[i + 1]! - 2 * signal[i]! + signal[i - 1]!))
      return most
    }
    const hard = samples.slice()
    hard.fill(0, 0.4501 * RATE)
    return {
      steps: { before: sharpest(0.4, 0.45, samples), during: sharpest(0.49, 0.65, samples), left: samples.slice(0.65 * RATE).reduce((most, sample) => Math.max(most, Math.abs(sample)), 0) },
      // The same signal cut with scissors, to prove that this would find a click.
      cut: sharpest(0.44, 0.46, hard),
    }
  })
  console.log({ ...steps, cut })
  expect(cut).toBeGreaterThan(steps.before * 10)
  expect(steps.during).toBeLessThan(steps.before * 1.5)
  expect(steps.left).toBeLessThan(0.001)
})

test('from 1 to 200 sparks a second: no clipping, no pile, nothing stuck', async () => {
  const rows = await app.page.evaluate(async () => {
    const { createMixer, createCrowd, humFor, render, numbers, shower, SCENES, EVERY_SOUND } = (window as unknown as { audio: Audio }).audio
    const none = () => [null, null] as [null, null]
    const cases = {
      ...Object.fromEntries([1, 5, 20, 60, 200].map((rate) => [`${rate} a second`, shower(rate, 10)])),
      'every sound at once': { seconds: 3, events: Object.values(EVERY_SOUND).map((sound) => ({ at: 0, sound })), embers: none },
      '200 goals at once': { seconds: 3, events: Array.from({ length: 200 }, (_, i) => ({ at: 0, sound: { at: 0, x: 0, y: 0, type: 'sparkScored' as const, side: i % 2 ? (1 as const) : (0 as const), value: 1 } })), embers: none },
      ...SCENES,
    }
    const rows = []
    for (const [name, scene] of Object.entries(cases)) {
      const result = await render((context) => {
        const mixer = createMixer(context)
        return {
          play: createCrowd(mixer).play,
          voices: mixer.voices,
          update: (embers, time, now) => {
            for (const side of [0, 1] as const) mixer.hum(side, embers[side] && humFor(side, embers[side], time), now)
          },
        }
      }, scene)
      rows.push({ name, seconds: scene.seconds, ...numbers(result, Math.min(10, scene.seconds)) })
    }
    return rows
  })
  show(rows)
  for (const { name, seconds, peak, bent, broken, low, mostVoices, ends } of rows) {
    expect(broken, name).toBe(0)
    expect(peak, name).toBeLessThanOrEqual(0.901)
    expect(bent, `${name}: percent in the limiter's bend`).toBeLessThan(0.3)
    expect(low, `${name}: percent below 200 Hz`).toBeLessThan(1)
    expect(mostVoices, name).toBeLessThanOrEqual(8)
    expect(ends, name).toBeLessThan(seconds + 1.7)
  }
  const average = (name: string) => rows.find((row) => row.name === name)!.average
  // Ten times as many sparks are not louder, and not weaker either.
  expect(Math.abs(average('200 a second') - average('20 a second'))).toBeLessThan(3)
  expect(Math.abs(average('200 a second') - average('60 a second'))).toBeLessThan(2)
})

test('what matters is louder than any crowd', async () => {
  const rows = await app.page.evaluate(async () => {
    const { createMixer, createCrowd, render, power, db, shower, EVERY_SOUND } = (window as unknown as { audio: Audio }).audio
    const names = ['sparkScoredBig', 'emberGrownTo5', 'emberBurned', 'emberKnocked', 'crownGained', 'crownHit', 'bombDropped', 'bombTicked', 'bombTickedLast', 'bombKnocked', 'bombCrossed', 'bombBurst', 'roundEnded', 'count'] as const
    const rows: { name: string; [rate: string]: number | string }[] = names.map((name) => ({ name }))
    for (const rate of [20, 60, 200]) {
      const crowd = shower(rate, names.length + 1, 9)
      const important = new Set(names.map((name) => EVERY_SOUND[name]!))
      const events = [...crowd.events, ...names.map((name, i) => ({ at: 1 + i, sound: EVERY_SOUND[name]! }))].sort((a, b) => a.at - b.at)
      // The same mix twice: once with the crowd made silent, once with the important sounds made silent.
      const stem = (keep: 'crowd' | 'important') =>
        render((context) => {
          const mixer = createMixer(context)
          let size = 1
          const scaled = <T extends { gain: number }>(tones: readonly T[], by: number) => tones.map((tone) => ({ ...tone, gain: tone.gain * by }))
          const crowd = createCrowd({
            ...mixer,
            play: (recipe, now, gain) => {
              const by = size
              const voice = mixer.play({ ...recipe, tones: scaled(recipe.tones, by) }, now, gain)
              return voice && { add: (tones, at) => voice.add(scaled(tones, by), at) }
            },
          })
          return {
            play: (sound, now) => {
              size = (keep === 'important') === important.has(sound) ? 1 : 1e-5
              return crowd.play(sound, now)
            },
            voices: mixer.voices,
          }
        }, { ...crowd, events })
      const [crowded, clear] = await Promise.all([stem('crowd'), stem('important')])
      names.forEach((name, i) => {
        const [from, to] = [1 + i, 1 + i + (name.startsWith('bombTicked') ? 0.06 : 0.15)]
        rows[i]![`above ${rate}/s`] = db(power(clear.high, from, to)) - db(power(crowded.high, from, to))
      })
    }
    return rows
  })
  show(rows)
  for (const { name, ...rates } of rows) for (const [rate, above] of Object.entries(rates)) expect(above, `${name} ${rate}, in dB`).toBeGreaterThan(2)
})

test('200 sparks a second in real time cost little and leave nothing connected', async () => {
  const result = await app.page.evaluate(async () => {
    const { createMixer, createCrowd, shower } = (window as unknown as { audio: Audio }).audio
    const context = new AudioContext()
    await context.resume()
    const open = new Set<AudioNode>()
    const make = context.createStereoPanner.bind(context)
    context.createStereoPanner = () => {
      const panner = make()
      const disconnect = panner.disconnect.bind(panner) as () => void
      panner.disconnect = () => {
        open.delete(panner)
        disconnect()
      }
      open.add(panner)
      return panner
    }
    const crowd = createCrowd(createMixer(context))
    const { events } = shower(200, 6)
    const start = context.currentTime
    let next = 0
    let busy = 0
    let slowest = 0
    let most = 0
    while (next < events.length) {
      await new Promise((done) => setTimeout(done, 8))
      const now = context.currentTime
      const before = performance.now()
      while (next < events.length && events[next]!.at <= now - start) crowd.play(events[next++]!.sound, now)
      const spent = performance.now() - before
      busy += spent
      slowest = Math.max(slowest, spent)
      most = Math.max(most, open.size)
    }
    await new Promise((done) => setTimeout(done, 1000))
    const left = open.size
    await context.close()
    return { sounds: events.length, msPerSecond: busy / 6, slowest, most, left }
  })
  console.log(result)
  expect(result.msPerSecond).toBeLessThan(15)
  expect(result.most).toBeLessThan(20)
  expect(result.left).toBe(0)
})

test('in real time every sound keeps its soft start', async () => {
  const rows = await app.page.evaluate(async () => {
    const { createSounds, EVERY_SOUND } = (window as unknown as { audio: Audio }).audio
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
    const module = URL.createObjectURL(
      new Blob(["registerProcessor('tap', class extends AudioWorkletProcessor { process([input]) { this.port.postMessage(input[0]?.slice()); return true } })"], { type: 'text/javascript' }),
    )
    const Real = window.AudioContext
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode
    let last!: AudioNode
    const remember = (node: AudioNode) => void (last = node)
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) remember(this)
      return connect.call(this, to)
    } as typeof AudioNode.prototype.connect

    /** Starts the app's sounds and taps what goes to the speakers. `early` plans 10 ms in the past, as a check of this test. */
    const open = async (name: string, early: boolean) => {
      if (early) window.AudioContext = class extends Real { override get baseLatency() { return -0.015 } }
      const sounds = createSounds()
      sounds.unlock()
      // On a very busy computer a slow start is replaced by a new one, so the one that runs counts.
      while (last.context.state !== 'running') await wait(20)
      window.AudioContext = Real
      const end = last
      const context = end.context as AudioContext
      await context.audioWorklet.addModule(module)
      const tap = new AudioWorkletNode(context, 'tap', { channelCount: 1, channelCountMode: 'explicit' })
      connect.call(end, tap)
      connect.call(tap, context.destination)
      const heard: Float32Array[] = []
      // Starting the audio takes a while on a busy computer. The first block says that it runs.
      await new Promise<void>((ready) => {
        tap.port.onmessage = ({ data }: MessageEvent<Float32Array | undefined>) => {
          ready()
          if (data) heard.push(data)
        }
      })
      return { name, early, sounds, take: () => heard.splice(0) }
    }

    /** Plays a sound again and again, and looks at the first sample of each. */
    const listen = async ({ name, early, sounds, take }: Awaited<ReturnType<typeof open>>) => {
      const firsts: number[] = []
      for (let i = 0; i < 25; i++) {
        await wait(430 + ((i * 3.7) % 17))
        take()
        sounds.play(EVERY_SOUND[name]!)
        await wait(120)
        firsts.push(Math.abs(take().flatMap((block) => [...block]).find((sample) => Math.abs(sample) > 1e-7) ?? NaN))
      }
      // Muted, so nothing of it goes on in the next test.
      sounds.setMuted(true)
      return { name: early ? `${name}, 10 ms too late` : name, plays: firsts.filter(Number.isFinite).length, jumps: firsts.filter((first) => first > 0.02).length, largest: Math.max(...firsts) }
    }
    const names = ['sparkScored', 'bombTicked', 'count', 'emberCaught']
    const taps: Awaited<ReturnType<typeof open>>[] = []
    for (const name of names) taps.push(await open(name, false))
    for (const name of names.slice(0, 2)) taps.push(await open(name, true))
    const rows = await Promise.all(taps.map(listen))
    localStorage.clear()
    AudioNode.prototype.connect = connect as typeof AudioNode.prototype.connect
    return rows
  })
  console.table(rows)
  for (const { name, plays, jumps } of rows.slice(0, 4)) {
    expect(plays, name).toBe(25)
    expect(jumps, `${name}: starts with a jump`).toBe(0)
  }
  // Proves that the test hears a lost start.
  for (const { name, jumps } of rows.slice(4)) expect(jumps, name).toBeGreaterThan(5)
})

test('the booth, where nobody clicks: sound comes back after sleep and after a closed device', async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage()
    const said: string[] = []
    page.on('console', (message) => said.push(message.text()))
    // evaluate() counts as a click, so a script of the page itself does everything and tells it to the console.
    await page.route('**/booth-test.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><link rel="icon" href="data:,"><script>(async () => {
          const made = []
          window.AudioContext = class extends AudioContext { constructor(options) { super(options); made.push(this) } }
          const { createSounds } = await import('/src/audio/index.ts')
          const sounds = createSounds()
          sounds.unlock()
          const runs = async (name, first) => {
            const from = performance.now()
            while (made.length < first || made.at(-1).state !== 'running') {
              if (performance.now() - from > 8000) return console.log(name + ': no, ' + made.map((context) => context.state))
              await new Promise((done) => setTimeout(done, 50))
            }
            console.log(name + ': yes')
            await new Promise((done) => setTimeout(done, 1200))
          }
          await runs('at load', 1)
          await made.at(-1).suspend()
          await runs('after sleep', 1)
          const before = made.length
          await made.at(-1).close()
          await runs('after a closed device', before + 1)
          console.log('clicked: ' + navigator.userActivation.hasBeenActive)
        })()</script>`,
      }),
    )
    await page.goto(`${app.url}booth-test.html`)
    await expect.poll(() => said.filter((line) => line.startsWith('clicked')), { timeout: 30_000 }).toHaveLength(1)
    expect(said.filter((line) => /^(at load|after|clicked)/.test(line))).toEqual(['at load: yes', 'after sleep: yes', 'after a closed device: yes', 'clicked: false'])
  } finally {
    await browser.close()
  }
})

test('a real page: silent until a click, then sound, mute, and recovery after sleep and a closed device', async () => {
  const { page } = app
  await page.evaluate(async () => {
    const Real = window.AudioContext
    const made: { context: AudioContext; meter: AnalyserNode }[] = []
    window.AudioContext = class extends Real {
      constructor(options?: AudioContextOptions) {
        super(options)
        const meter = this.createAnalyser()
        meter.fftSize = 32768
        made.push({ context: this, meter })
      }
    }
    // Everything sent to the speakers is measured on the way.
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      const meter = made.find(({ context }) => context.destination === to)?.meter
      if (meter && this !== meter) connect.call(this, meter)
      return connect.call(this, to)
    } as typeof AudioNode.prototype.connect
    const { createSounds } = (window as unknown as { audio: Audio }).audio
    const sounds = createSounds()
    addEventListener('click', () => sounds.unlock())
    Object.assign(window, { sounds, made })
  })
  const state = () =>
    page.evaluate(() => {
      const { made } = window as unknown as { made: { context: AudioContext; meter: AnalyserNode }[] }
      const newest = made.at(-1)
      if (!newest) return { count: 0, state: 'none', peak: 0 }
      const samples = new Float32Array(newest.meter.fftSize)
      newest.meter.getFloatTimeDomainData(samples)
      return { count: made.length, state: newest.context.state, peak: samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0) }
    })
  const play = () => page.evaluate(() => (window as unknown as { sounds: import('../../src/contracts').Sounds }).sounds.play('start'))
  await play()
  expect((await state()).count).toBe(0)

  await page.mouse.click(300, 300)
  await expect.poll(async () => (await state()).state).toBe('running')
  await wait(900)
  expect((await state()).peak).toBe(0)
  await play()
  await wait(300)
  expect((await state()).peak).toBeGreaterThan(0.1)

  await page.evaluate(() => (window as unknown as { made: { context: AudioContext }[] }).made.at(-1)!.context.suspend())
  await expect.poll(async () => (await state()).state, { timeout: 5000 }).toBe('running')
  // Resumed, or replaced when that takes too long.
  const { count } = await state()

  await page.evaluate(() => (window as unknown as { made: { context: AudioContext }[] }).made.at(-1)!.context.close())
  await expect.poll(async () => (await state()).count, { timeout: 8000 }).toBe(count + 1)
  await expect.poll(async () => (await state()).state).toBe('running')
  await play()
  await wait(300)
  expect((await state()).peak).toBeGreaterThan(0.1)

  await page.evaluate(() => (window as unknown as { sounds: import('../../src/contracts').Sounds }).sounds.setMuted(true))
  await wait(900)
  await play()
  await wait(200)
  expect((await state()).peak).toBeLessThan(0.001)
  expect(await page.evaluate(() => localStorage.getItem('spark-catchers:muted'))).toBe('1')
  expect(app.errors).toEqual([])
  expect(app.outside).toEqual([])
})
