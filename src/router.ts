import { useMemo, useSyncExternalStore } from 'react'

/** The four pages. `strip` is the encoded photo strip after `#/strip/`. */
export type Route = { name: 'home' } | { name: 'booth' } | { name: 'board' } | { name: 'strip'; strip: string }

/** Reads a location hash. Anything unknown is the start page. */
export function parseRoute(hash: string): Route {
  const [, given = '', ...rest] = hash.split('/')
  const name = given.toLowerCase()
  if (name === 'booth' || name === 'board') return { name }
  // Also without a strip after it: whoever opens a broken link gets the page that says so, and not the whole game.
  if (name === 'strip') return { name, strip: rest.join('/') }
  // Codes from before the strips.
  if (name === 'card') return { name: 'strip', strip: '' }
  return { name: 'home' }
}

/** The hash for a page, for links: `<a href={routeHash({ name: 'booth' })}>`. */
export function routeHash(route: Route): string {
  if (route.name === 'home') return '#/'
  return route.name === 'strip' ? `#/strip/${route.strip}` : `#/${route.name}`
}

/** Opens a page and adds it to the browser history. */
export function navigate(route: Route): void {
  location.hash = routeHash(route)
}

const subscribe = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => removeEventListener('hashchange', changed)
}

/** The current page. Re-renders when it changes. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  return useMemo(() => parseRoute(hash), [hash])
}
