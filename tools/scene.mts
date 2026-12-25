/**
 * A simulated webcam picture: a textured room that people step into, move about in and leave.
 * Runs in a browser and draws on any 2D canvas. The clip generator uses it, and so can a page in a test.
 */

export interface SceneOptions {
  /** How many people come in to play. 0 leaves the room to the `cast`. */
  people: 0 | 1 | 2
  /** Where a single person stands, as seen on the mirrored stage. */
  place: 'left' | 'middle' | 'right'
  /** Sitting close to the camera: larger, only head, shoulders and arms in view. */
  seated: boolean
  /** The side that leaves halfway through the play time and stays away, or null. */
  leaver: 'left' | 'right' | null
  /** Seconds of empty room at the start. */
  empty: number
  /** Seconds between everyone having arrived and everyone leaving. */
  play: number
  /** Passersby and people who do something on their own times. */
  cast?: Actor[]
}

/** What someone does with the arms. The first four are the hands-up gesture, the others are not. */
export type Act = 'both' | 'one' | 'bothCup' | 'oneCup' | 'wave' | 'highWave' | 'waveBoth' | 'stretch' | 'handsOnHead' | 'scratch' | 'phone' | 'phoneHigh' | 'hips' | 'sweep' | 'child' | 'cheer' | 'still'

export interface Actor {
  /** Middle of the body on the stage when they come in, and stage pixels per second from then on. */
  x: number
  speed?: number
  /** 1 is a player at the booth, 0.35 someone about three times as far away. */
  size: number
  /** Scene seconds between which they exist. */
  from: number
  to: number
  /** What they do, and when it starts and ends. Before and after, the arms hang and swing with the steps. */
  act?: Act
  actFrom?: number
  actTo?: number
  /** Height of the neck on the stage. Usually follows from the size. */
  neck?: number
  /** Where they walk instead: scene seconds and places on the stage. */
  path?: XY[]
  /** What makes the head look larger. */
  wear?: 'hat' | 'hood' | 'hair'
  /** Something put into the room behind everyone at a scene second, and staying. */
  brings?: { from: number; x: number; y: number; width: number; height: number; color: string }
}

export const DEFAULT_SCENE: SceneOptions = { people: 2, place: 'left', seated: false, leaver: null, empty: 8, play: 12 }

const WALK = 1.5
const AFTER = 2

/** When things happen in the scene, in seconds. `left` is null unless someone leaves midway. */
export function sceneTimes({ empty, play, leaver }: SceneOptions) {
  const arrived = empty + WALK
  const leaving = arrived + play
  return { enter: empty, arrived, midwayLeave: leaver ? arrived + play / 2 : null, leaving, gone: leaving + WALK, end: leaving + WALK + AFTER }
}

