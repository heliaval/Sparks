import { expect, test } from 'vitest'
import page from '../index.html?raw'
import { NAME } from './name'

test('the page has the same name as the game', () => {
  expect(/<title>(.*)<\/title>/.exec(page)![1]).toBe(NAME)
  expect(/property="og:title" content="(.*?)"/.exec(page)![1]).toBe(NAME)
  expect(page).not.toMatch(/spark catchers/i)
})
