import test from 'node:test'
import assert from 'node:assert/strict'
import {
  moduleSummary,
  collectMedia,
  mediaItem,
  mediaKindFromUrl,
  moduleViewMessages,
} from '../src/lib/module-content.js'
import { newPublication } from '../src/lib/project.js'

const withData = (n, data) => {
  const project = newPublication('QA')
  project.modules[String(n)] = { status: 'complete', data }
  return project
}
const image = (name) => ({
  url: `https://storage.example.com/${name}.png`,
  name,
  kind: 'image',
  width: 1080,
  height: 1920,
  bytes: 10,
})
const video = (name) => ({
  url: `https://storage.example.com/${name}.mp4`,
  name,
  kind: 'video',
  width: 1080,
  height: 1920,
  bytes: 10,
})

test('media helpers detect kind from the URL and reject non-http values', () => {
  assert.equal(mediaKindFromUrl('https://x.test/a.MP4'), 'video')
  assert.equal(mediaKindFromUrl('https://x.test/a.jpeg'), 'image')
  assert.equal(mediaKindFromUrl('https://x.test/a.mp3'), 'audio')
  assert.equal(mediaKindFromUrl('NAS/plain/path.mp4'), '')
  assert.equal(mediaItem('NAS/plain.mp4'), null)
  assert.deepEqual(mediaItem('https://x.test/a.mp4', 'a'), {
    url: 'https://x.test/a.mp4',
    name: 'a',
    kind: 'video',
  })
})

test('collectMedia gathers every stored shape, keeps order and de-duplicates', () => {
  const items = collectMedia({
    files: [image('one'), video('clip')],
    image: 'https://storage.example.com/product.png',
    recordings: [{ path: 'https://storage.example.com/shot.mp4', shot: 1 }],
    mapping: [{ path: 'https://storage.example.com/final.mp4', finalName: 'final.mp4' }],
    shots: [{ number: 2, frames: ['https://storage.example.com/frame.png'] }],
    path: 'https://storage.example.com/last.mp4',
    ignored: 'NAS/not-a-url',
  })
  assert.deepEqual(
    items.map((item) => item.url),
    [
      'https://storage.example.com/one.png',
      'https://storage.example.com/clip.mp4',
      'https://storage.example.com/product.png',
      'https://storage.example.com/shot.mp4',
      'https://storage.example.com/final.mp4',
      'https://storage.example.com/frame.png',
      'https://storage.example.com/last.mp4',
    ],
  )
  assert.deepEqual(collectMedia({ files: [image('dup'), image('dup')] }).length, 1)
})

test('module 1 lists only proposed http links', () => {
  const summary = moduleSummary(
    1,
    withData(1, {
      candidates: [
        { url: 'https://www.tiktok.com/@a/video/1', platform: 'tiktok', account: 'a' },
        { url: 'not-a-url' },
      ],
    }),
  )
  assert.deepEqual(summary.links, [
    { url: 'https://www.tiktok.com/@a/video/1', label: 'tiktok · a' },
  ])
})

test('module 3 shows only the short media facts that exist', () => {
  assert.deepEqual(moduleSummary(3, withData(3, { type: 'video', resolution: '1080x1920' })).rows, [
    ['mediaType', 'video'],
    ['resolution', '1080x1920'],
  ])
  assert.deepEqual(moduleSummary(3, withData(3, {})).rows, [])
})

test('module 4 shows shot thumbnails plus the script paragraph', () => {
  const summary = moduleSummary(
    4,
    withData(4, {
      shots: [{ number: 1, frames: ['https://storage.example.com/f1.mp4'] }],
      transcription: 'Hola mundo',
    }),
  )
  assert.deepEqual(
    summary.media.map((m) => m.url),
    ['https://storage.example.com/f1.mp4'],
  )
  assert.deepEqual(summary.text, ['Hola mundo'])
})

test('module 15 shows title and description, module 16 shows status and URL', () => {
  assert.deepEqual(moduleSummary(15, withData(15, { title: 'T', description: 'D' })).text, [
    'T',
    'D',
  ])
  const project = withData(16, { url: 'https://post.example.com/1' })
  project.published = true
  assert.deepEqual(moduleSummary(16, project).rows, [
    ['status', 'published'],
    ['url', 'https://post.example.com/1'],
  ])
})

test('every module view message exists in the three languages', () => {
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(moduleViewMessages[lang]), Object.keys(moduleViewMessages.en))
    assert.ok(Object.values(moduleViewMessages[lang]).every(Boolean))
  }
})

test('module 4 shot frames keep their own kind instead of forcing video', () => {
  const summary = moduleSummary(
    4,
    withData(4, {
      shots: [
        {
          number: 1,
          frames: ['https://storage.example.com/frame.jpg', 'https://storage.example.com/clip.mp4'],
        },
        {
          number: 2,
          frames: [
            { url: 'https://storage.example.com/anim.gif' },
            { url: 'https://storage.example.com/explicit.webm', kind: 'video' },
            { url: 'https://storage.example.com/unknown.mp4', kind: 'nope' },
          ],
        },
      ],
    }),
  )
  assert.deepEqual(
    summary.media.map((m) => [m.url, m.kind]),
    [
      ['https://storage.example.com/frame.jpg', 'image'],
      ['https://storage.example.com/clip.mp4', 'video'],
      ['https://storage.example.com/anim.gif', 'image'],
      ['https://storage.example.com/explicit.webm', 'video'],
      ['https://storage.example.com/unknown.mp4', 'video'],
    ],
  )
})

test('collectMedia returns shot frames as images when their URLs are images', () => {
  const items = collectMedia({
    shots: [
      {
        number: 1,
        frames: ['https://storage.example.com/a.jpg', 'https://storage.example.com/b.png'],
      },
      {
        number: 2,
        frames: [
          { url: 'https://storage.example.com/c.gif' },
          { url: 'https://storage.example.com/d.png', kind: 'image' },
        ],
      },
    ],
  })
  assert.deepEqual(
    items.map((item) => item.kind),
    ['image', 'image', 'image', 'image'],
  )
})