type XY = [number, number]
const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v))
  return t * t * (3 - 2 * t)
}
const mix = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
/** The same numbers every time, so a scene can be repeated. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return v - Math.floor(v)
}

function layer(width: number, height: number, draw: (c: OffscreenCanvasRenderingContext2D) => void) {
  const canvas = new OffscreenCanvas(width, height)
  draw(canvas.getContext('2d')!)
  return canvas
}

let room: OffscreenCanvas | undefined
let grain: OffscreenCanvas | undefined

const drawRoom = () =>
  layer(1280, 720, (c) => {
    const wall = c.createLinearGradient(0, 0, 1280, 500)
    wall.addColorStop(0, '#a9a596')
    wall.addColorStop(1, '#827f77')
    c.fillStyle = wall
    c.fillRect(0, 0, 1280, 720)
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = chance(i) > 0.5 ? 'rgb(255 255 255 / .06)' : 'rgb(0 0 0 / .06)'
      c.fillRect(chance(i + 0.3) * 1280, chance(i + 0.6) * 720, 6, 6)
    }
    c.fillStyle = '#5a4a3c'
    c.fillRect(0, 610, 1280, 110)
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#64533f' : '#514335'
      c.fillRect(i * 80, 616, 78, 104)
    }
    c.fillStyle = '#6d7f86'
    c.fillRect(60, 90, 190, 520)
    c.fillStyle = '#3c4549'
    c.fillRect(222, 350, 14, 40)
    c.fillStyle = '#d9d2bd'
    c.fillRect(520, 90, 230, 160)
    c.fillStyle = '#7a4538'
    c.fillRect(540, 110, 100, 120)
    c.fillStyle = '#37617a'
    c.fillRect(650, 110, 80, 60)
    c.fillStyle = '#4c3b2e'
    for (const y of [200, 340, 480]) c.fillRect(960, y, 260, 12)
    for (let i = 0; i < 36; i++) {
      const height = 60 + chance(i) * 50
      c.fillStyle = `hsl(${chance(i + 0.2) * 360} 28% ${28 + chance(i + 0.4) * 30}%)`
      c.fillRect(968 + (i % 12) * 20, 200 + Math.floor(i / 12) * 140 - height, 17, height)
    }
  })

const drawGrain = () =>
  layer(512, 512, (c) => {
    const picture = c.createImageData(512, 512)
    for (let i = 0; i < picture.data.length; i += 4) {
      const v = chance(i) * 255
      picture.data.set([v, v, v, 255], i)
    }
    c.putImageData(picture, 0, 0)
  })

/** Where both hands are, measured from the neck: waving, sweeping, holding still, then reaching over the middle, 2 seconds each. `inward` is +1 when the middle of the stage is to the person's right. */
function hands(t: number, inward: number): { inner: XY; outer: XY; lean: number } {
  const wave = Math.sin(t * 5)
  const moves: { inner: XY; outer: XY; lean: number }[] = [
    { inner: [150, -60 + wave * 90], outer: [-150, -60 - wave * 90], lean: 0 },
    { inner: [130 + wave * 70, -20], outer: [-120 + wave * 60, 60], lean: wave * 15 },
    { inner: [185, 30], outer: [-110, 190], lean: 0 },
    { inner: [290, 10 + wave * 30], outer: [-110, 170], lean: 60 },
  ]
  const at = t / 2
  const from = moves[Math.floor(at) % 4]!
  const to = moves[(Math.floor(at) + 1) % 4]!
  const k = smooth(((at % 1) - 0.75) * 4)
  const inner = mix(from.inner, to.inner, k)
  const outer = mix(from.outer, to.outer, k)
  return { inner: [inner[0] * inward, inner[1]], outer: [outer[0] * inward, outer[1]], lean: (from.lean + (to.lean - from.lean) * k) * inward }
}

/** Length of the upper and of the lower arm. */
const BONE = 112

function limb(c: CanvasRenderingContext2D, from: XY, to: XY, bend: number, sleeve: string, skin: string) {
  const bone = BONE
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const reach = Math.hypot(dx, dy) || 1
  const length = Math.min(reach, bone * 2 - 1)
  const hand: XY = [from[0] + (dx / reach) * length, from[1] + (dy / reach) * length]
  const out = Math.sqrt(bone * bone - (length * length) / 4) * bend
  const elbow: XY = [(from[0] + hand[0]) / 2 - (dy / reach) * out, (from[1] + hand[1]) / 2 + (dx / reach) * out]
  const piece = (color: string, width: number, a: XY, b: XY) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(...a)
    c.lineTo(...b)
    c.stroke()
  }
  piece(skin, 34, elbow, hand)
  piece(sleeve, 46, from, elbow)
  c.fillStyle = skin
  c.beginPath()
  c.arc(...hand, 25, 0, 7)
  c.fill()
}

