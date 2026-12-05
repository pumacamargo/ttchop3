import test from 'node:test'
import assert from 'node:assert/strict'
import {
  imageTextMode,
  imageGenerationInput,
  imageGenerationMessages,
} from '../src/lib/image-generation.js'
import { channelRecord } from '../src/lib/identity.js'
import { createActions } from '../src/lib/actions.js'
import { newPublication, moduleAction, duplicatePublication } from '../src/lib/project.js'

test('text ownership is optional, validated and localized without invented defaults', () => {
  for (const empty of [null, undefined, '']) assert.equal(imageTextMode(empty), null)
  for (const mode of ['complete', 'background-only']) assert.equal(imageTextMode(mode), mode)
  for (const value of ['ai', false, 0, {}, []]) {
    assert.throws(() => imageTextMode(value), /Invalid/)
    assert.throws(() => channelRecord({ imageTextMode: value }), /Invalid/)
    assert.throws(
      () => moduleAction(newPublication('test'), 12, { imageTextMode: value }),
      /Invalid/,
    )
  }
  assert.equal(channelRecord({}).imageTextMode, null)
  for (const lang of ['en', 'es', 'ja'])
    assert.deepEqual(
      Object.keys(imageGenerationMessages[lang]),
      Object.keys(imageGenerationMessages.en),
    )
})

test('new publications inherit, content override is independent and survives duplication/channel edits', async () => {
  let saved
  const channel = { imageTextMode: 'complete' }
  const actions = createActions(
    async (_uid, _cid, _kind, _id, data) => {
      saved = data
    },
    async () => channel,
  )
  await actions.createPublication('qa', 'qa', 'New')
  assert.equal(saved.modules[12].data.imageTextMode, 'complete')
  const content = moduleAction(saved, 12, { imageTextMode: 'background-only' })
  assert.equal(channel.imageTextMode, 'complete')
  assert.equal(
    imageGenerationInput(channel, content.modules[12].data).imageTextMode,
    'background-only',
  )
  assert.equal(duplicatePublication(content).modules[12].data.imageTextMode, 'background-only')
  channel.imageTextMode = 'background-only'
  assert.equal(saved.modules[12].data.imageTextMode, 'complete')
  delete channel.imageTextMode
  await actions.createPublication('qa', 'qa', 'Unset')
  assert.equal(saved.modules[12].data.imageTextMode, null)
})

test('every request input resolves current channel references and explicit content mode', () => {
  const channel = {
    imageTextMode: 'complete',
    identity: {
      assets: {
        logo: { downloadUrl: 'https://example.test/logo.png' },
        colors: { downloadUrl: 'https://example.test/colors.png' },
        style: { downloadUrl: 'javascript:alert(1)' },
        typography: { downloadUrl: '' },
      },
    },
  }
  assert.equal(imageGenerationInput(channel).referenceImages.length, 2)
  channel.identity.assets.style.downloadUrl = 'https://example.test/new-style.png'
  const input = imageGenerationInput(channel, { imageTextMode: 'background-only' })
  assert.equal(input.referenceImages.length, 3)
  assert.equal(input.referenceImages[2].url, 'https://example.test/new-style.png')
  assert.equal(input.imageTextMode, 'background-only')
  assert.deepEqual(imageGenerationInput({}), { referenceImages: [], imageTextMode: null })
})
