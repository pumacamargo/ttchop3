import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newPublication,
  duplicatePublication,
  moduleAction,
  missingInputs,
} from '../src/lib/project.js'
import { fields } from '../src/lib/fields.js'
import { workspaceMessages, inputLabels } from '../src/lib/workspace-i18n.js'
test('new draft contains 16 modules, no results and editable placeholders', () => {
  const p = newPublication('Test', 'date')
  assert.equal(Object.keys(p.modules).length, 16)
  assert.equal(p.createdAt, 'date')
  assert.deepEqual(p.metrics, [])
  assert.equal(p.published, false)
  assert.equal(p.modules[3].status, 'pending')
})
test('required modules never skip; incomplete drafts can be saved', () => {
  const p = newPublication('Test')
  for (const n of [3, 8, 13, 15]) assert.throws(() => moduleAction(p, n, {}, 'skipped'), /Required/)
  assert.doesNotThrow(() => moduleAction(p, 3, {}))
  assert.throws(() => moduleAction(p, 3, { name: 'Name' }, 'complete'), /Missing/)
  assert.doesNotThrow(() => moduleAction(p, 3, { name: 'Name', script: 'Provided' }, 'complete'))
})
test('optional modules can be bypassed by supplying their actual output', () => {
  const p = newPublication('Test')
  assert.throws(() => moduleAction(p, 2, { url: 'https://example.com' }, 'skipped'), /output/)
  const next = moduleAction(p, 2, { path: 'NAS/ref.mp4' }, 'skipped')
  assert.deepEqual(missingInputs(next, 3), [])
  assert.deepEqual(missingInputs(next, 4), [])
  assert.deepEqual(missingInputs(p, 7), ['shots', 'recordings'])
})
test('completing scripts checks concept, script output and approved version', () => {
  const p = newPublication('Test')
  assert.throws(() => moduleAction(p, 8, { theme: 'Concept' }, 'complete'), /output/)
  assert.throws(
    () =>
      moduleAction(
        p,
        8,
        { theme: 'Concept', versions: [{ id: 'v1', script: 'Hi' }], approvedVersion: 'v2' },
        'complete',
      ),
    /Unknown/,
  )
  assert.doesNotThrow(() =>
    moduleAction(
      p,
      8,
      { theme: 'Concept', versions: [{ id: 'v1', script: 'Hi' }], approvedVersion: 'v1' },
      'complete',
    ),
  )
})
test('duplicates copy work and paths but strip identity, results, spending and publication', () => {
  let p = newPublication('Original', 'old')
  p.id = 'original'
  p.modules[4].data = { shots: [{ path: 'NAS/shot.mp4' }] }
  p.modules[8].data = { versions: [{ id: 'v1', script: 'Work' }] }
  p = moduleAction(
    p,
    15,
    { url: 'https://tiktok.com/post', postId: '123', date: 'old' },
    'complete',
  )
  p.metrics = [{ date: 'old', sales: 10 }]
  p.costs = [{ credits: 10 }]
  p.modules[16] = { status: 'complete', data: { results: 10 } }
  const copy = duplicatePublication(p, 'copia', 'new')
  assert.equal(copy.name, 'Original (copia)')
  assert.equal(copy.createdAt, 'new')
  assert.equal(copy.updatedAt, 'new')
  assert.equal(copy.id, undefined)
  assert.equal(copy.published, false)
  assert.equal(copy.postUrl, '')
  assert.equal(copy.postId, '')
  assert.equal(copy.publishedAt, null)
  assert.deepEqual(copy.metrics, [])
  assert.deepEqual(copy.costs, [])
  assert.deepEqual(copy.modules[15], { status: 'pending', data: {} })
  assert.deepEqual(copy.modules[16], { status: 'pending', data: {} })
  assert.deepEqual(copy.modules[4], p.modules[4])
  assert.deepEqual(copy.modules[8], p.modules[8])
  copy.modules[4].data.shots[0].path = 'new'
  assert.equal(p.modules[4].data.shots[0].path, 'NAS/shot.mp4')
})
test('all field labels and workspace messages are translated', () => {
  for (const list of Object.values(fields))
    for (const field of list) for (const i of [1, 2, 3]) assert.ok(field[i])
  for (const lang of ['en', 'es', 'ja']) {
    assert.ok(Object.values(workspaceMessages[lang]).every(Boolean))
    assert.deepEqual(Object.keys(inputLabels[lang]), Object.keys(inputLabels.en))
  }
})
test('empty structured templates cannot unlock or complete modules', () => {
  const p = newPublication('Test')
  for (const [n, data] of [
    [1, { candidates: [{ url: '' }] }],
    [4, { shots: [{ number: 1, description: '' }] }],
    [5, { recordings: [{ path: '' }] }],
    [7, { mapping: [{ path: '' }] }],
  ])
    assert.throws(() => moduleAction(p, n, data, 'skipped'), /output/)
  assert.throws(
    () =>
      moduleAction(p, 8, { theme: 'Concept', versions: [{ id: 'v1', script: '' }] }, 'complete'),
    /output/,
  )
  assert.throws(() => moduleAction(p, 15, { url: 'not-a-url' }, 'complete'), /output/)
  p.modules[8].data = { versions: [{ id: 'v1', script: '' }] }
  assert.deepEqual(missingInputs(p, 9), ['script'])
})
test('unpublishing clears URLs and restores an unpublished lifecycle state', () => {
  let p = moduleAction(newPublication('Test'), 15, { url: 'https://tiktok.com/post' }, 'complete')
  p.status = 'published'
  p = moduleAction(p, 15, {}, 'pending')
  assert.equal(p.published, false)
  assert.equal(p.status, 'idea')
  assert.equal(p.postUrl, '')
})
test('a maximum-length name remains duplicable', () => {
  assert.equal(duplicatePublication(newPublication('x'.repeat(200)), 'copia').name.length, 200)
})
