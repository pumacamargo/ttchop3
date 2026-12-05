import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRoute, routePath } from '../src/lib/routing.js'

const routes = [
  '/',
  '/channels',
  '/tasks',
  '/analytics',
  '/settings',
  '/channel/abc',
  ...['publications', 'references', 'products', 'tasks', 'identity', 'settings'].map(
    (section) => `/channel/abc/${section}`,
  ),
  '/channel/abc/publication/xyz',
]
for (const path of routes) {
  test(`route round-trip: ${path}`, () => {
    const route = parseRoute(path)
    assert.equal(route.invalid, undefined)
    assert.equal(routePath(route), path)
  })
}
test('IDs are decoded once and encoded as path segments', () => {
  const route = { channel: 'canal 日本 %', selected: 'contenido #1' }
  assert.deepEqual(parseRoute(routePath(route)), { ...route, section: 'overview' })
})
test('unknown paths, malformed encodings and invalid document IDs are rejected', () => {
  for (const path of [
    '/unknown',
    '/channel',
    '/channel/',
    '/channel/x/nope',
    '/channel/x/publication',
    '/channel/x/publication/',
    '/channel/%2f',
    '/channel/%00',
    '/channel/%E0%A4%A',
    '/channel/..',
    '/channel/x/publication/%2F',
    '/channel/x/publication/y/extra',
  ])
    assert.equal(parseRoute(path).invalid, true, path)
})
