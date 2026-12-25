/**
 * Stores the whole app for use without a network. Call it once, as the page opens and before any round.
 *
 * A newer version is stored in the background and waits. It takes over only here, when this window is the
 * only one open: the page then reloads once. A round, or a second screen, never changes underneath the players.
 */
export async function startOffline(): Promise<void> {
  if (import.meta.env.MODE !== 'production' || !('serviceWorker' in navigator)) return
  try {
    const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    if (!registration.waiting || !navigator.serviceWorker.controller) return
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    registration.waiting.postMessage('takeOver')
  } catch {
    // The game works without it, only not offline.
  }
}
