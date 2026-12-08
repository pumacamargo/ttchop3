import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRecording,
  mappingFromRows,
  mappingMessages,
  mappingRows,
  maxVideoBytes,
  moduleRecordingReference,
  parseShotVariant,
  recordingMessages,
  shotNumbers,
  validateVideo,
} from '../src/lib/recordings.js'
import { newPublication } from '../src/lib/project.js'

const file = (name, type, size, lastModified) => ({ name, type, size, lastModified })

test('validateVideo accepts video files (by name or type) and rejects the rest', () => {
  assert.equal(validateVideo(file('01A.mp4', '', 1024)), null)
  assert.equal(validateVideo(file('clip.mov', 'video/quicktime', 1024)), null)
  assert.equal(validateVideo(file('take', 'video/webm', 1024)), null)
  assert.equal(validateVideo(file('poster.jpg', 'image/jpeg', 1024)), 'type')
  assert.equal(validateVideo(file('notes.txt', 'text/plain', 1024)), 'type')
  assert.equal(validateVideo(file('empty.mp4', 'video/mp4', 0)), 'size')
  assert.equal(validateVideo(file('huge.mp4', 'video/mp4', maxVideoBytes + 1)), 'size')
})

test('parseShotVariant reads Arturo’s 01A.mp4 convention, ignores anything else', () => {
  assert.deepEqual(parseShotVariant('01A.mp4'), { shot: 1, variant: 'A' })
  assert.deepEqual(parseShotVariant('12B_take.mov'), { shot: 12, variant: 'B' })
  assert.deepEqual(parseShotVariant('3 c.mp4'), { shot: 3, variant: 'C' })
  assert.deepEqual(parseShotVariant('/videos/07d.webm'), { shot: 7, variant: 'D' })
  assert.equal(parseShotVariant('shot1A.mp4'), null)
  assert.equal(parseShotVariant('grabacion-final.mp4'), null)
  assert.equal(parseShotVariant(''), null)
})

test('moduleRecordingReference stores the video under this publication and module 5 folder', () => {
  const reference = moduleRecordingReference(
    file('01A.mp4', 'video/mp4', 4096),
    'uid-1',
    'channel-1',
    'pub-1',
    'uuid-1',
  )
  assert.deepEqual(reference, {
    name: '01A.mp4',
    contentType: 'video/mp4',
    size: 4096,
    storagePath: 'users/uid-1/channels/channel-1/publications/pub-1/modules/5/uuid-1.mp4',
    status: 'pending',
    downloadUrl: '',
  })
  // The module folder is always 5 (never 2/4/...), and a different id cannot collide.
  assert.ok(reference.storagePath.includes('/modules/5/'))
  assert.notEqual(
    moduleRecordingReference(file('a.mp4', 'video/mp4', 1), 'u', 'c', 'p', 'x').storagePath,
    moduleRecordingReference(file('a.mp4', 'video/mp4', 1), 'u', 'c', 'p', 'y').storagePath,
  )
})

test('moduleRecordingReference refuses a non-video file', () => {
  assert.throws(() => moduleRecordingReference(file('x.png', 'image/png', 10), 'u', 'c', 'p', 'i'))
})

test('buildRecording fills size, resolution, duration and date from the file itself', () => {
  const recorded = buildRecording(
    file('01A.mp4', 'video/mp4', 5 * 1024 * 1024, 1_700_000_000_000),
    {
      url: 'https://storage.example.com/modules/5/abc.mp4',
      width: 1080,
      height: 1920,
      duration: 12.34,
      shot: 1,
      variant: 'a',
    },
  )
  assert.deepEqual(recorded, {
    tag: '',
    path: 'https://storage.example.com/modules/5/abc.mp4',
    name: '01A.mp4',
    shot: 1,
    variant: 'A',
    date: new Date(1_700_000_000_000).toISOString(),
    size: 5 * 1024 * 1024,
    resolution: '1080x1920',
    duration: 12.3,
  })
  // A probe that could not read the video leaves honest empty values, never invented ones.
  const unknown = buildRecording(file('clip.mov', 'video/quicktime', 2048), {
    url: 'https://storage.example.com/modules/5/def.mov',
    shot: '',
    variant: '',
  })
  assert.equal(unknown.resolution, '')
  assert.equal(unknown.duration, 0)
  assert.equal(unknown.shot, '')
  assert.equal(unknown.size, 2048)
})

