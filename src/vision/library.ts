/**
 * Starts a model library from @mediapipe in a worker. Their worker mode is broken (it never gets a drawing context), so the few page features
 * they use are stood in for here. One library per worker.
 */

/** The library gets copies of its files, by name: a file missing halfway would hang it or crash the page. */
export type Files = Record<string, string>

interface Scope {
  window?: unknown
  document?: unknown
}

/** Milliseconds a file may take. A connection that hangs would otherwise leave the page loading for good. What is complete by then is kept by the browser for the next try. */
const PATIENCE = 45_000

let files: Promise<Files> | null = null
/** Copies of the files, by name. Rejects when one is missing or takes longer than `patience`. */
export const fetchFiles = async (addresses: Files, patience = PATIENCE): Promise<Files> =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(addresses).map(async ([name, url]) => {
        const answer = await fetch(url, { signal: AbortSignal.timeout(patience) })
        if (!answer.ok) throw new Error(`${name}: ${answer.status}`)
        return [name, URL.createObjectURL(await answer.blob())] as const
      }),
    ),
  )

/**
 * The library gives every texture and buffer a new number and keeps a list of all numbers ever used: about 600 bytes more per picture, hundreds of megabytes
 * in a booth day. Here a number that is free again is used again. In another version of the library the text is not found and nothing changes.
 */
export const LEAK = 'var ret=GL.counter++;for(var i=table.length;i<ret;i++){table[i]=null}return ret'
const NO_LEAK = 'var ret=1;while(table[ret])ret++;while(table.length<ret)table.push(null);return ret'

const run = async (url: string) => {
  const answer = await fetch(url)
  // The scripts are classic ones that leave their names in the global scope, which a module worker cannot load otherwise.
  ;(0, eval)((await answer.text()).replace(LEAK, NO_LEAK))
}

/**
 * Runs the main script, unless it has put `name` into the global scope before, and returns that with the way to find the other files.
 * `lost` is called when the graphics chip drops the drawing context, for example after sleep.
 */
export async function openLibrary<Made>(addresses: Files, main: string, name: string, lost: () => void): Promise<{ Library: Made; locateFile: (name: string) => string }> {
  const local = await (files ??= fetchFiles(addresses)).catch((error: unknown) => {
    files = null
    throw error
  })
  const scope = globalThis as Scope & Record<string, unknown>
  scope.window = globalThis
  scope.document = {
    addEventListener() {},
    createElement(tag: string) {
      if (tag !== 'canvas') return Object.assign(new EventTarget(), { src: '', setAttribute(this: Record<string, string>, name: string, value: string) { this[name] = value } })
      const canvas = new OffscreenCanvas(1, 1)
      canvas.addEventListener('webglcontextlost', lost)
      return canvas
    },
    body: {
      appendChild(script: EventTarget & { src: string }) {
        run(script.src).then(
          () => script.dispatchEvent(new Event('load')),
          () => script.dispatchEvent(new Event('error')),
        )
      },
    },
  }
  if (!scope[name]) await run(local[main]!)
  return { Library: scope[name] as Made, locateFile: (name) => local[name] ?? name }
}
