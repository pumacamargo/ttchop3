import test from 'node:test'
import assert from 'node:assert/strict'
import { moduleNames, requiredModules } from '../src/lib/modules.js'
test('all 16 ordered modules have three translations and four required steps', () => {
  for (const names of Object.values(moduleNames)) {
    assert.equal(names.length, 16)
    assert.ok(names.every(Boolean))
  }
  assert.deepEqual(requiredModules, [3, 8, 13, 15])
})
