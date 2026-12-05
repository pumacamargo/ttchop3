import test from 'node:test'
import assert from 'node:assert/strict'
import { navigationMessages } from '../src/lib/navigation-i18n.js'

test('all three workspace levels have honest placeholder copy in every language', () => {
  for (const language of ['en', 'es', 'ja']) {
    assert.deepEqual(
      Object.keys(navigationMessages[language]).sort(),
      Object.keys(navigationMessages.en).sort(),
    )
    assert.ok(
      Object.values(navigationMessages[language]).every(
        (value) => typeof value === 'string' && value.trim(),
      ),
    )
  }
  assert.match(navigationMessages.en.analyticsHelp, /not defined yet/)
  assert.match(navigationMessages.en.analyticsHelp, /no metrics are shown/)
})
