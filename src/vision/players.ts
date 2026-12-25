/** Turns one picture of "where is a body" into one outline per person that keeps its owner: two players in a round, everyone in the home view. */
import { GRID, MOST_PEOPLE, SIDES, otherSide, type Landmark, type Mask, type Outline, type PerSide, type Person, type Side } from '../contracts'
import type { Mode } from './messages'
import { Figure } from './outline'
import type { Spotted } from './people'
import { Raise, share } from './raise'

const { width: W, height: H, length: N, cell: CELL } = GRID
const MIDDLE = W / 2

/** Half the width of the smallest torso that counts as a player, in cells. */
const SMALLEST = 5
/** Someone with a torso under this share of a player's is further away and only walking by. */
const FURTHER = 0.55
/** The same for the home view, where people far away count too. */
const SMALLEST_FAR = 2
/** In the home view a shape this much smaller right beside a person may be an arm cut off from its body. It must show a head with shoulders for some seconds. */
const HAND = 0.5
/** The same for a very small one, such as pieces of somebody who is just coming in. */
const PIECE = 0.8
const BESIDE = 0.4
/** Pieces smaller than this many cells are specks. */
const SPECK = 12
/** A cut-off piece this many cells or less from a player is still theirs. */
const GAP = 8
/** Seconds in view before someone counts as present, and out of view before they count as gone. */
const ARRIVE = 0.3
const LEAVE = 0.6
/** Cells past each other, and seconds there, before two players change sides. */
const OVER = 8
const OVER_SECONDS = 0.6
/** Seconds of pictures after a break in which a player who still stands there is found again. */
const STOOD = 1.5
/** In the home view: seconds a new head in somebody's shape right beside theirs counts as their raised hand, up to this share of their head. A hand near the camera is as large as a head. */
const FIST = 1.2
const HAND_FIRST = 3
/** Others only count if they are nearer to it than this many times the way to its owner. A chair on the far side does not. */
const AS_NEAR = 1.4
/** Seconds such a hand may be lost and still be the same one. */
const HAND_LOST = 0.4
/** Seconds a cut-off hand may stay with its owner while it touches only the other player. */
const CUT_OFF = 0.5
/** Largest step of a torso between two pictures, in cells. */
const STEP = 30
/** Seconds someone in the home view may be hidden behind another person and still be the same one. */
const BEHIND = 1.5
/** Seconds a person is still shown after they were last seen, so one bad picture does not make them blink. */
const LINGER = 0.2
/** Radius of a head that counts as size 1, in stage pixels. */
const USUAL = 50
/** Half the width of a torso in head radii. */
const BROAD = 1.6
/** Someone this much larger than another person stands in front of them. */
const NEARER = 1.2
/** With all places taken, a newcomer gets the place of someone below this share of their size. In a round nobody this much smaller than a player who left comes back in their place. */
const SMALLER = 0.7
/** Someone who stands where a stranger stood is that stranger, unless they are this much larger and so in front of them. */
const LARGER = 1.4

/** One torso: `x` is its center and `r` half its width, in cells. `left` and `right` are the ends of its core. */
interface Torso {
  x: number
  y: number
  r: number
  left: number
  right: number
  /** Half the width of the whole shape around the core. */
  half: number
  parts: number[]
  /** Where the shape itself shows a head. */
  head?: Head
}
interface Head {
  x: number
  y: number
  r: number
  piece: number
}
interface Track {
  id: number
  side: Side | null
  x: number
  y: number
  r: number
  /** Cells per second, for people passing each other in the home view. */
  speed: number
  /** Seconds in view, then seconds out of view since last seen. */
  shown: number
  hidden: number
  /** Seconds in one shape with somebody else without a head of their own, in the home view. */
  merged: number
  /** Seconds on the wrong side. */
  over: number
  /** Seconds a head must still be seen on it before it is shown: it may be an arm that lost its body. */
  proof: number
  /** Whether that must be a head that stands out in the shape, with shoulders below. */
  strict: boolean
  figure: Figure
  raise: Raise
  /** The head its shape shows in this picture. */
  head: Head | undefined
  /** Seconds something as large as a head was up beside theirs, and when that was last seen. */
  fist: number
  fistAt: number
}
/** How the camera picture of a single player maps onto the stage, in cells: `x` is brought to `HOME_X`. */
interface Framing {
  x: number
  scale: number
  /** Seconds they have been somewhere else, or of another size. */
  off: number
  moving: boolean
  /** Seconds since it began. A glide from the home view starts gently. */
  age: number
}

/** Where the outline of the home setup screen stands, and half the width of its torso. */
const HOME_X = 330 / CELL
const HOME_R = 110 / CELL
/**
 * A single player keeps their place and size on the stage, so that all they see move is their own movement. Only who stays `FREE` cells of the stage or a
 * `FREE_SIZE` part of their size away for `LASTS` seconds is brought back, and only while they rest: head and hands stay within `CALM` head radii for `RESTS`
 * seconds. Nobody may stay `TOO_FAR`, near the other half.
 */
const FREE = 18
const FREE_SIZE = 0.25
const LASTS = 2
const RESTS = 1
const CALM = 0.25
const TOO_FAR = 30
/** Radius of the head at that size. Unlike the torso it stays the same when an arm is stretched or a chair is taken for a part of the body. */
const HOME_HEAD = USUAL / CELL
/**
 * Somebody close to the camera is not made smaller than this. They are cut off by the picture on all sides, so the smaller they are shown, the less of the
 * stage their hands reach: at 0.55 no hand gets above y 324 or clearly past the middle, at 0.65 they get up to 252. Seconds in which places are compared: the middle one counts, so a bad picture does not. */
const LEAST_SCALE = 0.65
const LATELY = 1

/** Share of the greatest depth from which a cell belongs to the core of a torso. Arms stay below it. */
const CORE = 0.47

/** Owners of cells: 0 is nobody, then one more than the place in `tracks`, then someone who is not tracked. In a round the place is the side. */
const OTHER = MOST_PEOPLE + 1
type Label = number
const NOBODY: null[] = Array.from({ length: MOST_PEOPLE }, () => null)

