import test from 'node:test'
import assert from 'node:assert/strict'
import {
  imageModel,
  videoModel,
  imageModelPreference,
  videoModelPreference,
  imageModels,
  modelPreferenceMessages,
} from '../src/lib/model-preference.js'
import { channelRecord } from '../src/lib/identity.js'
import { createActions } from '../src/lib/actions.js'
import { newPublication, moduleAction, duplicatePublication } from '../src/lib/project.js'

test('image model is optional, restricted to the known list, and localized', () => {
  for (const empty of [null, undefined, '']) assert.equal(imageModel(empty), null)
  for (const model of imageModels) assert.equal(imageModel(model.value), model.value)
  for (const value of ['made-up', 'seedream', false, 0, {}, []]) {
    assert.throws(() => imageModel(value), /Invalid/)
    assert.throws(() => channelRecord({ imageModel: value }), /Invalid/)
    assert.throws(() => moduleAction(newPublication('test'), 12, { imageModel: value }), /Invalid/)
  }
  assert.equal(channelRecord({}).imageModel, null)
  // Prices are the ones known today, in the documented order.
  assert.deepEqual(
    imageModels.map((model) => [model.value, model.credits]),
    [
      ['seedream-v4', 5],
      ['gpt-image-2', 6],
      ['nano-banana-2', 8],
    ],
  )
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(
      Object.keys(modelPreferenceMessages[lang]),
      Object.keys(modelPreferenceMessages.en),
    )
    assert.deepEqual(
      Object.keys(modelPreferenceMessages[lang].imageNotes),
      imageModels.map((model) => model.value),
    )
  }
})

test('video model ids are not invented: the value stays free-form and optional', () => {
  for (const empty of [null, undefined, '']) assert.equal(videoModel(empty), null)
  assert.equal(videoModel('  some-video-model-v1  '), 'some-video-model-v1')
  assert.equal(videoModel('   '), null)
  assert.equal(videoModel('x'.repeat(200)).length, 120)
  assert.equal(channelRecord({}).videoModel, null)
  assert.doesNotThrow(() => moduleAction(newPublication('test'), 13, { videoModel: 'whatever' }))
})

test('preference resolution: the content value wins over the channel starting point', () => {
  assert.equal(imageModelPreference({ imageModel: 'gpt-image-2' }), 'gpt-image-2')
  assert.equal(
    imageModelPreference({ imageModel: 'gpt-image-2' }, { imageModel: 'nano-banana-2' }),
    'nano-banana-2',
  )
  assert.equal(videoModelPreference({ videoModel: 'channel-model' }), 'channel-model')
  assert.equal(
    videoModelPreference({ videoModel: 'channel-model' }, { videoModel: 'content-model' }),
    'content-model',
  )
  assert.equal(imageModelPreference({}, {}), null)
  assert.equal(videoModelPreference({}), null)
})

test('new publications inherit both channel models, overrides stay independent', async () => {
  let saved
  const channel = { imageModel: 'nano-banana-2', videoModel: 'channel-video' }
  const actions = createActions(
    async (_uid, _cid, _kind, _id, data) => {
      saved = data
    },
    async () => channel,
  )
  await actions.createPublication('qa', 'qa', 'New')
  assert.equal(saved.modules[12].data.imageModel, 'nano-banana-2')
  assert.equal(saved.modules[13].data.videoModel, 'channel-video')
  // Content override is independent from the channel.
  const edited = moduleAction(saved, 12, { ...saved.modules[12].data, imageModel: 'seedream-v4' })
  assert.equal(edited.modules[12].data.imageModel, 'seedream-v4')
  assert.equal(channel.imageModel, 'nano-banana-2')
  assert.equal(duplicatePublication(edited).modules[12].data.imageModel, 'seedream-v4')
  // A channel edit must not rewrite an existing snapshot.
  channel.imageModel = 'gpt-image-2'
  assert.equal(saved.modules[12].data.imageModel, 'nano-banana-2')
  // Undefined channel values stay neutral, never a made-up default.
  delete channel.imageModel
  delete channel.videoModel
  await actions.createPublication('qa', 'qa', 'Unset')
  assert.equal(saved.modules[12].data.imageModel, null)
  assert.equal(saved.modules[13].data.videoModel, null)
})
