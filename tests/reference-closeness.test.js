import test from 'node:test'
import assert from 'node:assert/strict'
import { referenceCloseness, referenceClosenessMessages } from '../src/lib/reference-closeness.js'
import { channelRecord } from '../src/lib/identity.js'
import { createActions } from '../src/lib/actions.js'
import { moduleAction, duplicatePublication, newPublication } from '../src/lib/project.js'

test('optional percentages preserve explicit zero and reject invalid values', () => {
  for (const empty of [null, undefined, '']) assert.equal(referenceCloseness(empty), null)
  for (const value of [0, 95, 100, 42.5]) assert.equal(referenceCloseness(value), value)
  for (const value of [-1, 101, NaN, Infinity, '95', false]) {
    assert.throws(() => referenceCloseness(value), /Invalid/)
    assert.throws(() => channelRecord({ referenceClosenessPercent: value }), /Invalid/)
    assert.throws(
      () => moduleAction(newPublication('Legacy'), 3, { referenceClosenessPercent: value }),
      /Invalid/,
    )
  }
  assert.equal(channelRecord({}).referenceClosenessPercent, null)
  assert.equal(channelRecord({ referenceClosenessPercent: 0 }).referenceClosenessPercent, 0)
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(
      Object.keys(referenceClosenessMessages[lang]),
      Object.keys(referenceClosenessMessages.en),
    )
    assert.match(referenceClosenessMessages[lang].help, /100%.*0%/)
  }
})

test('new content snapshots channel defaults, edits are independent, duplicates retain override', async () => {
  let saved
  const channel = { referenceClosenessPercent: 95 }
  const actions = createActions(
    async (uid, cid, kind, id, data) => {
      saved = data
      return 'new'
    },
    async (uid, cid) => {
      assert.equal(uid, 'owner')
      assert.equal(cid, 'channel')
      return channel
    },
  )
  await actions.createPublication('owner', 'channel', 'New content')
  assert.equal(saved.modules[3].data.referenceClosenessPercent, 95)
  const edited = moduleAction(saved, 3, { ...saved.modules[3].data, referenceClosenessPercent: 70 })
  assert.equal(edited.modules[3].data.referenceClosenessPercent, 70)
  assert.equal(channel.referenceClosenessPercent, 95)
  channel.referenceClosenessPercent = 0
  assert.equal(saved.modules[3].data.referenceClosenessPercent, 95)
  assert.equal(duplicatePublication(edited).modules[3].data.referenceClosenessPercent, 70)
  await actions.createPublication('owner', 'channel', 'Zero')
  assert.equal(saved.modules[3].data.referenceClosenessPercent, 0)
  delete channel.referenceClosenessPercent
  await actions.createPublication('owner', 'channel', 'Unset')
  assert.equal(saved.modules[3].data.referenceClosenessPercent, null)
})