test('shotNumbers lists the shots of module 4 plus those the recordings carry', () => {
  const project = newPublication('QA')
  project.modules['4'] = { data: { shots: [{ number: 2 }, { number: 1 }] } }
  project.modules['5'] = { data: { recordings: [{ shot: 3 }, { shot: 1 }, {}] } }
  assert.deepEqual(shotNumbers(project), [1, 2, 3])
})

test('mappingRows relates every recording to a shot and keeps prior manual edits', () => {
  const project = newPublication('QA')
  project.modules['4'] = { data: { shots: [{ number: 1 }, { number: 2 }] } }
  project.modules['5'] = {
    data: {
      recordings: [
        { path: 'https://storage.example.com/modules/5/a.mp4', name: '01A.mp4', shot: 1 },
        { path: 'https://storage.example.com/modules/5/b.mp4', name: '02B.mp4', shot: 2 },
      ],
    },
  }
  const previous = [
    {
      shot: 2,
      path: 'https://storage.example.com/modules/5/b.mp4',
      finalName: 'toma-2-final.mp4',
      approvedBy: 'Arturo',
      corrections: ['trim'],
    },
    { shot: 9, path: 'https://nas/legacy.mp4', finalName: 'vieja.mp4' },
  ]
  const rows = mappingRows(project, previous)
  assert.equal(rows.length, 3)
  // Row 1 falls back to the recording's own shot/name.
  assert.equal(rows[0].shot, 1)
  assert.deepEqual(rows[0].shotOptions, [1, 2])
  // Row 2 keeps the manual edits and the corrections list.
  assert.deepEqual(rows[1].shot, 2)
  assert.equal(rows[1].finalName, 'toma-2-final.mp4')
  assert.equal(rows[1].approvedBy, 'Arturo')
  assert.deepEqual(rows[1].corrections, ['trim'])
  // The mapping whose file left module 5 stays visible as a legacy row.
  assert.equal(rows[2].legacy, true)
  assert.equal(rows[2].path, 'https://nas/legacy.mp4')
})

test('mappingFromRows rebuilds the stored mapping shape without inventing a shot', () => {
  const stored = mappingFromRows([
    { shot: 1, path: 'https://x/a.mp4', finalName: 'a.mp4', approvedBy: 'A', corrections: [] },
    { shot: '', path: 'https://x/b.mp4', finalName: '', approvedBy: '' },
  ])
  assert.deepEqual(stored, [
    { shot: 1, path: 'https://x/a.mp4', finalName: 'a.mp4', approvedBy: 'A', corrections: [] },
    { shot: '', path: 'https://x/b.mp4', finalName: '', approvedBy: '', corrections: [] },
  ])
})

test('every recordings and mapping message exists in the three languages', () => {
  for (const messages of [recordingMessages, mappingMessages]) {
    for (const lang of ['en', 'es', 'ja']) {
      assert.deepEqual(Object.keys(messages[lang]), Object.keys(messages.en))
      assert.ok(Object.values(messages[lang]).every(Boolean))
    }
  }
})

// Cada grabación lleva el tag del producto al que pertenece: con el mismo video base
// (caso multiproducto) es lo que dice de qué producto es cada archivo.
test('el tag del producto se guarda con la grabación', () => {
  const recorded = buildRecording(file('03B.mp4', 'video/mp4', 1024), {
    url: 'https://storage.example.com/modules/5/x.mp4',
    shot: 3,
    variant: 'b',
    tag: '  rasuradora cromada  ',
  })
  assert.equal(recorded.tag, 'rasuradora cromada')
  assert.equal(recorded.shot, 3)
  assert.equal(recorded.variant, 'B')
})
