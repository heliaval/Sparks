import { expect, test } from 'vitest'
import { parseRoute, routeHash, type Route } from './router'

test.each<Route>([{ name: 'home' }, { name: 'booth' }, { name: 'board' }, { name: 'strip', strip: 'AB1' }])(
  'the link to $name leads back to it',
  (route) => expect(parseRoute(routeHash(route))).toEqual(route),
)

test.each(['', '#', '#/', '#/nowhere', '#booth'])('%j is the start page', (hash) => {
  expect(parseRoute(hash)).toEqual({ name: 'home' })
})

test('a broken or old link opens the strip page, which finds nothing in it, and capitals do no harm', () => {
  for (const hash of ['#/strip', '#/strip/', '#/STRIP/']) expect(parseRoute(hash)).toEqual({ name: 'strip', strip: '' })
  expect(parseRoute('#/Strip/AB1')).toEqual({ name: 'strip', strip: 'AB1' })
  expect(parseRoute('#/card/ABC')).toEqual({ name: 'strip', strip: '' })
})
