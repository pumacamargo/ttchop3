import test from 'node:test'
import assert from 'node:assert/strict'
import {
  measureCloseness,
  words,
  referenceText,
  closenessTarget,
  scriptClosenessMessages,
} from '../src/lib/script-closeness.js'

test('ordered reference retention counts repeated words once per occurrence', () => {
  assert.deepEqual(measureCloseness('a b c d', 'a c d'), { retained: 3, total: 4, percent: 75 })
  assert.equal(measureCloseness('a b c', 'c b a').retained, 1)
  assert.equal(measureCloseness('a a b', 'a b').retained, 2)
  assert.equal(measureCloseness('', 'script'), null)
  assert.equal(measureCloseness('!!!', 'script'), null)
  assert.equal(measureCloseness('reference', '').percent, 0)
})
test('punctuation and case are ignored, Japanese words are segmented', () => {
  assert.deepEqual(words('¡ENERGÍA, femenina!'), words('energía femenina'))
  assert.equal(measureCloseness('¡ENERGÍA, femenina!', 'energía femenina.').percent, 100)
  assert.equal(measureCloseness('今日は元気です。', '今日は元気です！').percent, 100)
  assert.equal(measureCloseness('café', 'cafe\u0301').percent, 100)
  assert.equal(measureCloseness('café', 'cafe').percent, 0)
  assert.ok(words('今日は元気です').length > 1)
})
test('adding CTA before, within or after the script never penalizes', () => {
  const reference = 'one two three four five'
  const baseline = measureCloseness(reference, 'one two four five')
  for (const script of [
    'Buy now one two four five',
    'one two Buy now four five',
    'one two four five Buy now',
  ])
    assert.deepEqual(measureCloseness(reference, script), baseline)
  assert.equal(measureCloseness(reference, reference + ' Buy now').percent, 100)
})
test('reference extraction respects active format and never measures translations or metadata', () => {
  const project = {
    modules: {
      3: { data: { type: 'carousel' } },
      4: {
        data: {
          carousel: {
            slides: [
              { number: 2, text: { original: 'First', translation: 'NOT THIS' } },
              { text: { original: 'Second' } },
            ],
          },
          lines: [{ text: 'Video' }],
          transcription: 'Fallback',
        },
      },
    },
  }
  assert.equal(referenceText(project), 'First\n\nSecond')
  project.modules[3].data.type = 'video'
  assert.equal(referenceText(project), 'Video')
  project.modules[4].data.lines = [{ text: '' }]
  assert.equal(referenceText(project), 'Fallback')
  assert.equal(referenceText({}), '')
})
test('content target wins, unset inherits channel, zero is real; labels have three locales', () => {
  const channel = { referenceClosenessPercent: 95 }
  for (const [value, expected] of [
    [70, 70],
    [0, 0],
    [null, 95],
    [undefined, 95],
  ])
    assert.equal(
      closenessTarget({ modules: { 3: { data: { referenceClosenessPercent: value } } } }, channel),
      expected,
    )
  assert.equal(closenessTarget({}, {}), null)
  for (const lang of ['en', 'es', 'ja'])
    assert.deepEqual(
      Object.keys(scriptClosenessMessages[lang]),
      Object.keys(scriptClosenessMessages.en),
    )
})
