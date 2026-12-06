import test from 'node:test'
import assert from 'node:assert/strict'
import { channelConcept, conceptMessages, conceptMaxLength } from '../src/lib/concept.js'
import { channelRecord } from '../src/lib/identity.js'

test('channel concept trims free text and stores blank input as null', () => {
  for (const empty of [null, undefined, '', '   ', '\n\t ', 42, {}])
    assert.equal(channelConcept(empty), null)
  assert.equal(channelConcept('  Always add a CTA  '), 'Always add a CTA')
  // Internal line breaks are preserved; only the surrounding whitespace is trimmed.
  assert.equal(channelConcept('\nRemove the ad\nAdd a CTA\n'), 'Remove the ad\nAdd a CTA')
  assert.equal(channelConcept('x'.repeat(conceptMaxLength + 100)).length, conceptMaxLength + 100)
})

test('channel concept copy exists in the three languages with a usable help line', () => {
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(conceptMessages[lang]), Object.keys(conceptMessages.en))
    assert.ok(conceptMessages[lang].label.length > 0)
    assert.ok(conceptMessages[lang].help.length > 0)
  }
  assert.equal(conceptMessages.en.label, 'Channel concept')
  assert.equal(conceptMessages.es.label, 'Concepto del canal')
  assert.equal(conceptMessages.ja.label, 'チャンネルのコンセプト')
})

test('saving, reloading and reopening a channel concept keeps the value and every other field', () => {
  const base = {
    name: 'Hamaca Azul',
    platform: 'tiktok',
    imageTextMode: 'complete',
    imageModel: 'seedream-v4',
    videoModel: 'runway-gen3',
    referenceClosenessPercent: 80,
    accountUrl: 'https://www.tiktok.com/@hamacaazul',
    identity: { assets: {} },
    referenceAccounts: [],
  }
  const concept =
    'Quitar la publicidad al final y poner un CTA.\nPortada: adulto mayor japonés en blanco y negro.'
  // Save (the form payload goes through channelRecord, the same path data.js uses).
  const saved = channelRecord({ ...base, concept })
  assert.equal(saved.concept, concept)
  // Reload the stored document and reopen the form (defaultValue reads channel.concept).
  const reloaded = channelRecord(saved)
  assert.equal(reloaded.concept, concept)
  // Idempotent: a second save never mutates the stored value.
  assert.deepEqual(reloaded, saved)
  // Nothing else on the channel is lost on any of these round-trips.
  for (const record of [saved, reloaded]) {
    assert.equal(record.name, base.name)
    assert.equal(record.platform, base.platform)
    assert.equal(record.imageTextMode, base.imageTextMode)
    assert.equal(record.imageModel, base.imageModel)
    assert.equal(record.videoModel, base.videoModel)
    assert.equal(record.referenceClosenessPercent, base.referenceClosenessPercent)
    assert.equal(record.accountUrl, base.accountUrl)
    assert.deepEqual(record.identity.assets, {})
  }
  // Clearing it back to blank persists as empty (null) instead of the old value.
  assert.equal(channelRecord({ ...saved, concept: '' }).concept, null)
  assert.equal(channelRecord({ ...saved, concept: '   ' }).concept, null)
  assert.equal(channelRecord({ ...saved, concept: null }).concept, null)
})
