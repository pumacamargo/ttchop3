import test from 'node:test'
import assert from 'node:assert/strict'

// Minimal in-memory localStorage so the visual-only toggles can be tested in Node.
const store = new Map()
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
}
const { readToggles, writeToggles, toggleModule, toggleStorageKey } =
  await import('../src/lib/module-toggles.js')

test('toggles start empty per publication and never leak between publications', () => {
  assert.deepEqual(readToggles('pub-a'), [])
  toggleModule('pub-a', 3)
  assert.deepEqual(readToggles('pub-a'), [3])
  assert.deepEqual(readToggles('pub-b'), [])
  assert.deepEqual(readToggles(''), [])
})

test('toggling the same module twice turns it off again', () => {
  toggleModule('pub-c', 5)
  assert.deepEqual(readToggles('pub-c'), [5])
  toggleModule('pub-c', 5)
  assert.deepEqual(readToggles('pub-c'), [])
  assert.equal(localStorage.getItem(toggleStorageKey('pub-c')), null)
})

test('toggles stay sorted and ignore out-of-range or non-integer ids', () => {
  assert.deepEqual(writeToggles('pub-d', [16, 2, 2, 17, 1]), [1, 2, 16, 17])
  assert.deepEqual(writeToggles('pub-e', [0, 18, 1.5, 'x', NaN, 4]), [4])
  assert.deepEqual(readToggles('pub-e'), [4])
})

test('corrupt storage degrades to an empty toggle set', () => {
  localStorage.setItem(toggleStorageKey('pub-f'), '{not json')
  assert.deepEqual(readToggles('pub-f'), [])
  localStorage.setItem(toggleStorageKey('pub-g'), JSON.stringify({ modules: [1] }))
  assert.deepEqual(readToggles('pub-g'), [])
})