export class Players {
  /** Everyone shown after the last `update`, those further away first. Reused. */
  readonly people: Person[] = []
  /** Where their heads are in the camera picture. A single player is shown somewhere else in a round, see `frame`. */
  heads(): Spotted[] {
    return this.people.map(({ id, side, head }) => ({ side, head: { ...(this.tracks.find((track) => track?.id === id)?.figure.head ?? head) } }))
  }
  /** The same and everyone who may be a person or was one a moment ago: where to look closer. */
  readonly maybe: Person[] = []
  private readonly tracks: (Track | null)[] = [...NOBODY]
  /** Buffers of people who left, for the next ones. */
  private readonly unused: Pick<Track, 'figure' | 'raise'>[] = []
  private nextId = 1
  private readonly present: PerSide<boolean> = [false, false]
  private framing: Framing | null = null
  /** Whether a single player has settled since they came, and where they were in the last moment. */
  private kept = false
  private recent: { x: number; scale: number; seconds: number }[] = []
  /** Where the head and hands of a single player rest, and for how many seconds. */
  private readonly resting = [0, 1, 2].map(() => ({ x: 0, y: 0, seconds: 0 }))
  /** The framed person's lines on the stage. */
  private readonly framed = new Figure()
  private mode: Mode = 2
  /** The side of a single player, and whether that is one certain person from the home view. */
  private solo: Side = 0
  private time = 0
  private alone = false
  /** In a round for two that began with one certain person: the side nobody has. It stays empty. */
  private closed: Side | null = null
  /** In a round for two: sides somebody had, and whether both have stood in order since they last came. Only then does passing each other change sides. */
  private taken: PerSide<boolean> = [false, false]
  private inOrder = true
  /** The side of the only player before the pictures broke off, until somebody is seen again. */
  private seat: Side | null = null
  /** In the home view: where the players stood before the pictures broke off, in cells, until they are seen again. */
  private stood: PerSide<number | null> = [null, null]
  /** Until when they may be seen again. Whoever comes later is somebody else. */
  private stoodUntil = 0
  /** In a round: people beside the players, who do not become players when one leaves. And how large the player of each side was. */
  private strangers: { x: number; r: number; shown: number; hidden: number }[] = []
  private readonly sizes: PerSide<number> = [0, 0]
  private labels = new Uint8Array(N)
  private before = new Uint8Array(N)
  /** Per label, how long it has had cells in a shape without its own torso. */
  private readonly stray = Array.from({ length: OTHER + 1 }, () => 0)
  private readonly inside = new Uint8Array(N)
  private readonly piece = new Int16Array(N)
  private readonly blob = new Int16Array(N)
  /** Which shape each part of `blob` is in. */
  private readonly partPiece: number[] = []
  private readonly depth = new Float32Array(N)
  private readonly queue = new Int32Array(N)
  /** Per label the cells to go on from, for dividing a shape. */
  private readonly fronts = Array.from({ length: OTHER + 1 }, () => new Int32Array(N))
  private readonly walked = new Float32Array(N)
  private readonly flat = new Uint8Array(N)

  /**
   * `body` says per cell how sure it is a body, 0 to 1. Writes both outlines into `out` and returns who is present.
   * The returned pair is reused.
   */
  update(body: Float32Array, seconds: number, mode: Mode, out: PerSide<Mask>): Readonly<PerSide<boolean>> {
    this.time += seconds
    if (mode !== this.mode) this.change(mode)
    const { inside, before } = this
    // A cell that was in stays in a little longer, so edges do not flicker
    for (let i = 0; i < N; i++) inside[i] = body[i]! > (before[i] ? 0.42 : 0.55) ? 1 : 0
    const sizes = this.findPieces()
    this.measureDepth()
    const people = this.findTorsos(sizes)
    if (mode === 'all') this.splitByHeads(people)
    const owners = this.follow(people, seconds)
    this.assign(people, owners, sizes, seconds)
    this.settlePresence(seconds)
    this.write(body, seconds, out)
    this.list()
    ;[this.labels, this.before] = [this.before, this.labels]
    return this.present
  }

  /** Goes from the home view to a round without losing the people who take part, and back. */
  private change(next: Mode): void {
    const { tracks, mode, before } = this
    this.mode = next
    this.closed = null
    this.strangers = []
    this.sizes.fill(0)
    if (next === 'all') return this.free()
    const taking = tracks.filter((track) => track !== null && track.side !== null).sort((a, b) => a!.side! - b!.side!) as Track[]
    if (mode !== 'all' || !taking.length) {
      this.solo = 0
      this.alone = false
      return this.reset()
    }
    const kept = next === 1 ? taking.slice(0, 1) : taking
    const labels = tracks.map((track) => (track && kept.includes(track) ? track.side! + 1 : OTHER))
    for (let i = 0; i < N; i++) if (before[i]! && before[i]! < OTHER) before[i] = labels[before[i]! - 1]!
    for (const track of tracks) if (track && !kept.includes(track)) this.unused.push(track)
    tracks.fill(null)
    for (const track of kept) {
      tracks[track.side!] = track
      track.raise.use()
    }
    if (next === 2) {
      this.taken = [true, true]
      this.inOrder = true
      if (kept.length === 1) this.closed = otherSide(kept[0]!.side!)
      return
    }
    this.solo = kept[0]!.side!
    this.alone = true
    // Starts where the picture is now
    this.framing = { x: this.home(), scale: 1, off: 0, moving: true, age: 0 }
    this.settleAgain()
  }

  private settleAgain(): void {
    this.kept = false
    this.recent = []
  }

  /** In the home view: nobody is a player any more. A gesture that was completed counts again only after the hands were down. */
  free(): void {
    if (this.mode !== 'all') return
    for (const track of this.tracks)
      if (track) {
        track.side = null
        track.raise.use()
      }
    this.stood = [null, null]
    this.present.fill(false)
  }

  /**
   * Before the first picture after a break, perhaps in a new worker. `seat` is the side of the only player there was: in a round they have it wherever they
   * stand now. In the home view others are in the picture too, so `stood` says where on the stage each player was.
   */
  goOn(mode: Mode, seat: Side | null, stood: PerSide<number | null> = [null, null]): void {
    if (mode !== this.mode) this.change(mode)
    this.reset(mode === 'all' ? null : seat)
    if (mode === 'all') this.stood = stood.map((x) => x && x / CELL) as PerSide<number | null>
    this.stoodUntil = this.time + STOOD
    if (mode !== 1 || seat === null) return
    this.solo = seat
    this.alone = true
  }

  /** Forgets everybody, but not whose round it is. */
  reset(seat: Side | null = null): void {
    this.tracks.forEach((_, slot) => this.drop(slot))
    this.people.length = this.maybe.length = 0
    this.strangers = []
    this.sizes.fill(0)
    this.seat = seat
    this.stood = [null, null]
    this.taken = seat === null ? [false, false] : [true, true]
    this.inOrder = true
    this.present.fill(false)
    this.framing = null
    this.settleAgain()
    this.before.fill(0)
  }

  private drop(slot: number): void {
    const track = this.tracks[slot]
    if (track) this.unused.push(track)
    if (track && this.mode !== 'all') this.sizes[slot as Side] = track.r
    this.tracks[slot] = null
  }

  private add(slot: number, { x, y, r }: Torso, proof = 0.01): void {
    const { figure, raise } = this.unused.pop() ?? { figure: new Figure(), raise: new Raise() }
    figure.reset()
    raise.reset()
    const side = this.mode === 'all' ? null : (slot as Side)
    this.tracks[slot] = { id: this.nextId++, side, x, y, r, speed: 0, shown: 0, hidden: 0, merged: 0, over: 0, proof, strict: proof === BESIDE, figure, raise, head: undefined, fist: 0, fistAt: -1 }
  }

