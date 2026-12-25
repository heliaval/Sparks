/** The game window as in design/layout. What moves with the picture is on the canvas or set by the session, never rendered here. */
import { SIDES, type CameraProblem, type CameraStatus, type ScreensProps, type Side } from '../contracts'
import { Button } from './button'
import { Code } from './code'
import { Logo } from './logo'
import { Rise } from './rise'
import { Scores } from './scores'
import { Stage, useStageScale } from './stage'
import { StripPicture } from './strip-picture'
import { Count, Hand, Nameplate, Tab } from './tab'
import './screens.css'

const TROUBLE: Record<CameraProblem, string> = {
  refused: 'The camera is blocked. Allow it next to the address of this page.',
  missing: 'No camera found. Connect a webcam.',
  busy: 'Another program has the camera. Close that program.',
  unplugged: 'The camera is unplugged. Plug it back in.',
  stalled: 'The camera stopped. Unplug it and plug it back in.',
  unsupported: 'This browser cannot use a camera. Open this page in Chrome or Edge.',
  asking: 'Allow the camera to play.',
  silent: 'The camera does not start. Close this tab and open the game again.',
  failed: 'The camera did not start. Trying again.',
}
/** One for each photo, so that the two differ. */
const POSE_WORDS = ['Hold your pose', 'Now a silly one']
const isProblem = (status: CameraStatus): status is CameraProblem => status in TROUBLE
const ON_TAB = 'reach absolute bottom-8 left-1/2 w-95 -translate-x-1/2 text-[24px]'

function Bottom({ state, phase, choose }: Pick<ScreensProps, 'state' | 'phase' | 'choose'>) {
  const { screen, camera, source } = state
  const mouse = source.mode === 'mouse'
  if (!mouse && screen.name !== 'strip' && screen.name !== 'mouse' && isProblem(camera)) return <Tab words={TROUBLE[camera]} />
  switch (screen.name) {
    case 'home':
      if (camera !== 'ready' || phase === 'loading') return <Tab words="loading..." />
      if (phase === 'eye') return <Tab words="Come closer" breathes />
      return (
        <Tab words="Raise a hand to play" breathes>
          <Hand />
        </Tab>
      )
    case 'joining': {
      const empty = SIDES.find((side) => !screen.joined[side])
      return (
        <Tab words={empty === undefined ? 'Get ready' : `Player ${empty + 1}, raise a hand`}>
          <Count seconds={screen.secondsLeft} />
        </Tab>
      )
    }
    case 'intro':
      if (mouse)
        return (
          <Button className={ON_TAB} onClick={() => choose('skip')}>
            Skip
          </Button>
        )
      return (
        <Tab words="Raise a hand to skip">
          <Hand />
        </Tab>
      )
    case 'round':
      return <Nameplate />
    case 'roundEnd':
      return null
    case 'posing':
      return (
        <Tab words={POSE_WORDS[screen.pose] ?? POSE_WORDS[0]!}>
          <Count seconds={screen.secondsLeft} />
        </Tab>
      )
    case 'strip':
      if (!screen.asks) return null
      if (mouse) return <PlayWithMouse choose={choose} />
      return (
        <Tab words="Raise a hand to play">
          <Hand />
        </Tab>
      )
    case 'mouse':
      return <PlayWithMouse choose={choose} />
  }
}

const PlayWithMouse = ({ choose }: Pick<ScreensProps, 'choose'>) => (
  <Button className={ON_TAB} onClick={() => choose('playWithMouse')}>
    Play with the mouse
  </Button>
)

/** Who won, in their color, between the two scores: nobody stands there. */
function Winner({ screen }: { screen: Extract<ScreensProps['state']['screen'], { name: 'roundEnd' }> }) {
  const { winner, players, match } = screen
  const name = (side: Side) => (players[side] === 'computer' ? 'the computer' : `Player ${side + 1}`)
  const words = winner === null ? 'Again' : match.winner === null ? `Round to ${name(winner)}` : `${name(winner).replace('the', 'The')} wins`
  return <Rise text={words} seconds={screen.secondsLeft} className={`absolute inset-x-0 top-[22px] text-[80px] leading-[100px] font-bold tracking-[-0.01em] ${winner === 1 ? 'text-rival' : ''}`} />
}

export function Screens({ state, phase, choose, entries, offer, canvasRef }: ScreensProps) {
  const { screen, camera } = state
  const { name } = screen
  const scale = useStageScale()
  return (
    <Stage canvasRef={canvasRef} canvasShown={name !== 'mouse'}>
      <section data-screen={name} className="absolute inset-0">
        {(name === 'home' || name === 'joining' || name === 'intro' || name === 'mouse') && (
          <h1 className="absolute top-7 left-8">
            <Logo />
          </h1>
        )}
        {name === 'home' && <Scores entries={entries.slice(0, 3)} look="corner" className="top-[30px] right-8" />}
        {name === 'mouse' && isProblem(camera) && (
          <p role="status" className="absolute inset-x-0 top-80 text-center text-[32px] font-medium">
            {TROUBLE[camera]}
          </p>
        )}
        {screen.name === 'roundEnd' && <Winner key={screen.id} screen={screen} />}
        {screen.name === 'strip' && (
          <>
            {offer && <StripPicture strip={offer.strip} sharp={scale} className="printing absolute top-7 left-28 w-63" />}
            {offer?.url && (
              <>
                <Code text={offer.url} label="Code for the photo strip" className="absolute top-[158px] left-119 size-74" />
                <p className="absolute top-[478px] left-119 flex h-14 w-74 items-center rounded-md bg-foreground px-5 text-[24px] leading-none font-medium text-ink">Scan to save</p>
              </>
            )}
            <Scores entries={entries} result={screen.result} look="large" className="top-45 left-[888px]" />
          </>
        )}
        <Bottom state={state} phase={phase} choose={choose} />
      </section>
    </Stage>
  )
}
