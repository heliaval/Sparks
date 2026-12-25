const model = await fetch(new URL(/* @vite-ignore */ '../models/people%20model.bin', import.meta.url))
postMessage((await model.arrayBuffer()).byteLength)
export {}
