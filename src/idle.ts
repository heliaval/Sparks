/** Waits until the page has a moment to spare, at most a fifth of a second. Safari has no such moment to offer and goes on at once. */
export const idle = () =>
  new Promise<void>((done) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => done(), { timeout: 200 })
    else setTimeout(done)
  })