function drawPerson(c: CanvasRenderingContext2D, x: number, t: number, inward: number, scale: number, walking: number, colors: Colors) {
  const move = hands(t, inward)
  const rest = { inner: [70 * inward, 210] as XY, outer: [-70 * inward, 210] as XY }
  const inner = mix(move.inner, rest.inner, walking)
  const outer = mix(move.outer, rest.outer, walking)
  const lean = move.lean * (1 - walking)
  c.save()
  c.translate(x + Math.sin(t * 0.9) * 4, 300 + Math.abs(Math.sin(t * 6)) * -10 * walking + Math.sin(t * 1.7) * 2)
  c.scale(scale, scale)
  drawBody(c, inner, outer, inward, lean, colors)
  c.restore()
}

type Colors = Record<'shirt' | 'skin' | 'hair' | 'legs', string>

/** A person around the neck at 0, 0. */
function drawBody(c: CanvasRenderingContext2D, inner: XY, outer: XY, inward: number, lean: number, colors: Colors, bends = [1, 1]) {
  c.lineCap = 'round'
  c.fillStyle = colors.legs
  c.fillRect(-62 + lean * 0.4, 250, 56, 400)
  c.fillRect(6 + lean * 0.4, 250, 56, 400)
  c.beginPath()
  c.roundRect(-78 + lean * 0.5, -5, 156, 280, 44)
  c.fillStyle = colors.shirt
  c.fill()
  c.fillStyle = colors.skin
  c.fillRect(-20 + lean, -40, 40, 60)
  c.beginPath()
  c.ellipse(lean * 1.1, -78, 44, 54, 0, 0, 7)
  c.fill()
  c.fillStyle = colors.hair
  c.beginPath()
  c.ellipse(lean * 1.1, -98, 48, 42, 0, Math.PI, 0)
  c.fill()
  const shoulder = 62 * inward
  limb(c, [-shoulder + lean * 0.7, 28], outer, -inward * bends[0]!, colors.shirt, colors.skin)
  limb(c, [shoulder + lean * 0.7, 28], inner, inward * bends[1]!, colors.shirt, colors.skin)
}

/* ---------- The cast ---------- */

const REST: [XY, XY] = [
  [-88, 232],
  [88, 232],
]
/** Where the left and the right hand are, measured from the neck. */
function handsOf(act: Act, t: number): [XY, XY] {
  const swing = Math.sin(t * 2 * Math.PI * 1.4)
  switch (act) {
    case 'both':
    case 'bothCup':
      return [[-140, -172], [140, -172]]
    case 'one':
    case 'oneCup':
      return [REST[0], [118, -186]]
    case 'wave':
      return [REST[0], [140 + swing * 45, -80]]
    case 'highWave':
      return [REST[0], [110 + swing * 50, -175]]
    case 'waveBoth':
      return [[-135 + swing * 55, -165], [135 + swing * 55, -165]]
    case 'stretch':
      return [[-14, -180], [14, -180]]
    case 'handsOnHead':
      return [[-25, -118], [25, -118]]
    case 'scratch':
      return [REST[0], [30 + swing * 5, -128 + swing * 6]]
    case 'phone':
      return [[-22, -70], [22, -70]]
    case 'phoneHigh':
      return [[-22, -150], [22, -150]]
    case 'hips':
      return [[-78, 170], [78, 170]]
    case 'sweep':
      return [[-150 - swing * 20, 20 + swing * 120], [150 + swing * 20, 20 - swing * 120]]
    case 'child':
      return [[-48, -20], [48, -20]]
    case 'cheer':
      return [[-130, -165 + swing * 30], [130, -165 + swing * 30]]
    case 'still':
      return REST
  }
}

function along(path: XY[], seconds: number): number {
  const next = path.findIndex(([at]) => at > seconds)
  if (next < 1) return path[next ? path.length - 1 : 0]![1]
  const [[t0, x0], [t1, x1]] = [path[next - 1]!, path[next]!]
  return x0 + ((x1 - x0) * (seconds - t0)) / (t1 - t0)
}

