import test from 'node:test'
import assert from 'node:assert/strict'
import { uiMessages } from '../src/lib/ui-i18n.js'
test('all redesigned UI copy and project states exist in three languages', () => {
  for (const language of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(uiMessages[language]).sort(), Object.keys(uiMessages.en).sort())
    for (const [key, value] of Object.entries(uiMessages[language])) {
      if (key === 'states') {
        assert.deepEqual(
          Object.keys(value).sort(),
          ['idea', 'script', 'recorded', 'edited', 'approved', 'published'].sort(),
        )
        assert.ok(Object.values(value).every(Boolean))
      } else assert.equal(typeof value, 'string')
    }
  }
})
