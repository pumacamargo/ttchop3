import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  moduleSummary,
  collectMedia,
  mediaItem,
  mediaKindFromUrl,
  moduleViewMessages,
  productThumbnail,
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

// Module 6 (Definir producto): a thumbnail of the product the producer defined, with
// the name underneath. An empty image is no product at all, so nothing is painted.
test('module 6 shows the product thumbnail only when an image is stored', () => {
  const full = moduleSummary(
    6,
    withData(6, { image: 'https://storage.example.com/product.png', name: 'Enchenal Lab' }),
  )
  assert.deepEqual(full.product, {
    image: 'https://storage.example.com/product.png',
    name: 'Enchenal Lab',
  })
  assert.equal(full.media, undefined)

  // No http image: no product, no frame, no hole (the usual case for most publications).
  for (const data of [{}, { name: 'Sin imagen' }, { image: '' }, { image: 'NAS/product.png' }])
    assert.equal(moduleSummary(6, withData(6, data)).product, null)

  // The image alone (no name) is still a product; the name is optional.
  assert.deepEqual(productThumbnail({ image: 'https://x.test/p.jpg' }), {
    image: 'https://x.test/p.jpg',
    name: '',
  })
})

test('every module view message exists in the three languages', () => {
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(moduleViewMessages[lang]), Object.keys(moduleViewMessages.en))
    assert.ok(Object.values(moduleViewMessages[lang]).every(Boolean))
  }
})

test('module 4 frames take their own kind or their extension, never a forced video', () => {
  const frames = [
    'https://storage.example.com/toma-01.jpg',
    'https://storage.example.com/toma-02.mp4',
    { url: 'https://storage.example.com/toma-03.png', kind: 'image' },
    { url: 'https://storage.example.com/toma-04.mp4', kind: 'video' },
    { url: 'https://storage.example.com/toma-05.jpg', kind: 'not-a-kind' },
  ]
  const esperado = ['image', 'video', 'image', 'video', 'image']
  const summary = moduleSummary(4, withData(4, { shots: [{ number: 1, frames }] }))
  assert.deepEqual(
    summary.media.map((m) => m.kind),
    esperado,
  )
  const collected = collectMedia({ shots: [{ number: 1, frames }] })
  assert.deepEqual(
    collected.map((m) => m.kind),
    esperado,
  )
})

// A real carousel publication stores the breakdown in data.carousel, not in shots.
// Regression: the old single branch read only shots/transcription and painted the
// "no data yet" notice while the breakdown sat hidden in Advanced.
const carouselFixture = () => ({
  format: {
    contentSlideCount: 2,
    width: 1080,
    height: 1350,
    backgroundRepetition: 'QA: mismo fondo oscuro en ambos slides',
    ignoredSlides: 'QA: el slide 9 solo repetía el CTA',
  },
  slides: [
    {
      number: 1,
      narrativeRole: 'hook',
      background: { description: 'QA fondo', repetition: 'se repite' },
      text: { original: 'Original uno\nsegunda línea', translation: 'First line' },
      details: '',
    },
    {
      number: 2,
      narrativeRole: 'cierre-CTA',
      background: { description: '', repetition: '' },
      text: { original: 'Cierre original', translation: 'Closing line' },
      details: '',
    },
  ],
  narrativeArc: { sequence: 'QA: gancho → cierre', hook: 'Slide 1', closing: 'Slide 2' },
})

test('module 4 shows the carousel breakdown instead of an empty view', () => {
  const project = withData(4, { carousel: carouselFixture() })
  project.modules['3'] = { status: 'complete', data: { type: 'carousel' } }
  const summary = moduleSummary(4, project)
  // The bug: these were both empty, so ModuleSection painted "no data yet".
  assert.ok(summary.rows.length > 0, 'carousel rows must not be empty')
  assert.ok(summary.text.length > 0, 'carousel slide lines must not be empty')
  assert.equal(summary.media, undefined)
  assert.deepEqual(
    summary.rows.find(([key]) => key === 'contentSlides'),
    ['contentSlides', 2],
  )
  assert.deepEqual(
    summary.rows.find(([key]) => key === 'slideSize'),
    ['slideSize', '1080×1350'],
  )
  assert.deepEqual(
    summary.rows.find(([key]) => key === 'arcSequence'),
    ['arcSequence', 'QA: gancho → cierre'],
  )
  // One line per slide, with the multiline original preserved and its translation.
  assert.equal(summary.text.length, 2)
  assert.ok(summary.text[0].startsWith('1 · hook'))
  assert.ok(summary.text[0].includes('Original uno\nsegunda línea'))
  assert.ok(summary.text[0].includes('First line'))
  assert.ok(summary.text[1].includes('cierre-CTA'))
  assert.ok(summary.text[1].includes('Closing line'))
})