/** Everything about one of the cast at one moment, on the stage. Null when they are not there. */
export function actorAt(actor: Actor, seconds: number) {
  const { x, speed = 0, size, from, to, act = 'still', actFrom = from, actTo = to } = actor
  if (seconds < from || seconds >= to) return null
  const strength = Math.min(smooth((seconds - actFrom) / 0.45), smooth((actTo - seconds) / 0.45))
  const step = speed ? Math.sin(seconds * 9) : 0
  const walk: [XY, XY] = [
    [REST[0][0] + step * 45, 225],
    [REST[1][0] + step * 45, 225],
  ]
  const target = handsOf(act, seconds - actFrom)
  const hands = [0, 1].map((k) => {
    // Up in front of the body and out, not through it
    const place = mix(walk[k]!, target[k]!, strength)
    place[0] += Math.sin(strength * Math.PI) * (k ? 90 : -90) * (target[k]![1] < 0 ? 1 : 0)
    const shoulder: XY = [k ? 62 : -62, 28]
    const [dx, dy] = [place[0] - shoulder[0], place[1] - shoulder[1]]
    const cut = Math.min(1, (BONE * 2 - 1) / Math.hypot(dx, dy))
    return [shoulder[0] + dx * cut, shoulder[1] + dy * cut] as XY
  }) as [XY, XY]
  const middle: XY = [actor.path ? along(actor.path, seconds) : x + speed * (seconds - from), (actor.neck ?? 230 + 70 * size) - Math.abs(step) * 8 * size]
  const place = ([px, py]: XY): XY => [middle[0] + px * size, middle[1] + py * size]
  return {
    act: strength > 0 ? act : null,
    wear: actor.wear,
    strength,
    middle,
    size,
    local: hands,
    hands: hands.map(place) as [XY, XY],
    shoulders: [place([-62, 28]), place([62, 28])] as [XY, XY],
    head: { x: middle[0], y: middle[1] - 82 * size, r: 50 * size },
  }
}

const act = (x: number, act: Act, size = 1, more: Partial<Actor> = {}): Actor => ({ x, size, act, from: 1, to: 6.5, actFrom: 2, actTo: 5, ...more })
/** Ready casts for clips and tests. In all of them the room is empty for a second, and arms are up from second 2 to 5. */
export const CASTS = {
  passersby: [
    { x: -80, speed: 330, size: 0.9, from: 1, to: 6 },
    { x: 1330, speed: -150, size: 0.5, from: 1, to: 11 },
  ],
  crossing: [
    { x: 100, speed: 300, size: 0.8, from: 1, to: 6 },
    { x: 1180, speed: -300, size: 0.8, from: 1, to: 6 },
  ],
  distances: [
    { x: 200, size: 1, from: 1, to: 6.5 },
    { x: 520, size: 0.7, from: 1, to: 6.5 },
    { x: 800, size: 0.5, from: 1, to: 6.5 },
    { x: 1040, size: 0.35, from: 1, to: 6.5 },
  ],
  handsUp: [act(400, 'both'), act(900, 'one')],
  handsUpCups: [act(400, 'oneCup'), act(900, 'bothCup')],
  handsUpFar: [act(400, 'both', 0.5), act(900, 'one', 0.5)],
  handsUpSeated: [act(640, 'both', 1.5, { neck: 360 })],
  handUpSeated: [act(400, 'one', 1.5, { neck: 360 })],
  waving: [act(330, 'wave'), act(950, 'highWave')],
  wavingBoth: [act(330, 'waveBoth'), act(950, 'handsOnHead')],
  stretching: [act(330, 'stretch'), act(950, 'scratch')],
  phones: [act(330, 'phone'), act(950, 'phoneHigh')],
  child: [act(330, 'child'), act(950, 'hips')],
  handsUpWalking: [
    { x: 0, speed: 330, size: 0.9, from: 1, to: 6, act: 'both', actFrom: 1, actTo: 6 },
    { x: 1330, speed: -200, size: 0.6, from: 1, to: 6, act: 'one', actFrom: 1, actTo: 6 },
  ],
  // The four behind come first, the player steps up later
  steppingUp: [...[130, 420, 860, 1150].map((x) => act(x, 'still', 0.4, { to: 9 })), act(640, 'one', 1, { from: 2, to: 9, actFrom: 3, actTo: 6 })],
  crowdBehind: [act(640, 'both'), act(480, 'still', 0.6), act(830, 'still', 0.6), act(660, 'still', 0.55)],
  crowdBehindOne: [act(640, 'one'), act(480, 'still', 0.6), act(860, 'still', 0.6)],
  rowBehind: [act(640, 'both'), ...[400, 520, 700, 800, 900, 1000].map((x, k) => act(x, 'still', k % 2 ? 0.45 : 0.5))],
  friends: [act(550, 'both'), act(730, 'still')],
  friendsOne: [act(540, 'still'), act(740, 'one')],
  meeting: [300, 980].map((x, k) => act(x, 'still', 0.9, { to: 9, path: [[1, x], [1.8, x], [2.6, k ? 725 : 555], [4.8, k ? 725 : 555], [5.8, x]] })),
  fourUp: [160, 480, 800, 1120].map((x) => act(x, 'both', 0.7)),
  hatAndHood: [act(330, 'one', 1, { wear: 'hat' }), act(950, 'one', 1, { wear: 'hood' })],
  hairAndHat: [act(330, 'one', 1, { wear: 'hair' }), act(950, 'both', 1, { wear: 'hat' })],
  tall: [act(330, 'both', 1, { neck: 130 }), act(900, 'both', 1, { neck: 75 })],
  banner: [act(330, 'one', 1, { to: 9, actFrom: 5.5, actTo: 8.5, brings: { from: 1.2, x: 470, y: 150, width: 130, height: 570, color: '#2030a0' } })],
  cheering: [act(330, 'cheer'), act(950, 'cheer', 0.7)],
  sweeping: [act(300, 'sweep'), act(850, 'sweep', 0.7)],
} satisfies Record<string, Actor[]>
export type CastName = keyof typeof CASTS

