import test from 'node:test'
import assert from 'node:assert/strict'
import {
  imageReference,
  channelRecord,
  validateImage,
  uploadIdentityFiles,
  maxImageBytes,
} from '../src/lib/identity.js'
import { accountUrl, isValidAccountUrl } from '../src/lib/account-url.js'
import { readFirebaseConfig } from '../src/lib/firebase-config.js'

const file = { name: 'brand.png', type: 'image/png', size: 100 }
test('channel saves retire legacy text and preserve uploads without mutation', () => {
  const assets = { logo: { status: 'ready', downloadUrl: 'https://example.invalid/logo.png' } }
  const old = {
    name: 'Existing',
    logo: 'NAS/old',
    identity: { logo: 'old', colors: '#old', typography: 'Inter', assets },
  }
  for (const platform of ['tiktok', 'youtube', 'instagram']) {
    const result = channelRecord({ ...old, platform })
    assert.deepEqual(result, {
      name: old.name,
      platform,
      imageTextMode: null,
      referenceClosenessPercent: null,
      imageModel: null,
      videoModel: null,
      accountUrl: null,
      concept: null,
      identity: { assets },
      referenceAccounts: [],
    })
    assert.equal(result.identity.assets, assets)
  }
  assert.equal(old.identity.typography, 'Inter')
  assert.deepEqual(channelRecord({ name: 'New' }), {
    name: 'New',
    imageTextMode: null,
    referenceClosenessPercent: null,
    imageModel: null,
    videoModel: null,
    accountUrl: null,
    concept: null,
    platform: 'tiktok',
    identity: { assets: {} },
    referenceAccounts: [],
  })
  assert.throws(() => channelRecord({ ...old, platform: 'other' }), /Invalid platform/)
})
test('identity images validate explicit raster types, empty files and 5 MB limit', () => {
  for (const type of ['image/png', 'image/jpeg', 'image/webp'])
    assert.equal(validateImage({ ...file, type }), null)
  for (const type of ['image/svg+xml', 'text/html', 'video/mp4', ''])
    assert.equal(validateImage({ ...file, type }), 'type')
  for (const size of [0, maxImageBytes + 1]) assert.equal(validateImage({ ...file, size }), 'size')
  assert.equal(validateImage({ ...file, size: maxImageBytes }), null)
})
test('reference records honest unavailable status, owner path and no file bytes', () => {
  const asset = imageReference(file, 'owner', 'channel', 'logo', 'uuid', false)
  assert.equal(asset.storagePath, 'users/owner/channels/channel/identity/logo/uuid.png')
  assert.equal(asset.status, 'storage-unavailable')
  assert.equal(asset.downloadUrl, '')
  assert.doesNotMatch(JSON.stringify(asset), /blob:|data:/)
  assert.throws(() => imageReference(file, 'owner', 'channel', 'unknown', 'uuid', true))
  assert.equal(imageReference(file, 'owner', 'channel', 'style', 'uuid', true).status, 'pending')
})
test('upload results preserve existing references and record partial failures honestly', async () => {
  const assets = {
    logo: { status: 'pending' },
    colors: { status: 'ready', downloadUrl: 'existing' },
    style: { status: 'pending' },
  }
  const result = await uploadIdentityFiles(assets, { logo: file, style: file }, async (asset) => {
    if (asset === assets.style) throw Object.assign(new Error(), { code: 'storage/unauthorized' })
    return { downloadUrl: 'https://example.invalid/uploaded' }
  })
  assert.equal(result.logo.status, 'ready')
  assert.equal(result.colors.downloadUrl, 'existing')
  assert.equal(result.style.status, 'error')
  assert.equal(result.style.errorCode, 'storage/unauthorized')
  assert.equal(assets.logo.status, 'pending')
})
test('missing bucket does not block Auth/Firestore configuration', () => {
  const config = readFirebaseConfig({
    VITE_FIREBASE_API_KEY: 'test',
    VITE_FIREBASE_AUTH_DOMAIN: 'test.invalid',
    VITE_FIREBASE_PROJECT_ID: 'ttchop3',
    VITE_FIREBASE_MESSAGING_SENDER_ID: 'test',
    VITE_FIREBASE_APP_ID: 'test',
  })
  assert.equal(config.storageBucket, '')
})

