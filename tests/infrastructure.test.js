import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
test('Firebase deployment is scoped to ttchop3 with SPA hosting', () => {
  assert.equal(JSON.parse(read('.firebaserc')).projects.default, 'ttchop3')
  const config = JSON.parse(read('firebase.json'))
  assert.equal(config.hosting.site, 'ttchop3')
  assert.equal(config.hosting.public, 'dist')
  assert.deepEqual(config.hosting.rewrites, [{ source: '**', destination: '/index.html' }])
  assert.equal(config.firestore.rules, 'firestore.rules')
  assert.equal(config.storage.rules, 'storage.rules')
})
test('Storage stays closed until a bucket is explicitly approved', () => {
  const source = read('storage.rules').replace(/\/\/[^\n]*/g, '')
  assert.deepEqual(source.match(/allow\s+[^;]+;/g), ['allow read, write: if false;'])
})
test('Firestore uses authenticated path ownership, not a global open wildcard', () => {
  const source = read('firestore.rules')
  assert.match(source, /request.auth.uid == uid/)
  assert.doesNotMatch(source, /allow[^;]+if true/)
})