const CAST_CLOTHES: Colors[] = [
  { shirt: '#2d5a45', skin: '#b67c5a', hair: '#1c1512', legs: '#2a2d36' },
  { shirt: '#e2ddd2', skin: '#6e4630', hair: '#0f0c0b', legs: '#3b4a63' },
  { shirt: '#a33a2a', skin: '#d9a685', hair: '#6b4a2a', legs: '#1f2126' },
  { shirt: '#33425e', skin: '#c48f6e', hair: '#3a3330', legs: '#5c5346' },
]
/** Colors of the cast in the `truth` picture, in their order. */
export const CAST_TRUTH = ['#f00', '#00f', '#0f0', '#ff0'] as const

function drawActor(c: CanvasRenderingContext2D, actor: Actor, seconds: number, colors: Colors) {
  const now = actorAt(actor, seconds)
  if (!now) return
  const plain = colors.shirt === colors.skin
  if (!plain) {
    // Drawn on its own layer first, so light and folds fall only on the person
    const { width, height } = c.canvas
    if (person?.width !== width || person.height !== height) person = new OffscreenCanvas(width, height)
    const own = person.getContext('2d')!
    own.setTransform(c.getTransform())
    own.clearRect(0, 0, 1280, 720)
    paintActor(own as unknown as CanvasRenderingContext2D, now, colors, seconds, plain)
    shade(own as unknown as CanvasRenderingContext2D, now.middle, now.size)
    c.save()
    c.resetTransform()
    c.drawImage(person, 0, 0)
    c.restore()
  } else paintActor(c, now, colors, seconds, plain)
}
let person: OffscreenCanvas | undefined

