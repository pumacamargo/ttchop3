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

for (const file of ['firestore.rules', 'storage.rules']) {
  test(`${file} denies all client access during Phase 0`, () => {
    const source = read(file).replace(/\/\/[^\n]*/g, '')
    assert.match(source, /rules_version = '2'/)
    const grants = source.match(/allow\s+[^;]+;/g)
    assert.deepEqual(grants, ['allow read, write: if false;'])
  })
}
