import test from 'node:test'
import assert from 'node:assert/strict'
import {
  breakdownHtml,
  htmlFieldMessages,
  maxHtmlBytes,
  moduleHtmlReference,
  validateHtml,
} from '../src/lib/module-html.js'
import { newPublication } from '../src/lib/project.js'

const file = (name, type, size) => ({ name, type, size })

test('validateHtml accepts .html/.htm (by name or type) and rejects the rest', () => {
  assert.equal(validateHtml(file('desmenuzado.html', '', 100)), null)
  assert.equal(validateHtml(file('desmenuzado.htm', 'text/html', 100)), null)
  assert.equal(validateHtml(file('export', 'text/html', 100)), null)
  assert.equal(validateHtml(file('shot.png', 'image/png', 100)), 'type')
  assert.equal(validateHtml(file('notes.txt', 'text/plain', 100)), 'type')
  assert.equal(validateHtml(file('empty.html', 'text/html', 0)), 'size')
  assert.equal(validateHtml(file('huge.html', 'text/html', maxHtmlBytes + 1)), 'size')
})

test('moduleHtmlReference stores the HTML under this publication and module 4 folder', () => {
  const reference = moduleHtmlReference(
    file('mi-desmenuzado.html', 'text/html', 2048),
    'uid-1',
    'channel-1',
    'pub-1',
    'uuid-1',
  )
  assert.deepEqual(reference, {
    name: 'mi-desmenuzado.html',
    contentType: 'text/html',
    size: 2048,
    storagePath: 'users/uid-1/channels/channel-1/publications/pub-1/modules/4/uuid-1.html',
    status: 'pending',
    downloadUrl: '',
  })
  // A different id cannot collide, and the module folder is always 4 (never 2/5/...).
  assert.notEqual(
    moduleHtmlReference(file('a.html', 'text/html', 1), 'u', 'c', 'p', 'x').storagePath,
    moduleHtmlReference(file('a.html', 'text/html', 1), 'u', 'c', 'p', 'y').storagePath,
  )
  assert.ok(reference.storagePath.includes('/modules/4/'))
})

test('moduleHtmlReference refuses a non-HTML file', () => {
  assert.throws(() => moduleHtmlReference(file('x.png', 'image/png', 10), 'u', 'c', 'p', 'i'))
})

test('breakdownHtml reads the uploaded object and a pasted link, ignores junk', () => {
  const withHtml = (data) => {
    const project = newPublication('QA')
    project.modules['4'] = { status: 'complete', data }
    return project
  }
  assert.deepEqual(
    breakdownHtml(withHtml({ html: { url: 'https://x.test/a.html', name: 'a.html', size: 42 } })),
    { url: 'https://x.test/a.html', name: 'a.html', size: 42 },
  )
  // Legacy/plain shape: a producer typed the link straight into the data.
  assert.deepEqual(
    breakdownHtml(withHtml({ htmlUrl: 'https://x.test/b.html', htmlName: 'b.html', htmlSize: 7 })),
    { url: 'https://x.test/b.html', name: 'b.html', size: 7 },
  )
  assert.equal(breakdownHtml(withHtml({ html: { url: 'not-a-url' } })), null)
  assert.equal(breakdownHtml(withHtml({ htmlUrl: 'NAS/notes.html' })), null)
  assert.equal(breakdownHtml(withHtml({})), null)
})

test('every HTML field message exists in the three languages', () => {
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(htmlFieldMessages[lang]), Object.keys(htmlFieldMessages.en))
    assert.ok(Object.values(htmlFieldMessages[lang]).every(Boolean))
  }
})