/** Light from the upper left, folds in the clothes, eyes and mouth. The model was made for photos and loses flat shapes. */
function shade(c: CanvasRenderingContext2D, [x, y]: XY, size: number) {
  c.save()
  c.globalCompositeOperation = 'source-atop'
  c.translate(x, y)
  c.scale(size, size)
  const light = c.createLinearGradient(-110, -150, 130, 120)
  light.addColorStop(0, 'rgb(255 250 235 / .2)')
  light.addColorStop(0.5, 'rgb(128 128 128 / 0)')
  light.addColorStop(1, 'rgb(0 0 10 / .32)')
  c.fillStyle = light
  c.fillRect(-300, -500, 600, 1200)
  c.lineCap = 'round'
  for (let i = 0; i < 26; i++) {
    c.strokeStyle = i % 2 ? 'rgb(0 0 0 / .13)' : 'rgb(255 255 255 / .1)'
    c.lineWidth = 5 + chance(i) * 9
    c.beginPath()
    const [fx, fy] = [-70 + chance(i + 0.2) * 140, 20 + chance(i + 0.4) * 520]
    c.moveTo(fx, fy)
    c.quadraticCurveTo(fx + 20, fy + 20, fx + (chance(i + 0.6) - 0.5) * 70, fy + 30 + chance(i + 0.8) * 50)
    c.stroke()
  }
  c.fillStyle = 'rgb(20 10 8 / .75)'
  for (const eye of [-16, 16]) {
    c.fillRect(eye - 8, -92, 16, 3)
    c.beginPath()
    c.ellipse(eye, -82, 6, 4, 0, 0, 7)
    c.fill()
  }
  c.fillStyle = 'rgb(60 20 10 / .3)'
  c.fillRect(-4, -80, 9, 20)
  c.fillStyle = 'rgb(120 40 40 / .7)'
  c.fillRect(-13, -51, 26, 5)
  c.fillStyle = 'rgb(0 0 0 / .28)'
  c.fillRect(-22, -30, 44, 16)
  c.restore()
}

function paintActor(c: CanvasRenderingContext2D, now: NonNullable<ReturnType<typeof actorAt>>, colors: Colors, seconds: number, plain: boolean) {
  const [left, right] = now.local
  c.save()
  c.translate(...now.middle)
  c.scale(now.size, now.size)
  c.lineCap = 'round'
  // Elbows point outward, hands down or up
  const wear = (color: string, ...pieces: [x: number, y: number, width: number, height: number, r: number][]) => {
    c.fillStyle = plain ? colors.shirt : color
    for (const [x, y, width, height, r] of pieces) {
      c.beginPath()
      c.roundRect(x, y, width, height, r)
      c.fill()
    }
  }
  if (now.wear === 'hair') wear(colors.hair, [-60, -150, 120, 225, 58])
  drawBody(c, right, left, 1, 0, colors, [left[1] < 28 ? 1 : -1, right[1] < 28 ? 1 : -1])
  if (now.wear === 'hair') wear(colors.hair, [-58, -85, 24, 150, 10], [34, -85, 24, 150, 10])
  if (now.wear === 'hat') wear('#202020', [-86, -122, 172, 28, 14], [-46, -160, 92, 55, 16])
  if (now.wear === 'hood') {
    wear(colors.shirt, [-66, -158, 132, 152, 64], [-70, -50, 140, 80, 30])
    wear(colors.skin, [-36, -120, 72, 88, 36])
  }
  const thing = (color: string, x: number, y: number, width: number, height: number) => {
    c.fillStyle = plain ? colors.shirt : color
    c.fillRect(x, y, width, height)
  }
  if (now.act === 'bothCup' || now.act === 'oneCup') thing('#e8e6e0', right[0] - 20, right[1] - 62, 40, 62)
  if (now.act === 'phone' || now.act === 'phoneHigh') thing('#15161a', -48, left[1] - 28, 96, 50)
  if (now.act === 'child') {
    // Sits on the shoulders, legs down the chest, arms up now and then
    const wave = Math.sin(seconds * 3) * 40
    c.translate(0, -160)
    c.scale(0.62, 0.62)
    const child = plain ? colors : { shirt: '#d0a020', skin: '#d9a685', hair: '#4a3020', legs: '#40506a' }
    c.fillStyle = child.legs
    c.fillRect(-80, 60, 40, 240)
    c.fillRect(40, 60, 40, 240)
    c.beginPath()
    c.roundRect(-60, -160, 120, 230, 36)
    c.fillStyle = child.shirt
    c.fill()
    c.beginPath()
    c.ellipse(0, -225, 58, 66, 0, 0, 7)
    c.fillStyle = child.skin
    c.fill()
    limb(c, [-48, -135], [-150, -60 + wave], 1, child.shirt, child.skin)
    limb(c, [48, -135], [150, -60 - wave], -1, child.shirt, child.skin)
  }
  c.restore()
}

