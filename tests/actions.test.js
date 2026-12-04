import test from 'node:test'
import assert from 'node:assert/strict'
import { createActions } from '../src/lib/actions.js'
import { encode, decode, executeAction } from '../scripts/project-action.mjs'
import { newPublication } from '../src/lib/project.js'
test('agent metadata codec round-trips nested Firestore records', () => {
  const value = {
    name: '日本語 / español',
    array: [null, false, 0, 1.25, {}, []],
    nested: { path: 'NAS/a.mp4' },
  }
  assert.deepEqual(decode(encode(value)), value)
  assert.throws(() => encode(undefined), /Unsupported/)
})
test('agent actions share defaults, module validation and restricted metadata', async () => {
  const writes = []
  const actions = createActions(async (...args) => {
    writes.push(args)
    return 'new-id'
  })
  assert.equal(await actions.createPublication('uid', 'channel', 'Project'), 'new-id')
  assert.equal(writes[0][4].modules[3].data.resolution, '1080x1920')
  const p = { ...newPublication('Project'), id: 'existing' }
  const next = await actions.updateModule(
    'uid',
    'channel',
    p,
    8,
    { theme: 'Concept', versions: [{ id: 'v1', script: 'Work' }] },
    'complete',
    { notes: 'Note', published: true, metrics: [{ sales: 999 }], status: 'script' },
  )
  assert.equal(next.notes, 'Note')
  assert.equal(next.published, false)
  assert.deepEqual(next.metrics, [])
  assert.equal(writes[1][5], p.updatedAt)
  await assert.rejects(actions.updateModule('uid', 'channel', p, 3, {}, 'skipped'), /Required/)
})
test('agent CLI rejects invalid paths or missing token before any network call', async () => {
  await assert.rejects(
    executeAction({ channelId: '../another' }, { TTCHOP3_UID: 'user', TTCHOP3_ID_TOKEN: 'unused' }),
    /Invalid document identifier/,
  )
  await assert.rejects(executeAction({ channelId: 'channel' }, { TTCHOP3_UID: 'user' }), /required/)
})
