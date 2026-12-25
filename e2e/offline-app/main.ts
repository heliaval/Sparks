/** A tiny app with everything that can go missing offline: a part loaded later, a worker and a model file. */
import { startOffline } from '../../src/data/offline'

document.body.dataset.version = import.meta.env.VITE_TEST_VERSION
const loads = Number(sessionStorage.getItem('loads') ?? 0) + 1
sessionStorage.setItem('loads', String(loads))
document.body.dataset.loads = String(loads)
void startOffline()

/** Loads the late parts and says which version they are. */
async function late(): Promise<string> {
  const { version } = await import('./late')
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const size = await new Promise((done, fail) => {
    worker.onmessage = (event) => done(event.data)
    worker.onerror = () => fail(new Error('The worker did not start.'))
  })
  worker.terminate()
  return `${version} ${size}`
}
Object.assign(window, { late })