const CLOTHES = [
  { shirt: '#24455f', skin: '#c98d6b', hair: '#2a1c15', legs: '#22252c' },
  { shirt: '#8d2f3c', skin: '#8a5a3e', hair: '#120d0b', legs: '#39414f' },
]

/**
 * Draws the scene at one moment, filling the canvas. Like a camera the picture is not mirrored: the stage's left player is on its right.
 * With `truth`, draws only the people on black, stage left in pure red and stage right in pure blue, to compare outlines with.
 */
export function drawScene(c: CanvasRenderingContext2D, seconds: number, options: SceneOptions, truth = false): void {
  const { width, height } = c.canvas
  const times = sceneTimes(options)
  c.setTransform(-width / 1280, 0, 0, height / 720, width, 0)
  if (truth) {
    c.fillStyle = '#000'
    c.fillRect(0, 0, 1280, 720)
  } else c.drawImage((room ??= drawRoom()), 0, 0)

  if (!truth)
    for (const { brings } of options.cast ?? [])
      if (brings && seconds >= brings.from) {
        c.fillStyle = brings.color
        c.fillRect(brings.x, brings.y, brings.width, brings.height)
      }
  const cast = (options.cast ?? []).map((actor, k) => ({ actor, k })).sort((a, b) => a.actor.size - b.actor.size)
  for (const { actor, k } of cast) {
    const paint = CAST_TRUTH[k % 4]!
    drawActor(c, actor, seconds, truth ? { shirt: paint, skin: paint, hair: paint, legs: paint } : CAST_CLOTHES[k % 4]!)
  }

  const places = options.people === 0 ? [] : options.people === 2 ? (['left', 'right'] as const) : ([options.place] as const)
  for (const place of places) {
    const mark = place === 'middle' ? 640 : place === 'left' ? 400 : 880
    const inward = place === 'right' ? -1 : 1
    const leaves = place === options.leaver ? times.midwayLeave! : times.leaving
    const away = 1 - smooth((seconds - times.enter) / WALK) + smooth((seconds - leaves) / WALK)
    if (away >= 1) continue
    const x = mark + ((place === 'right' ? 1600 : -320) - mark) * away
    const paint = truth ? (place === 'right' ? '#00f' : '#f00') : ''
    const colors = truth ? { shirt: paint, skin: paint, hair: paint, legs: paint } : CLOTHES[place === 'right' ? 1 : 0]!
    drawPerson(c, x, place === 'right' ? seconds + 3 : seconds, inward, options.seated ? 1.5 : 1, smooth(away * 5), colors)
  }
  if (truth) return

  const frame = Math.round(seconds * 30)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.fillStyle = `rgb(255 255 255 / ${0.02 + 0.01 * Math.sin(seconds * 0.7)})`
  c.fillRect(0, 0, width, height)
  c.globalAlpha = 0.06
  grain ??= drawGrain()
  const [ox, oy] = [chance(frame) * -256, chance(frame + 0.5) * -256]
  for (let y = oy; y < height; y += 512) for (let x = ox; x < width; x += 512) c.drawImage(grain, x, y)
  c.globalAlpha = 1
}
