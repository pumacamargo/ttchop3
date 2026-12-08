import test from 'node:test'
import assert from 'node:assert/strict'
import { publicationMedia, mediaMessages } from '../src/lib/media.js'
import {
  newPublication,
  moduleAction,
  missingInputs,
  duplicatePublication,
} from '../src/lib/project.js'
import { fields } from '../src/lib/fields.js'
const file = {
  url: 'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/example?alt=media',
  name: 'slide.png',
  kind: 'image',
  width: 1080,
  height: 1920,
  bytes: 42,
}
test('gallery collects only declared producers, preserves order and metadata, never reads notes or paths', () => {
  const modules = Object.fromEntries(
    [2, 5, 12, 13, 6].map((id) => [id, { data: { files: [{ ...file, name: String(id) }] } }]),
  )
  assert.deepEqual(
    publicationMedia(modules).map((f) => f.name),
    ['2', '5', '12', '13'],
  )
  assert.deepEqual(
    publicationMedia({ 2: { data: { path: 'NAS/a.png', files: 'not a list' } } }),
    [],
  )
  assert.deepEqual(publicationMedia(), [])
  assert.deepEqual(
    publicationMedia({
      2: {
        data: {
          files: [
            null,
            {},
            { ...file, url: 'javascript:alert(1)' },
            { ...file, kind: 'audio' },
            file,
          ],
        },
      },
    }),
    [file],
  )
})
test('module 2 files are editable JSON, usable output and reference, with legacy path compatibility', () => {
  const template = fields[2].find((f) => f[0] === 'files')
  assert.equal(template[4], 'json')
  // El ejemplo documenta el `tag` del producto (a qué producto pertenece cada archivo).
  assert.deepEqual(Object.keys(template[5][0]), [
    'url',
    'name',
    'kind',
    'width',
    'height',
    'bytes',
    'tag',
  ])
  const p = moduleAction(
    newPublication('Media'),
    2,
    { url: 'https://example.com/ref', files: [file] },
    'complete',
  )
  assert.deepEqual(missingInputs(p, 3), [])
  assert.deepEqual(missingInputs(p, 4), [])
  assert.deepEqual(duplicatePublication(p).modules[2].data.files, [file])
  assert.throws(() => moduleAction(p, 2, { files: template[5] }, 'skipped'), /output/)
  assert.doesNotThrow(() => moduleAction(p, 2, { path: 'NAS/old.mp4' }, 'skipped'))
})
test('gallery messages have all three translations', () => {
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(mediaMessages[lang]), Object.keys(mediaMessages.en))
    assert.ok(Object.values(mediaMessages[lang]).every(Boolean))
  }
})
