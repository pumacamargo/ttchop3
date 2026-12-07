import test from 'node:test'
import assert from 'node:assert/strict'
import { fields, fieldsForModule, carouselNarrativeRoles } from '../src/lib/fields.js'
import {
  newPublication,
  moduleAction,
  missingInputs,
  duplicatePublication,
} from '../src/lib/project.js'

const template = () => structuredClone(fields[4].find(([key]) => key === 'carousel')[5])
function project(type = 'carousel') {
  const p = newPublication('QA')
  p.modules[3].data = { type, reference: 'NAS/qa/reference' }
  return p
}

test('module 4 selects carousel only for carousel; other/legacy keep original video fields', () => {
  const video = ['shots', 'lines', 'transcription', 'editPlan', 'limits']
  for (const type of ['video', 'other', undefined])
    assert.deepEqual(
      fieldsForModule(4, type).map(([key]) => key),
      video,
    )
  assert.deepEqual(
    fieldsForModule(4, 'carousel').map(([key]) => key),
    ['carousel', 'limits'],
  )
  // Modules 5 and 7 own their shape through dedicated widgets, so the raw JSON textarea
  // is removed: recording/mapping media is never typed as a path.
  for (const n of [1, 2, 3, 6, 8, 15, 16, 17])
    assert.equal(fieldsForModule(n, 'carousel'), fields[n])
  assert.deepEqual(
    fieldsForModule(5, 'carousel').map(([key]) => key),
    [],
  )
  assert.deepEqual(
    fieldsForModule(7, 'carousel').map(([key]) => key),
    [],
  )
})

test('module 15 follows the content type: video keeps title only, carousel adds description', () => {
  assert.deepEqual(
    fieldsForModule(15, 'video').map(([key]) => key),
    ['title'],
  )
  assert.deepEqual(
    fieldsForModule(15, 'carousel').map(([key]) => key),
    ['title', 'description'],
  )
  assert.deepEqual(
    fieldsForModule(15, 'other').map(([key]) => key),
    ['title', 'description'],
  )
})

test('carousel template covers measured format, per-slide analysis and narrative arc', () => {
  const c = template()
  assert.deepEqual(Object.keys(c), ['format', 'slides', 'narrativeArc'])
  assert.equal(c.format.width, 0)
  assert.equal(c.format.height, 0)
  assert.equal(c.format.contentSlideCount, 0)
  assert.ok('backgroundRepetition' in c.format)
  assert.ok('ignoredSlides' in c.format)
  const slide = c.slides[0]
  assert.deepEqual(Object.keys(slide), [
    'number',
    'narrativeRole',
    'background',
    'text',
    'style',
    'details',
  ])
  assert.deepEqual(Object.keys(slide.text), ['original', 'translation'])
  assert.deepEqual(Object.keys(slide.background), ['description', 'repetition'])
  for (const key of [
    'typography',
    'size',
    'lineSpacing',
    'color',
    'box',
    'shadow',
    'alignment',
    'blockPosition',
  ]) {
    assert.ok(key in slide.style)
    assert.ok(key in c.format.commonTextStyle)
  }
  assert.deepEqual(Object.keys(c.narrativeArc), ['sequence', 'hook', 'closing'])
  assert.deepEqual(carouselNarrativeRoles, [
    'hook',
    'definicion',
    'mecanismo',
    'tesis',
    'juicio',
    'consecuencia',
    'consejo',
    'mandato',
    'reencuadre',
    'cierre-CTA',
  ])
})

test('carousel completes/skips with slides, never with video shots or an empty template', () => {
  const p = project()
  for (const status of ['complete', 'skipped']) {
    for (const carousel of [
      template(),
      {},
      { slides: [] },
      { slides: [null, { number: 1 }] },
      { slides: [{ text: { original: '  ' } }] },
    ])
      assert.throws(() => moduleAction(p, 4, { carousel }, status), /output/)
    assert.throws(() => moduleAction(p, 4, { shots: [{ description: 'Video' }] }, status), /output/)
    const carousel = template()
    carousel.slides[0].text.original = '原文 QA'
    const next = moduleAction(p, 4, { carousel }, status)
    assert.equal(next.modules[4].status, status)
    assert.deepEqual(missingInputs(next, 4), [])
    assert.deepEqual(missingInputs(next, 5), ['shots'])
    assert.deepEqual(missingInputs(next, 7), ['shots', 'recordings'])
  }
})

test('reference still required for complete; supplied output can skip; pending remains editable', () => {
  const p = project()
  p.modules[3].data.reference = ''
  const carousel = template()
  carousel.slides[0].text.original = 'QA original'
  assert.deepEqual(missingInputs(p, 4), ['reference'])
  assert.throws(() => moduleAction(p, 4, { carousel }, 'complete'), /Missing input/)
  assert.doesNotThrow(() => moduleAction(p, 4, { carousel }, 'skipped'))
  assert.doesNotThrow(() => moduleAction(p, 4, { carousel: template() }, 'pending'))
})

test('manual correction and type changes preserve both forms and duplication is independent', () => {
  const carousel = template()
  carousel.slides[0].text.original = 'QA original'
  const video = {
    shots: [{ number: 1, description: 'QA shot' }],
    lines: [{ text: 'QA line' }],
    transcription: 'QA audio',
    editPlan: [{ order: 1 }],
  }
  let p = moduleAction(project(), 4, { ...video, carousel }, 'complete')
  const corrected = structuredClone(p.modules[4].data)
  corrected.carousel.slides[0].text.original = 'QA corrected'
  p = moduleAction(p, 4, corrected, 'complete')
  assert.equal(p.modules[4].data.carousel.slides[0].text.original, 'QA corrected')
  assert.equal(carousel.slides[0].text.original, 'QA original')
  p.modules[3].data.type = 'video'
  p = moduleAction(p, 4, p.modules[4].data, 'complete')
  for (const [key, value] of Object.entries(video)) assert.deepEqual(p.modules[4].data[key], value)
  assert.deepEqual(missingInputs(p, 5), [])
  const copy = duplicatePublication(p)
  copy.modules[4].data.carousel.slides[0].text.original = 'Copy only'
  assert.equal(p.modules[4].data.carousel.slides[0].text.original, 'QA corrected')
  assert.throws(() => moduleAction(project('video'), 4, { carousel }, 'complete'), /output/)
})