test('module 4 reads data.carousel even when module 3 has no declared type', () => {
  const project = withData(4, { carousel: carouselFixture() })
  const summary = moduleSummary(4, project)
  assert.equal(summary.text.length, 2)
  assert.ok(summary.rows.length > 0)
})

test('module 4 keeps the video shape when the module is a video', () => {
  const project = withData(4, {
    shots: [{ number: 1, frames: ['https://storage.example.com/f1.mp4'] }],
    transcription: 'Hola mundo',
    // A leftover carousel breakdown from switching types must not hijack the view.
    carousel: carouselFixture(),
  })
  project.modules['3'] = { status: 'complete', data: { type: 'video' } }
  const summary = moduleSummary(4, project)
  assert.deepEqual(
    summary.media.map((m) => m.url),
    ['https://storage.example.com/f1.mp4'],
  )
  assert.deepEqual(summary.text, ['Hola mundo'])
  assert.equal(summary.rows, undefined)
})

test('carousel slide labels are localized in the three languages', () => {
  const project = withData(4, { carousel: carouselFixture() })
  project.modules['3'] = { status: 'complete', data: { type: 'carousel' } }
  assert.ok(moduleSummary(4, project, 'en').text[0].includes('Original:'))
  assert.ok(moduleSummary(4, project, 'es').text[0].includes('Original:'))
  assert.ok(moduleSummary(4, project, 'ja').text[0].includes('原文:'))
})

// The breakdown HTML (uploaded or pasted) is surfaced by module 4 so ModuleSection can
// paint a visible link in the readable-text zone, under the transcription. Without it the
// summary exposes nothing.
test('module 4 exposes the breakdown HTML link for the standard view', () => {
  const project = withData(4, {
    shots: [{ number: 1, frames: ['https://storage.example.com/f1.mp4'] }],
    html: {
      url: 'https://storage.example.com/desmenuzado.html',
      name: 'desmenuzado.html',
      size: 1234,
    },
  })
  project.modules['3'] = { status: 'complete', data: { type: 'video' } }
  const summary = moduleSummary(4, project)
  assert.deepEqual(summary.html, {
    url: 'https://storage.example.com/desmenuzado.html',
    name: 'desmenuzado.html',
    size: 1234,
  })
  assert.ok(summary.media.length > 0, 'the shots strip is still there')

  // A carousel breakdown carries the same link.
  const carousel = withData(4, {
    carousel: carouselFixture(),
    html: { url: 'https://storage.example.com/carrusel.html', name: '', size: 0 },
  })
  carousel.modules['3'] = { status: 'complete', data: { type: 'carousel' } }
  assert.equal(moduleSummary(4, carousel).html.url, 'https://storage.example.com/carrusel.html')

  // No HTML recorded: nothing to paint (no empty holes).
  const bare = withData(4, { shots: [{ number: 1, frames: ['https://x.test/f.png'] }] })
  assert.equal(moduleSummary(4, bare).html, null)
})

// Where the link is actually painted. The standard view must render the breakdown-HTML
// link in the readable-text zone — right after the transcription paragraph — and never
// inside the shots row, and only when the summary carries an HTML URL (no empty holes).
const moduleSection = readFileSync(
  new URL('../src/components/ModuleSection.jsx', import.meta.url),
  'utf8',
)

test('module 4 paints the breakdown-HTML link in the text zone, under the transcription', () => {
  const linkIndex = moduleSection.indexOf('<BreakdownHtmlLink')
  const textIndex = moduleSection.indexOf('className="module-text"')
  assert.ok(linkIndex !== -1, 'the standard view renders the breakdown-HTML link')
  assert.ok(textIndex !== -1, 'the transcription paragraph is still rendered')
  assert.ok(
    linkIndex > textIndex,
    'the link renders after the transcription paragraph (the text zone)',
  )
  // Guarded by the HTML URL: no HTML stored, no anchor (no empty hole).
  assert.ok(moduleSection.includes('{html && <BreakdownHtmlLink'))
  // The shots row no longer paints the link.
  const rowStart = moduleSection.indexOf('<div className="module-media-row">')
  assert.ok(rowStart !== -1, 'the shots row wrapper is still there')
  const row = moduleSection.slice(rowStart, moduleSection.indexOf('</div>', rowStart))
  assert.ok(!row.includes('BreakdownHtmlLink'), 'the shots row does not paint the link')
  // Exactly one anchor in the view, so it cannot be duplicated beside the shots.
  assert.equal(moduleSection.split('<BreakdownHtmlLink').length - 1, 1)
})