  /** Marks connected cells with the same number from 0 and returns their sizes. */
  private flood(wanted: (cell: number) => boolean, marks: Int16Array, visit?: (cell: number, mark: number) => void): number[] {
    const { queue } = this
    const sizes: number[] = []
    marks.fill(-1)
    for (let start = 0; start < N; start++) {
      if (marks[start] !== -1 || !wanted(start)) continue
      const mark = sizes.length
      let end = 1
      queue[0] = start
      marks[start] = mark
      for (let at = 0; at < end; at++) {
        const i = queue[at]!
        visit?.(i, mark)
        const x = i % W
        const add = (j: number) => {
          if (marks[j] !== -1 || !wanted(j)) return
          marks[j] = mark
          queue[end++] = j
        }
        if (x > 0) add(i - 1)
        if (x < W - 1) add(i + 1)
        if (i >= W) add(i - W)
        if (i < N - W) add(i + W)
      }
      sizes.push(end)
    }
    return sizes
  }

  private findPieces(): number[] {
    const { inside } = this
    return this.flood((i) => inside[i] === 1, this.piece)
  }

  /** How deep each cell lies inside a body. The bottom of the picture is no edge: people go on below it. */
  private measureDepth(): void {
    const { depth, inside } = this
    const slant = Math.SQRT2
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        if (!inside[i]) depth[i] = 0
        else if (x === 0 || x === W - 1 || y === 0) depth[i] = 1
        else depth[i] = Math.min(depth[i - 1]! + 1, depth[i - W]! + 1, depth[i - W - 1]! + slant, depth[i - W + 1]! + slant)
      }
    for (let y = H - 2; y >= 0; y--)
      for (let x = W - 2, i = y * W + x; x > 0; x--, i--)
        if (inside[i]) depth[i] = Math.min(depth[i]!, depth[i + 1]! + 1, depth[i + W]! + 1, depth[i + W + 1]! + slant, depth[i + W - 1]! + slant)
  }

  /** Finds torsos: the parts too thick to be an arm. The head and the legs of the same person join their torso. */
  private findTorsos(sizes: readonly number[]): Torso[] {
    const { depth, piece, blob } = this
    const deepest = sizes.map(() => 0)
    for (let i = 0; i < N; i++) if (piece[i]! >= 0) deepest[piece[i]!] = Math.max(deepest[piece[i]!]!, depth[i]!)
    const thinnest = this.mode === 'all' ? SMALLEST_FAR : 3
    this.partPiece.length = 0
    const parts: { count: number; sum: number; down: number; r: number; left: number; right: number }[] = []
    this.flood(
      (i) => piece[i]! >= 0 && depth[i]! >= Math.max(thinnest, deepest[piece[i]!]! * CORE),
      blob,
      (i, mark) => {
        this.partPiece[mark] = piece[i]!
        const part = (parts[mark] ??= { count: 0, sum: 0, down: 0, r: 0, left: W, right: 0 })
        const x = i % W
        part.count++
        part.sum += x
        part.down += Math.floor(i / W)
        part.r = Math.max(part.r, depth[i]!)
        part.left = Math.min(part.left, x)
        part.right = Math.max(part.right, x)
      },
    )
    const people: Torso[] = []
    for (const { part, mark } of parts.map((part, mark) => ({ part, mark })).sort((a, b) => b.part.r - a.part.r)) {
      const x = part.sum / part.count
      const owner = people.find((person) => x > person.left - person.r * 0.6 && x < person.right + person.r * 0.6)
      if (owner) {
        // The deepest part can be between the legs, so the middle is that of all parts
        const cells = owner.parts.reduce((sum, other) => sum + parts[other]!.count, 0)
        owner.y += ((part.down / part.count - owner.y) * part.count) / (cells + part.count)
        owner.parts.push(mark)
      } else people.push({ x, y: part.down / part.count, r: part.r, left: part.left, right: part.right, half: (part.right - part.left) / 2 + part.r * CORE, parts: [mark] })
    }
    return people
  }

  /**
   * Heads that stand out at the top of a shape: round, free above and at the sides, with shoulders and a chest below. A raised hand has only an arm below it,
   * and a waving one an elbow.
   * Largest first, and no two above each other.
   */
  private findHeads(): Head[] {
    const { depth, inside, piece } = this
    const own = (x: number, y: number) => {
      const [cx, cy] = [Math.round(x), Math.round(y)]
      return cx >= 0 && cx < W && cy >= 0 && cy < H && inside[cy * W + cx] === 1
    }
    const heads: Head[] = []
    for (let y = 1; y < H - 1; y++)
      for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
        const r = depth[i]!
        if (r < 1.8 || r < depth[i - 1]! || r < depth[i + 1]! || r < depth[i - W]! || r < depth[i + W]!) continue
        let free = 0
        for (let k = 0; k <= 8; k++) if (!own(x - Math.cos((k / 8) * Math.PI) * (r * 1.3 + 1), y - Math.sin((k / 8) * Math.PI) * (r * 1.3 + 1))) free++
        const low = y + r * 2.7
        const chest = Math.min(H - 1, y + r * 5.5)
        if (free >= 8 && own(x - r * 1.4, low) && own(x + r * 1.4, low) && own(x - r, chest) && own(x + r, chest)) heads.push({ x, y, r, piece: piece[i]! })
      }
    heads.sort((a, b) => b.r - a.r)
    // Something small above the head of someone in view is a hand. People further away do not look taller than those in front. So is something small that is
    // new in their shape right beside the head: a bent arm that runs together with the shoulder looks like a head with a chest.
    const hand = ({ x, y, r, piece: k }: Head) =>
      this.tracks.some((track) => {
        const head = track?.figure.head
        if (!track || !head || head.confidence === 0) return false
        const large = r * CELL >= head.r * 0.65
        const far = Math.abs(x * CELL - head.x)
        // Somebody else who is as near, or out of sight just now, may be the one who shows up here
        const other = () => this.tracks.some((one) => one && one !== track && one.proof <= 0 && Math.abs((one.hidden > 0 ? one.x * CELL : one.figure.head.x) - x * CELL) < far * AS_NEAR)
        if (large && (this.mode !== 'all' || r * CELL > head.r * FIST || other())) return false
        if (!large && y * CELL < head.y - 0.8 * head.r) return far < 5 * head.r
        const [cx, cy] = [Math.round(head.x / CELL - 0.5), Math.round(head.y / CELL - 0.5)]
        // Somebody who went behind another person comes out there
        const known = this.tracks.some((other) => other && other !== track && other.proof <= 0 && ((other.hidden > 0 && Math.abs(other.x * CELL - x * CELL) < far * AS_NEAR) || Math.hypot(other.figure.head.x - x * CELL, other.figure.head.y - y * CELL) < 1.5 * r * CELL + 2 * CELL))
        const beside = !known && far < 3.5 * head.r && y * CELL < head.y + head.r && cx >= 0 && cx < W && cy >= 0 && cy < H && piece[cy * W + cx] === k
        if (!beside || !large) return beside
        // Their own head
        if (far < (head.r + r * CELL) * 0.9) return false
        // As large as a head: a hand at first, and a person if it stays
        if (track.fistAt !== this.time) {
          track.fist = this.time - track.fistAt > HAND_LOST ? 0 : track.fist + this.time - track.fistAt
          track.fistAt = this.time
        }
        return track.fist < HAND_FIRST
      })
    return heads.filter((head, k) => !hand(head) && heads.findIndex((other) => Math.abs(other.x - head.x) < (other.r + head.r) * 0.9) === k)
  }

  /** People close together are one shape with one torso, or a torso too small to be seen beside a larger one. Their heads tell them apart. */
  private splitByHeads(people: Torso[]): void {
    const { blob, piece } = this
    /** Makes free cells of the shape a part of someone, so nobody else's arm gets them. */
    const claim = (person: Torso, { x, y, r, piece: k }: Head, wide: number, from: number, to: number) => {
      const part = this.partPiece.push(k) - 1
      for (let cy = Math.max(0, Math.round(y + r * from)); cy < Math.min(H, y + r * to); cy++)
        for (let cx = Math.max(0, Math.round(x - r * wide)); cx <= Math.min(W - 1, x + r * wide); cx++) if (piece[cy * W + cx] === k && blob[cy * W + cx] === -1) blob[cy * W + cx] = part
      person.parts = [...person.parts, part]
    }
    const heads = this.findHeads()
    for (const k of new Set(heads.map((head) => head.piece))) {
      const here = heads.filter((head) => head.piece === k)
      const torsos = people.filter((person) => person.parts.some((part) => this.partPiece[part] === k))
      const below = torsos.map(() => [] as Head[])
      for (const head of here) {
        const at = torsos.findIndex((person) => head.x > person.left - person.r * 0.6 && head.x < person.right + person.r * 0.6)
        if (at >= 0) {
          below[at]!.push(head)
          continue
        }
        // Its torso is too thin next to the other one: the chest below the head stands for it
        const r = head.r * BROAD
        const person: Torso = { x: head.x, y: head.y + head.r * 4, r, left: head.x - head.r, right: head.x + head.r, half: r, parts: [], head }
        claim(person, head, 1, 2, 6)
        people.push(person)
      }
      torsos.forEach((person, n) => {
        const mine = below[n]!
        if (mine.length < 2) return void (person.head = mine[0])
        people.splice(people.indexOf(person), 1)
        // They keep the extent of the whole torso: somebody whose head is hidden may be in it too
        for (const head of mine) people.push({ ...person, x: head.x, y: Math.min(person.y, head.y + head.r * 5), r: Math.min(person.r, head.r * BROAD), head })
      })
    }
    for (const person of people) {
      if (!person.head) continue
      // Arms and neighbors make a torso look wider than its head allows
      person.r = Math.min(person.r, person.head.r * BROAD * 1.2)
      if (people.length > 1) claim(person, person.head, 0.8, -0.8, 1.5)
    }
    people.sort((a, b) => b.r - a.r)
  }

  /** Matches torsos with the people of the last picture. Returns the owner of each torso. */
  private follow(people: Torso[], seconds: number): Label[] {
    const { tracks, mode } = this
    const all = mode === 'all'
    const owners: Label[] = people.map(() => OTHER)
    // In the home view people pass each other, so they are looked for where they were going
    if (all) for (const track of tracks) if (track) track.x += track.speed * seconds
    // A torso without a head of its own can be two people in one, which says nothing about their size. What may be only a hand comes last.
    const costs = (track: Track, person: Torso) => {
      const far = Math.abs(person.x - track.x)
      return far > (all ? Math.max(8, 3 * track.r) : STEP) || person.r < track.r * 0.4 ? Infinity : far + (all && !person.head ? Math.max(0, track.r - person.r) : 2 * Math.abs(person.r - track.r)) + (track.strict && track.proof > 0 ? SMALLEST : 0)
    }
    // Nearest match for everyone together, so one cannot take another's body. In a crowd it is better to lose one than to move everybody on by one place.
    const lost = (track: Track) => (all ? 4 + 1.2 * track.r : STEP * 2)
    let best = Infinity
    let match = tracks.map(() => -1)
    const chosen = tracks.map(() => -1)
    const search = (slot: number, cost: number) => {
      if (cost >= best) return
      if (slot === tracks.length) {
        best = cost
        match = [...chosen]
        return
      }
      chosen[slot] = -1
      const track = tracks[slot]
      search(slot + 1, cost + (track ? lost(track) : 0))
      if (track)
        for (let k = 0; k < people.length; k++) {
          if (chosen.indexOf(k) >= 0 && chosen.indexOf(k) < slot) continue
          chosen[slot] = k
          search(slot + 1, cost + costs(track, people[k]!))
        }
      chosen[slot] = -1
    }
    search(0, 0)

    // Two torsos that touch are one shape: both stay where they were, and assign() divides it
    const covers = (track: Track, other: Torso) => track.x > other.left - track.r && track.x < other.right + track.r
    const bulk = ({ figure, r }: Track) => figure.head.r || (r * CELL) / 2
    const joined = tracks.map((track, slot) => {
      if (!track || people[match[slot]!]) return -1
      return match.findIndex((k, other) => {
        const person = other === slot ? undefined : people[k]
        // Nobody stays unseen in somebody else's shape for long: then it was one person taken for two
        if (all && track.merged > BEHIND) return false
        return person !== undefined && covers(track, person) && person.half > track.r * 1.3 && (!all || (bulk(track) > bulk(tracks[other]!) * 0.75 && person.half > person.r * 1.25))
      })
    })
    tracks.forEach((track, slot) => {
      if (!track) return
      const person = people[match[slot]!]
      track.head = person?.head
      track.merged = person || track.raise.value ? 0 : track.merged + seconds
      if (person) {
        owners[match[slot]!] = slot + 1
        // Two of about the same size who pass each other are one shape for a moment: both go on as they were
        const passing = all && tracks.some((other, k) => other && other !== track && !people[match[k]!] && other.r > track.r * SMALLER && covers(other, person))
        if (passing) track.x = Math.min(person.right, Math.max(person.left, track.x))
        else if (!joined.includes(slot)) {
          if (all) track.speed += ((person.x - track.x) / seconds) * Math.min(0.5, seconds * 6)
          track.x = person.x
          // Without a head to compare with, a neighbor in the same shape may have been taken for a part of the torso
          if (!all || person.head || person.r < track.r || !people.some((other) => other !== person && this.partPiece[other.parts[0]!] === this.partPiece[person.parts[0]!])) track.r += (person.r - track.r) * Math.min(1, seconds * 5)
        }
        track.y = person.y
      }
      if (person || joined[slot]! >= 0) {
        track.shown += seconds
        track.hidden = 0
      } else {
        track.hidden += seconds
        const behind = all && people.some((other) => covers(track, other))
        if (track.hidden > (behind ? BEHIND : LEAVE)) this.drop(slot)
      }
      if (all && !person) track.speed *= Math.exp(-seconds / 0.8)
    })

    if (all) {
      people.forEach((person, k) => {
        if (owners[k] !== OTHER || person.r < SMALLEST_FAR) return
        // Part of the shape of somebody known, and without a head: their arm, or a chair they sit on
        const whose = person.head ? -1 : people.findIndex((other, n) => other !== person && owners[n] !== OTHER && other.head && this.partPiece[other.parts[0]!] === this.partPiece[person.parts[0]!])
        if (whose >= 0) return void (owners[k] = owners[whose]!)
        const slot = tracks.includes(null) ? tracks.indexOf(null) : this.makeRoom(person.r)
        if (slot < 0) return
        const beside = people.some((other) => other.r * (person.r < SMALLEST ? PIECE : HAND) > person.r && person.x > other.left - 3 * other.r && person.x < other.right + 3 * other.r)
        this.add(slot, person, beside ? BESIDE : 0.01)
        tracks[slot]!.head = person.head
        owners[k] = slot + 1
      })
      return owners
    }
    const strange = this.followStrangers(people, owners, seconds)
    const largest = Math.max(0, ...tracks.map((track) => track?.r ?? 0)) || Math.max(0, ...people.map((person) => person.r))
    people.forEach((person, k) => {
      if (owners[k] !== OTHER || person.r < SMALLEST || person.r < largest * FURTHER) return
      const back = (side: Side) => !strange.has(person) && person.r >= this.sizes[side] * SMALLER
      if (mode === 1) {
        if (!tracks[this.solo] && back(this.solo)) this.add(this.solo, person)
        else if (this.alone) return
        owners[k] = this.solo + 1
        return
      }
      const wish: Side = this.seat !== null && people.length === 1 ? this.seat : person.x < MIDDLE ? 0 : 1
      const side = this.closed !== null ? otherSide(this.closed) : !tracks[wish] ? wish : otherSide(wish)
      if (tracks[side] || !back(side)) return
      this.add(side, person)
      this.seat = null
      if (this.taken[side]) this.inOrder = false
      this.taken[side] = true
      owners[k] = side + 1
    })
    if (mode === 2) this.keepSides(owners, seconds)
    return owners
  }

  /** In a round: follows everybody who is not playing. Returns those who were already there beside a player: they are not one who comes back. */
  private followStrangers(people: readonly Torso[], owners: readonly Label[], seconds: number): Set<Torso> {
    const strange = new Set<Torso>()
    const playing = this.tracks.some((track) => track?.hidden === 0)
    const free = new Set(this.strangers)
    for (const one of free) one.hidden += seconds
    people.forEach((person, k) => {
      if (owners[k] !== OTHER) return
      let nearest: (typeof this.strangers)[number] | null = null
      for (const one of free) if (Math.abs(one.x - person.x) < Math.abs((nearest?.x ?? Infinity) - person.x)) nearest = one
      if (!nearest || Math.abs(nearest.x - person.x) > 8 + 1.5 * person.r || person.r > nearest.r * LARGER) {
        if (playing) this.strangers.push({ x: person.x, r: person.r, shown: 0, hidden: 0 })
        return
      }
      free.delete(nearest)
      nearest.shown += playing ? seconds : 0
      if (nearest.shown >= ARRIVE) strange.add(person)
      Object.assign(nearest, { x: person.x, r: person.r, hidden: 0 })
    })
    this.strangers = this.strangers.filter((one) => one.hidden <= BEHIND)
    return strange
  }

  /** Gives up the smallest person when someone clearly larger comes, unless they are playing or raising a hand. Returns the free place or -1. */
  private makeRoom(r: number): number {
    const { tracks, before } = this
    let least = -1
    tracks.forEach((track, slot) => {
      if (track && track.side === null && !track.raise.value && track.r < r * SMALLER && track.r < (tracks[least]?.r ?? Infinity)) least = slot
    })
    if (least < 0) return -1
    this.drop(least)
    for (let i = 0; i < N; i++) if (before[i] === least + 1) before[i] = 0
    return least
  }

  /**
   * Of two in view the one on the left is side 0. This only acts when both clearly passed each other, not when one leans or reaches. Somebody left alone
   * keeps their side and their score wherever they stand, and so does whoever comes back on the other side of them.
   */
  private keepSides(owners: Label[], seconds: number): void {
    const { tracks } = this
    const [left, right] = tracks as PerSide<Track | null>
    if (!left || !right) {
      for (const track of [left, right]) if (track) track.over = 0
      return
    }
    if (left.x < right.x) this.inOrder = true
    const wrong = this.inOrder && left.x > right.x + OVER
    for (const track of [left, right]) track.over = wrong ? track.over + seconds : 0
    if (Math.max(left.over, right.over) < OVER_SECONDS) return
    ;[tracks[0], tracks[1]] = [right, left]
    this.present.reverse()
    for (const side of SIDES) if (tracks[side]) Object.assign(tracks[side], { over: 0, side })
    const swap = (label: Label) => (label === 1 ? 2 : label === 2 ? 1 : label)
    owners.forEach((owner, k) => (owners[k] = swap(owner)))
    for (let i = 0; i < N; i++) this.before[i] = swap(this.before[i]!)
  }

  /** Gives every body cell an owner. An arm keeps the owner it grew from, also while it touches the other player. */
  private assign(people: readonly Torso[], owners: readonly Label[], sizes: readonly number[], seconds: number): void {
    const { labels, before, piece, blob, stray, tracks } = this
    const all = this.mode === 'all'
    /** Who may own each part of a torso, where they are and how large. */
    const claims = new Map<number, { label: Label; x: number; r: number }[]>()
    people.forEach((person, k) => {
      const claim = (label: Label) => {
        const { x, r } = tracks[label - 1] ?? person
        for (const part of person.parts) {
          const list = claims.get(part)
          if (!list) claims.set(part, [{ label, x, r }])
          else if (label === OTHER || !list.some((other) => other.label === label)) list.push({ label, x, r })
        }
      }
      claim(owners[k]!)
      if (owners[k] === OTHER) return
      tracks.forEach((track, slot) => {
        if (track && track.hidden === 0 && !owners.includes(slot + 1) && track.x > person.left - track.r && track.x < person.right + track.r) claim(slot + 1)
      })
    })
    const found = sizes.map(() => 0)
    const votes = sizes.map(() => new Array<number>(OTHER + 1).fill(0))
    labels.fill(0)
    for (let i = 0; i < N; i++) {
      if (piece[i]! < 0) continue
      votes[piece[i]!]![before[i]!]!++
      const part = blob[i]!
      if (part < 0) continue
      const x = i % W
      let owner = 0
      let near = Infinity
      // Torsos are certain. A shared one is divided at the point halfway, in the home view by how large each person is.
      for (const claim of claims.get(part) ?? []) {
        const far = Math.abs(x - claim.x) / (all ? claim.r : 1)
        if (far < near || (far === near && claim.label < owner)) [near, owner] = [far, claim.label]
      }
      labels[i] = owner
      if (owner) found[piece[i]!]! |= 1 << owner
    }
    if (!all) this.centerShared(claims)

    // A hand whose arm was lost for a moment can touch only the other player: it keeps its owner for a while
    // In the home view people walk past each other, and what is left behind on somebody else is no hand
    for (let label = 1; label <= OTHER; label++) {
      if (all && owners.includes(label)) continue
      const cut = votes.map((vote, k) => found[k] !== 0 && !(found[k]! & (1 << label)) && vote[label]! >= SPECK)
      stray[label] = cut.includes(true) ? stray[label]! + seconds : 0
      if (stray[label]! < CUT_OFF) cut.forEach((is, k) => is && (found[k]! |= 1 << label))
    }

    const sole = sizes.map((size, k): Label => {
      const mask = found[k]!
      if (mask && !(mask & (mask - 1))) return Math.log2(mask)
      if (mask || size < SPECK) return 0
      // No torso in it, such as a hand cut off from its arm: whoever had it before
      const vote = votes[k]!
      vote[0] = 0
      return vote.indexOf(Math.max(...vote))
    })

    let divided = false
    for (let i = 0; i < N; i++) {
      const k = piece[i]!
      if (k < 0) continue
      if (sole[k]) labels[i] = sole[k]!
      // In the home view someone nearer may have reached across since
      else if (!all && !labels[i] && found[k]! & (1 << before[i]!)) labels[i] = before[i]!
      if (found[k] && !sole[k]) divided = true
    }
    if (divided) {
      if (all) {
        this.reachAcross(found)
        this.divide(sole, true)
      }
      this.divide(sole, false)
    }
    this.adopt(sole, found, sizes)
  }

  /**
   * An arm raised in front of someone further back stands on that person's head or shoulder and has no line to its owner. It goes to the one in front,
   * who is the one playing, together with the shortest way to it through the shape.
   */
  private reachAcross(found: readonly number[]): void {
    const { labels, piece, tracks, queue, walked } = this
    const free = (i: number) => labels[i] === 0 && piece[i]! >= 0
    tracks.forEach((back, b) => {
      if (!back || back.side !== null || !(back.head || back.figure.head.confidence)) return
      const { x, y, r } = back.head ?? { x: 0, y: 0, r: 0 }
      const small = back.head ? { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL, r: r * CELL } : back.figure.head
      tracks.forEach((front, a) => {
        const head = front?.figure.head
        if (!front || !head || head.confidence < 0.5 || head.r < small.r * NEARER || Math.abs(front.x - back.x) * CELL > 5 * head.r) return
        const top = Math.min(small.y - 1.3 * small.r, head.y - 1.1 * head.r) / CELL
        // From what is above both heads down to the chin of the one behind
        let end = 0
        const both = (1 << (a + 1)) | (1 << (b + 1))
        for (let y = 0; y < top; y++)
          for (let x = Math.max(0, Math.round((small.x - 2 * small.r) / CELL)); x < Math.min(W, (small.x + 2 * small.r) / CELL); x++) {
            const i = y * W + x
            if (free(i) && (found[piece[i]!]! & both) === both && Math.abs(x * CELL - head.x) > 1.3 * head.r) {
              labels[i] = a + 1
              queue[end++] = i
            }
          }
        if (end < SPECK / 2) return
        const chin = (small.y + small.r) / CELL
        for (let at = 0; at < end; at++) {
          const i = queue[at]!
          const x = i % W
          for (const j of [x > 0 ? i - 1 : i, x < W - 1 ? i + 1 : i, i - W, i + W])
            if (j >= 0 && j < chin * W && free(j) && Math.abs((j % W) * CELL - head.x) > 1.1 * head.r) {
              labels[j] = a + 1
              queue[end++] = j
            }
        }
        // Back to the body in front, over whoever is between
        walked.fill(-1)
        for (let at = 0; at < end; at++) walked[queue[at]!] = queue[at]!
        let reached = -1
        for (let at = 0; at < end && reached < 0; at++) {
          const i = queue[at]!
          const x = i % W
          for (const j of [x > 0 ? i - 1 : i, x < W - 1 ? i + 1 : i, i - W, i + W]) {
            if (j < 0 || j >= N || piece[j]! < 0 || walked[j]! >= 0) continue
            walked[j] = i
            queue[end++] = j
            if (labels[j] === a + 1) reached = j
          }
        }
        const wide = (0.4 * head.r) / CELL
        for (let i = reached; i >= 0 && walked[i] !== i; i = walked[i]!)
          for (let dy = -Math.floor(wide); dy <= wide; dy++)
            for (let dx = -Math.floor(wide); dx <= wide; dx++) {
              const [x, y] = [(i % W) + dx, Math.floor(i / W) + dy]
              if (x >= 0 && x < W && y >= 0 && y < H && piece[y * W + x]! >= 0 && Math.hypot(dx, dy) <= wide) labels[y * W + x] = a + 1
            }
      })
    })
  }

  /**
   * In shapes of several people, free cells go to the nearest cell with an owner, measured inside the body. In the home view one step counts less for
   * someone large: the arm that crosses somebody further back is theirs. `heads` leaves out what is above a head, which is an arm of someone else.
   */
  private divide(sole: readonly Label[], heads: boolean): void {
    const { labels, piece, fronts, walked, tracks } = this
    const all = this.mode === 'all'
    const ends = fronts.map(() => 0)
    const at = fronts.map(() => 0)
    const step = fronts.map((_, label) => (all ? 1 / (tracks[label - 1]?.r ?? SMALLEST) : 1))
    for (let i = 0; i < N; i++) {
      const label = labels[i]!
      if (!label || piece[i]! < 0 || sole[piece[i]!]) continue
      fronts[label]![ends[label]!++] = i
      walked[i] = 0
    }
    for (;;) {
      let label = 0
      let least = Infinity
      for (let one = 1; one <= OTHER; one++) {
        if (at[one]! >= ends[one]!) continue
        const next = walked[fronts[one]![at[one]!]!]!
        if (next < least) [least, label] = [next, one]
      }
      if (!label) return
      const front = fronts[label]!
      const i = front[at[label]!++]!
      const x = i % W
      const head = heads ? tracks[label - 1]?.figure.head : undefined
      const add = (j: number) => {
        if (piece[j]! < 0 || labels[j]) return
        if (head && head.confidence > 0.5 && (Math.floor(j / W) + 0.5) * CELL < head.y - 1.3 * head.r && Math.abs(((j % W) + 0.5) * CELL - head.x) < 1.3 * head.r) return
        labels[j] = label
        walked[j] = least + step[label]!
        front[ends[label]!++] = j
      }
      if (x > 0) add(i - 1)
      if (x < W - 1) add(i + 1)
      if (i >= W) add(i - W)
      if (i < N - W) add(i + W)
    }
  }

  /** Gives pieces without an owner, such as a hand that came into view cut off from its arm, to the player next to them. */
  private adopt(sole: readonly Label[], found: readonly number[], sizes: readonly number[]): void {
    const { labels, piece, queue, blob: reached } = this
    const orphan = (k: number) => k >= 0 && !sole[k] && !found[k] && sizes[k]! >= SPECK
    if (!sizes.some((_, k) => orphan(k))) return
    const owners = sizes.map((): Label => 0)
    // Steps outward from the players, at most GAP cells
    let end = 0
    reached.fill(-1)
    for (let i = 0; i < N; i++)
      if (labels[i]) {
        reached[i] = 0
        queue[end++] = i
      }
    for (let at = 0; at < end; at++) {
      const i = queue[at]!
      const x = i % W
      const add = (j: number) => {
        if (reached[j]! >= 0 || reached[i]! >= GAP) return
        reached[j] = reached[i]! + 1
        labels[j] = labels[i]!
        if (orphan(piece[j]!)) owners[piece[j]!] ||= labels[i]!
        queue[end++] = j
      }
      if (x > 0) add(i - 1)
      if (x < W - 1) add(i + 1)
      if (i >= W) add(i - W)
      if (i < N - W) add(i + W)
    }
    for (let i = 0; i < N; i++) if (reached[i] !== 0) labels[i] = piece[i]! < 0 ? 0 : owners[piece[i]!]!
  }

  /** While two torsos are one shape, each player's place is the middle of their share. */
  private centerShared(claims: ReadonlyMap<number, readonly unknown[]>): void {
    const sums = [0, 0, 0, 0]
    const counts = [0, 0, 0, 0]
    for (let i = 0; i < N; i++) {
      if ((claims.get(this.blob[i]!)?.length ?? 0) < 2) continue
      sums[this.labels[i]!]! += i % W
      counts[this.labels[i]!]!++
    }
    for (const side of SIDES) if (counts[side + 1]) this.tracks[side]!.x = sums[side + 1]! / counts[side + 1]!
  }

  private settlePresence(seconds: number): void {
    if (this.mode === 'all') {
      this.giveBack()
      this.giveSides()
    }
    for (const side of SIDES) {
      const track = this.mode === 'all' ? this.tracks.find((track) => track?.side === side) : this.tracks[side]
      if (!track) this.present[side] = false
      else if (track.shown - seconds >= ARRIVE) this.present[side] = true
    }
  }

  /** In the home view after a break: whoever stands where a player stood is that player, and nobody has to raise a hand twice. */
  private giveBack(): void {
    const { tracks, stood } = this
    if (this.time > this.stoodUntil) stood.fill(null)
    for (const side of SIDES) {
      const x = stood[side]
      if (x === null) continue
      if (tracks.some((track) => track?.side === side)) {
        stood[side] = null
        continue
      }
      const far = (track: Track) => Math.abs(track.x - x)
      const [nearest] = tracks.filter((track) => track !== null && track.side === null).sort((a, b) => far(a!) - far(b!))
      // Further away than this is somebody beside them
      if (!nearest || far(nearest) > 2 * nearest.r) continue
      const other = stood[otherSide(side)]
      if (other !== null && Math.abs(nearest.x - other) < far(nearest)) continue
      nearest.side = side
      // They were in view before
      nearest.shown = Math.max(nearest.shown, 1)
      stood[side] = null
    }
  }

  /** In the home view: a completed gesture makes someone a player on the side they stand on. */
  private giveSides(): void {
    for (const track of this.tracks) {
      if (!track || track.side !== null || track.raise.value < 1) continue
      // Side and full gesture belong in one picture. A hand that comes down just now would otherwise give a side that starts no game and is never free again.
      track.raise.keep()
      const first = this.tracks.find((other) => other && other.side !== null)
      if (!first) track.side = track.x < MIDDLE ? 0 : 1
      else if (!this.tracks.some((other) => other && other.side === otherSide(first.side!))) {
        // With two players the one further left is the left one, as in the round that follows
        track.side = track.x < first.x ? 0 : 1
        first.side = otherSide(track.side)
      }
    }
  }

  /** Writes the outlines of the players and draws everyone as lines. */
  private write(body: Float32Array, seconds: number, out: PerSide<Mask>): void {
    const { tracks, flat, mode } = this
    const draw = (track: Track | null | undefined, mask: Mask) => {
      if (!track) return
      const seen = track.hidden === 0
      if (seen) track.figure.update(mask, track.x, track.y, track.r, seconds, track.head)
      if (track.strict ? track.head : track.figure.head.confidence > 0.6 || track.r >= SMALLEST) track.proof -= seconds
    }
    const raise = (track: Track | null) => track?.raise.update(track.hidden === 0 ? track.figure.posture : null, seconds)
    if (mode === 2) {
      for (const side of SIDES) {
        this.fill(body, side + 1, out[side])
        draw(tracks[side], out[side])
      }
      tracks.forEach(raise)
      return
    }
    for (const mask of out) mask.fill(0)
    if (mode === 1) {
      this.fill(body, this.solo + 1, flat)
      draw(tracks[this.solo], flat)
      raise(tracks[this.solo] ?? null)
      this.frame(seconds, out[this.solo])
      return
    }
    tracks.forEach((track, slot) => {
      if (!track) return
      if (track.hidden === 0) {
        this.fill(body, slot + 1, flat)
        if (track.side !== null) out[track.side].set(flat)
      }
      draw(track, flat)
    })
    share(tracks.map((track) => (track?.hidden === 0 ? track.figure.posture : null)))
    tracks.forEach(raise)
    this.unframe(seconds)
  }

  /** The cells of one owner with soft edges, so they can be drawn smoothly. */
  private fill(body: Float32Array, own: Label, target: Mask): void {
    const { labels } = this
    for (let i = 0; i < N; i++) {
      const level = Math.round(Math.min(1, Math.max(0, (body[i]! - 0.2) / 0.6)) * 255)
      if (labels[i]) target[i] = labels[i] === own ? Math.max(128, level) : 0
      else if (level === 0) target[i] = 0
      else {
        const x = i % W
        const beside = (x > 0 && labels[i - 1] === own) || (x < W - 1 && labels[i + 1] === own) || (i >= W && labels[i - W] === own) || (i < N - W && labels[i + W] === own)
        target[i] = beside ? Math.min(127, level) : 0
      }
    }
  }

  /** For `?why`: one line for each person, also those who are not shown yet. Heights and distances are in head radii from the middle of the head. */
  why(): string[] {
    const lines = this.tracks.flatMap((track) => {
      if (!track) return []
      const { posture, head } = track.figure
      const hand = (k: Side) => {
        if (!posture) return 'unknown'
        const at = posture.rises?.[k] ?? posture.hands[k]
        const r = Math.min(posture.unit ?? head.r, head.r)
        return at ? `${((head.y - at.y) / r).toFixed(1)} high, ${(Math.abs(at.x - head.x) / r).toFixed(1)} beside${posture.rises?.[k] ? '' : ', not held up'}` : 'not found'
      }
      const place = track.hidden ? 'out of sight' : track.proof > 0 ? 'not sure yet' : 'in view'
      return `person ${track.id} (${place}): head ${posture ? 'found' : 'not found'}, left hand ${hand(0)}, right hand ${hand(1)}, ring ${track.raise.value.toFixed(2)}, stopped by: ${track.raise.why || 'nothing'}`
    })
    return lines.length ? lines : ['nobody found']
  }

  private list(): void {
    const { people, maybe, tracks, framing, framed } = this
    people.length = maybe.length = 0
    tracks.forEach((track, slot) => {
      if (!track?.figure.drawn) return
      const inFrame = framing !== null && slot === this.solo
      if (inFrame) this.place(track.figure, framing)
      const { outline, gaps, gapCount, head, shoulders, hands } = inFrame ? framed : track.figure
      const person: Person = {
        id: track.id,
        side: track.side,
        size: head.r / USUAL,
        outline,
        gaps: gaps.slice(0, gapCount),
        head,
        shoulders: shoulders as PerSide<Landmark>,
        hands: hands as PerSide<Landmark>,
        raise: track.raise.value,
        raising: track.raise.by,
      }
      maybe.push(person)
      if (track.shown && track.hidden <= LINGER && track.proof <= 0) people.push(person)
    })
    people.sort((a, b) => a.size - b.size)
  }

  /** Puts a person's lines and places where `frame` puts the outline. */
  private place(from: Figure, { x, scale }: Framing): void {
    const { framed } = this
    const home = this.home()
    const across = (v: number) => CELL * (home + (v / CELL - x) * scale)
    const down = (v: number) => CELL * (H - (H - v / CELL) * scale)
    const line = (source: Outline, target: Outline) => {
      for (let i = 0; i < source.length; i += 2) {
        target[i] = across(source[i]!)
        target[i + 1] = down(source[i + 1]!)
      }
    }
    line(from.outline, framed.outline)
    from.gaps.forEach((gap, k) => line(gap, framed.gaps[k]!))
    framed.gapCount = from.gapCount
    Object.assign(framed.head, { x: across(from.head.x), y: down(from.head.y), r: from.head.r * scale, confidence: from.head.confidence })
    for (const name of ['shoulders', 'hands'] as const)
      from[name].forEach(({ x, y, confidence }, k) => Object.assign(framed[name][k]!, { x: across(x), y: down(y), confidence }))
  }

  /** Back in the home view the framed person glides to where the camera sees them. */
  private unframe(seconds: number): void {
    const { framing } = this
    if (!framing) return
    if (!this.tracks[this.solo]) this.framing = null
    else {
      const k = 1 - Math.exp(-seconds / 0.3)
      framing.x += (this.home() - framing.x) * k
      framing.scale += (1 - framing.scale) * k
      if (Math.abs(this.home() - framing.x) < 0.1 && Math.abs(1 - framing.scale) < 0.005) this.framing = null
    }
  }

  /** Where a single player stands: the middle of their half. */
  private home(): number {
    return this.solo ? W - HOME_X : HOME_X
  }

  /** Where a single player is and how large they should be shown, from the pictures of the last moment. */
  private lately({ x, r, figure: { head } }: Track, seconds: number): Pick<Framing, 'x' | 'scale'> {
    const { recent } = this
    const sure = head.confidence >= 0.5
    recent.push({ x: sure ? head.x / CELL - 0.5 : x, scale: Math.min(1, Math.max(LEAST_SCALE, sure ? HOME_HEAD / (head.r / CELL) : HOME_R / r)), seconds })
    let all = 0
    for (const one of recent) all += one.seconds
    while (all > LATELY && recent.length > 1) all -= recent.shift()!.seconds
    const middle = (key: 'x' | 'scale') => recent.map((one) => one[key]).sort((a, b) => a - b)[recent.length >> 1]!
    return { x: middle('x'), scale: middle('scale') }
  }

  /** Whether head and hands have stayed where they are. The outline alone does not tell: an arm that moves slowly looks like a trembling edge. */
  private rests({ figure: { head, hands } }: Track, seconds: number): boolean {
    ;[head, ...hands].forEach(({ x, y, confidence }, k) => {
      const one = this.resting[k]!
      // A hand in front of the body is not seen: then it does not count
      if (!(confidence > 0)) one.seconds += seconds
      else if (Math.hypot(x - one.x, y - one.y) < CALM * head.r) one.seconds += seconds
      else Object.assign(one, { x, y, seconds: 0 })
    })
    return this.resting.every((one) => one.seconds > RESTS)
  }

  /** Brings a single player, usually at a desk in the middle of the picture, to the left half and to the size the game is made for. */
  private frame(seconds: number, out: Mask): void {
    const track = this.tracks[this.solo]
    const home = this.home()
    if (!track) {
      this.framing = null
      this.settleAgain()
      out.fill(0)
      return
    }
    const goal = this.lately(track, seconds)
    // Follow freely until someone has settled, then only when they moved their chair
    const framing = (this.framing ??= { ...goal, off: 0, moving: true, age: 1 })
    const settled = track.shown > ARRIVE + 0.5
    const far = Math.abs(goal.x - framing.x) * framing.scale
    const other = Math.abs(Math.log(goal.scale / framing.scale)) > FREE_SIZE
    framing.off = far > FREE || other ? framing.off + seconds : 0
    const rests = this.rests(track, seconds) || far > TOO_FAR
    if (!framing.moving && framing.off > LASTS && rests) Object.assign(framing, { moving: true, age: 0 })
    if (framing.moving && (rests || !this.kept)) {
      framing.age += seconds
      const k = 1 - Math.exp((-seconds / 0.4) * Math.min(1, framing.age / 0.5))
      framing.x += (goal.x - framing.x) * k
      framing.scale += (goal.scale - framing.scale) * k
      if (settled && Math.abs(goal.x - framing.x) < 1 && Math.abs(goal.scale / framing.scale - 1) < 0.02) {
        framing.moving = false
        this.kept = true
      }
    }
    const { flat } = this
    const { scale } = framing
    for (let y = 0, i = 0; y < H; y++) {
      const v = Math.max(0, H - 0.5 - (H - 0.5 - y) / scale)
      const row = Math.min(H - 2, Math.floor(v))
      const fy = v - row
      for (let x = 0; x < W; x++, i++) {
        const u = framing.x + (x + 0.5 - home) / scale - 0.5
        const column = Math.floor(u)
        if (column < 0 || column > W - 2 || H - 0.5 - (H - 0.5 - y) / scale < -0.5) {
          out[i] = 0
          continue
        }
        const fx = u - column
        const j = row * W + column
        out[i] = (flat[j]! * (1 - fx) + flat[j + 1]! * fx) * (1 - fy) + (flat[j + W]! * (1 - fx) + flat[j + W + 1]! * fx) * fy
      }
    }
  }
}

