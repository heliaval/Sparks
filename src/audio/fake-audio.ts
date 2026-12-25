/** A stand-in for Web Audio with a clock that tests move by hand. It records what was planned and makes no sound. */

export interface Change {
  kind: 'set' | 'linear' | 'exponential' | 'target' | 'cancel'
  value: number
  time: number
}

export class FakeParam {
  value = 0
  changes: Change[] = []
  private add(kind: Change['kind'], value: number, time: number) {
    if (!Number.isFinite(value) || !Number.isFinite(time) || time < 0) throw new TypeError(`bad ${kind}: ${value} at ${time}`)
    if (kind === 'exponential' && value <= 0) throw new RangeError('an exponential ramp cannot reach 0')
    this.changes.push({ kind, value, time })
    // Long tests would otherwise search an ever longer past.
    if (this.changes.length > 1000) this.changes.splice(0, 500)
  }
  setValueAtTime(value: number, time: number) {
    this.add('set', value, time)
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.add('linear', value, time)
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.add('exponential', value, time)
  }
  setTargetAtTime(value: number, time: number) {
    this.add('target', value, time)
  }
  cancelScheduledValues(time: number) {
    this.changes = this.changes.filter((change) => change.time < time)
    this.add('cancel', 0, time)
  }
  /** The last value it is heading for at a moment. */
  goal(time: number) {
    return this.changes.filter((change) => change.kind !== 'cancel' && change.time <= time).at(-1)?.value ?? this.value
  }
}

export class FakeNode {
  readonly kind: string
  readonly outputs = new Set<FakeNode>()
  gain = new FakeParam()
  pan = new FakeParam()
  frequency = new FakeParam()
  Q = new FakeParam()
  threshold = new FakeParam()
  knee = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
  type = ''
  startAt: number | null = null
  stopAt = Infinity
  onended: (() => void) | null = null
  constructor(kind: string) {
    this.kind = kind
  }
  connect(to: FakeNode) {
    this.outputs.add(to)
  }
  disconnect() {
    this.outputs.clear()
  }
  setPeriodicWave() {}
  start(time = 0) {
    this.startAt = time
  }
  stop(time = 0) {
    if (this.startAt === null) throw new Error('stopped before start')
    this.stopAt = time
  }
}

export class FakeContext {
  static made: FakeContext[] = []
  /** The state new contexts start in. */
  static firstState: AudioContextState = 'running'
  state: AudioContextState = FakeContext.firstState
  currentTime = 0
  baseLatency = 0.01
  sampleRate = 8000
  resumes = 0
  nodes: FakeNode[] = []
  destination = new FakeNode('destination')
  onstatechange: (() => void) | null = null
  constructor() {
    FakeContext.made.push(this)
  }
  private make(kind: string) {
    const node = new FakeNode(kind)
    this.nodes.push(node)
    return node
  }
  createGain = () => this.make('gain')
  createStereoPanner = () => this.make('panner')
  createOscillator = () => this.make('source')
  createBufferSource = () => this.make('source')
  createBiquadFilter = () => this.make('filter')
  createWaveShaper = () => this.make('shaper')
  createDynamicsCompressor = () => this.make('compressor')
  createPeriodicWave = () => ({})
  createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
  get sources() {
    return this.nodes.filter((node) => node.kind === 'source')
  }
  setState(state: AudioContextState) {
    this.state = state
    this.onstatechange?.()
  }
  resume() {
    this.resumes++
    return Promise.resolve()
  }
  close() {
    if (this.state === 'closed') return Promise.reject(new Error('already closed'))
    this.state = 'closed'
    return Promise.resolve()
  }
}
