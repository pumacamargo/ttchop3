import test from 'node:test'
import assert from 'node:assert/strict'
import { copyText } from '../src/lib/clipboard.js'

// A document just big enough for the legacy path: it records what was appended so
// the test can check the textarea is removed again.
function fakeDocument(execResult) {
  const appended = []
  return {
    appended,
    document: {
      body: {
        appendChild: (node) => appended.push(node),
        removeChild: (node) => appended.splice(appended.indexOf(node), 1),
      },
      createElement: () => ({ value: '', style: {}, setAttribute() {}, select() {} }),
      execCommand: (command) => {
        assert.equal(command, 'copy')
        return execResult
      },
    },
  }
}

test('copyText uses the async clipboard api when it is available', async () => {
  const written = []
  const env = { navigator: { clipboard: { writeText: async (value) => written.push(value) } } }
  assert.equal(await copyText(' 1729000000000000001 ', env), true)
  assert.deepEqual(written, ['1729000000000000001'])
})

test('copyText falls back to execCommand when the clipboard api rejects or is missing', async () => {
  const rejected = fakeDocument(true)
  const env = {
    navigator: {
      clipboard: {
        writeText: async () => {
          throw new Error('document is not focused')
        },
      },
    },
    document: rejected.document,
  }
  assert.equal(await copyText('1729000000000000001', env), true)
  // The textarea is cleaned up again: a tap never leaves nodes behind.
  assert.deepEqual(rejected.appended, [])

  const missing = fakeDocument(false)
  assert.equal(await copyText('1729000000000000001', { document: missing.document }), false)
  assert.deepEqual(missing.appended, [])
})

test('the legacy path counts a missing `false` as a copy, because some browsers answer undefined', async () => {
  const element = () => ({ value: '', style: {}, setAttribute() {}, select() {} })
  const document = {
    body: { appendChild() {}, removeChild() {} },
    createElement: element,
  }
  assert.equal(
    await copyText('1729', { document: { ...document, execCommand: () => undefined } }),
    true,
  )
  assert.equal(
    await copyText('1729', { document: { ...document, execCommand: () => false } }),
    false,
  )
})

test('copyText copies nothing without an id and never throws', async () => {
  const env = { navigator: { clipboard: { writeText: async () => {} } } }
  for (const empty of ['', '   ', null, undefined, 42, {}])
    assert.equal(await copyText(empty, env), false)
  // No navigator and no document at all.
  assert.equal(await copyText('1729', {}), false)
  // A document that cannot even create the textarea is not an error either.
  const broken = {
    document: {
      body: {},
      createElement: () => {
        throw new Error('no dom')
      },
    },
  }
  assert.equal(await copyText('1729', broken), false)
})