test('account URL validator accepts absolute http(s) and rejects anything else or blank', () => {
  for (const valid of ['https://www.tiktok.com/@ttchop', 'http://example.com', '  https://x.io  '])
    assert.equal(isValidAccountUrl(valid), true)
  for (const invalid of [
    '',
    '   ',
    'ttchop.com',
    'ftp://x.io',
    'tiktok.com/@ttchop',
    null,
    42,
    'javascript:alert(1)',
  ])
    assert.equal(isValidAccountUrl(invalid), false)
  assert.equal(accountUrl('  https://youtu.be/abc  '), 'https://youtu.be/abc')
  assert.equal(accountUrl(''), null)
  assert.equal(accountUrl('   '), null)
  assert.equal(accountUrl('not-a-url'), null)
  assert.equal(accountUrl(undefined), null)
})

test('create, edit and clear the account URL never drops the other channel fields', () => {
  const base = {
    name: 'Channel',
    platform: 'youtube',
    imageTextMode: 'complete',
    imageModel: 'seedream-v4',
    videoModel: 'runway-gen3',
    referenceClosenessPercent: 80,
  }
  const created = channelRecord({ ...base, accountUrl: 'https://www.youtube.com/@ttchop' })
  assert.equal(created.accountUrl, 'https://www.youtube.com/@ttchop')
  const edited = channelRecord({ ...created, accountUrl: 'https://www.youtube.com/@otro' })
  assert.equal(edited.accountUrl, 'https://www.youtube.com/@otro')
  const cleared = channelRecord({ ...edited, accountUrl: '' })
  assert.equal(cleared.accountUrl, null)
  // Each save round-trips the whole channel payload: nothing else may be lost.
  for (const record of [created, edited, cleared]) {
    assert.equal(record.name, base.name)
    assert.equal(record.platform, base.platform)
    assert.equal(record.imageTextMode, base.imageTextMode)
    assert.equal(record.imageModel, base.imageModel)
    assert.equal(record.videoModel, base.videoModel)
    assert.equal(record.referenceClosenessPercent, base.referenceClosenessPercent)
    assert.deepEqual(record.identity.assets, {})
  }
  // A rejected value never persists as junk.
  assert.equal(channelRecord({ ...base, accountUrl: 'tiktok.com/@x' }).accountUrl, null)
})

test('saving reference accounts never drops the other channel fields', () => {
  const base = {
    name: 'Hamaca Azul',
    platform: 'tiktok',
    imageTextMode: 'complete',
    imageModel: 'seedream-v4',
    videoModel: 'runway-gen3',
    referenceClosenessPercent: 80,
    accountUrl: 'https://www.tiktok.com/@hamacaazul',
    identity: { assets: {} },
  }
  const accounts = [
    {
      handle: '@mottoapp',
      platform: 'tiktok',
      url: 'https://www.tiktok.com/@mottoapp',
      notes: 'moulds',
      ignoredPosts: [
        {
          postId: '7000000000000000000',
          url: 'https://www.tiktok.com/@mottoapp/video/7000000000000000000',
          reason: 'already made',
          at: '2026-12-06T00:00:00.000Z',
        },
      ],
    },
  ]
  const record = channelRecord({ ...base, referenceAccounts: accounts })
  assert.deepEqual(record.referenceAccounts, accounts)
  // Each save round-trips the whole channel payload: nothing else may be lost.
  assert.equal(record.name, base.name)
  assert.equal(record.platform, base.platform)
  assert.equal(record.imageTextMode, base.imageTextMode)
  assert.equal(record.imageModel, base.imageModel)
  assert.equal(record.videoModel, base.videoModel)
  assert.equal(record.referenceClosenessPercent, base.referenceClosenessPercent)
  assert.equal(record.accountUrl, base.accountUrl)
  assert.deepEqual(record.identity.assets, {})
})
