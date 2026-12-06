import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parsePostId,
  normalizeReferenceAccounts,
  normalizeReferenceAccount,
  saveReferenceAccount,
  removeReferenceAccount,
  addIgnoredPost,
  removeIgnoredPost,
  isIgnoredPost,
  referenceAccountMessages,
  referenceAccountPlatforms,
} from '../src/lib/reference-accounts.js'
import { channelRecord } from '../src/lib/identity.js'

const account = (overrides = {}) => ({
  handle: '@mottoapp',
  platform: 'tiktok',
  url: 'https://www.tiktok.com/@mottoapp',
  notes: 'moulds',
  ignoredPosts: [],
  ...overrides,
})

test('post id is derived from a pasted profile/post URL or a bare id', () => {
  assert.equal(
    parsePostId('https://www.tiktok.com/@mottoapp/video/7123456789012345678'),
    '7123456789012345678',
  )
  assert.equal(parsePostId('https://www.tiktok.com/@mottoapp/photo/7123'), '7123')
  assert.equal(parsePostId('https://www.instagram.com/reel/CxYz_-1/'), 'CxYz_-1')
  assert.equal(parsePostId('https://www.instagram.com/p/AbC123/'), 'AbC123')
  assert.equal(parsePostId('https://www.youtube.com/shorts/abcDEF'), 'abcDEF')
  assert.equal(parsePostId('https://www.youtube.com/watch?v=xyz789'), 'xyz789')
  assert.equal(parsePostId(' 7123456789012345678 '), '7123456789012345678')
  for (const empty of ['', '   ', 'https://www.tiktok.com/@mottoapp', null, 42, undefined])
    assert.equal(parsePostId(empty), '')
})

test('accounts are normalized: platform whitelist, dropped handles and deduped posts', () => {
  const value = [
    account({
      platform: 'vimeo',
      ignoredPosts: [
        { postId: 'a', at: '2026-12-06T00:00:00.000Z' },
        { postId: 'a', reason: 'dup' },
        { url: 'https://x.io/@someone' },
        null,
      ],
    }),
    { platform: 'tiktok' },
    null,
    'nope',
  ]
  const result = normalizeReferenceAccounts(value)
  assert.equal(result.length, 1)
  assert.equal(result[0].platform, 'tiktok')
  assert.equal(result[0].ignoredPosts.length, 1)
  assert.equal(result[0].ignoredPosts[0].postId, 'a')
  assert.equal(result[0].ignoredPosts[0].reason, '')
  assert.equal(result[0].ignoredPosts[0].at, '2026-12-06T00:00:00.000Z')
  assert.deepEqual(normalizeReferenceAccounts(undefined), [])
  assert.deepEqual(normalizeReferenceAccounts('nope'), [])
  assert.equal(normalizeReferenceAccount({ handle: '   ' }), null)
  assert.equal(normalizeReferenceAccount(null), null)
})

test('create, edit and delete a reference account', () => {
  let accounts = []
  accounts = saveReferenceAccount(accounts, account())
  assert.equal(accounts.length, 1)
  assert.equal(accounts[0].handle, '@mottoapp')
  accounts = saveReferenceAccount(accounts, account({ handle: '@makoto_blog' }))
  assert.deepEqual(
    accounts.map((a) => a.handle),
    ['@mottoapp', '@makoto_blog'],
  )
  accounts = saveReferenceAccount(accounts, account({ handle: '@mottoapp', notes: 'edited' }), 0)
  assert.equal(accounts.length, 2)
  assert.equal(accounts[0].notes, 'edited')
  assert.equal(accounts[1].handle, '@makoto_blog')
  accounts = removeReferenceAccount(accounts, 0)
  assert.deepEqual(
    accounts.map((a) => a.handle),
    ['@makoto_blog'],
  )
  // Junk input is rejected instead of stored.
  assert.throws(() => saveReferenceAccount(accounts, { url: 'https://x.io' }), /Invalid/)
  // An out-of-range edit index appends rather than mutating a wrong entry.
  assert.equal(
    saveReferenceAccount(accounts, account({ handle: '@atraccionfemenina' }), 9).length,
    2,
  )
})

test('add and remove a post from the filter list, deduped by post id', () => {
  let accounts = [account()]
  const post = {
    postId: '7000000000000000000',
    url: 'https://www.tiktok.com/@mottoapp/video/7000000000000000000',
    reason: 'already made',
    at: '2026-12-06T00:00:00.000Z',
  }
  accounts = addIgnoredPost(accounts, 0, post)
  assert.equal(accounts[0].ignoredPosts.length, 1)
  assert.equal(isIgnoredPost(accounts, '7000000000000000000'), true)
  assert.equal(isIgnoredPost(accounts, 'other'), false)
  // The same id replaces the previous entry instead of duplicating it.
  accounts = addIgnoredPost(accounts, 0, { ...post, reason: 'tema repetido' })
  assert.equal(accounts[0].ignoredPosts.length, 1)
  assert.equal(accounts[0].ignoredPosts[0].reason, 'tema repetido')
  // A post id can be derived from the URL alone.
  accounts = addIgnoredPost(accounts, 0, { url: 'https://www.tiktok.com/@mottoapp/video/999' })
  assert.equal(accounts[0].ignoredPosts.length, 2)
  assert.equal(accounts[0].ignoredPosts[1].postId, '999')
  accounts = removeIgnoredPost(accounts, 0, '7000000000000000000')
  assert.deepEqual(
    accounts[0].ignoredPosts.map((p) => p.postId),
    ['999'],
  )
  assert.throws(() => addIgnoredPost(accounts, 0, { reason: 'no url' }), /Invalid/)
  // The original array is never mutated.
  assert.equal(accounts[0].ignoredPosts.length, 1)
})

test('reference accounts persist on the channel without carrying away other fields', () => {
  const base = {
    name: 'Totocha',
    platform: 'instagram',
    imageTextMode: 'background-only',
    imageModel: 'gpt-image-2',
    videoModel: 'kling',
    referenceClosenessPercent: 60,
    accountUrl: 'https://www.instagram.com/totocha',
    identity: { assets: { logo: { status: 'ready' } } },
  }
  const accounts = [
    {
      handle: '@atraccionfemenina',
      platform: 'tiktok',
      url: 'https://www.tiktok.com/@atraccionfemenina',
      notes: '',
      ignoredPosts: [
        {
          url: 'https://www.tiktok.com/@atraccionfemenina/video/1',
          reason: 'no me gustó',
          at: '2026-12-06T00:00:00.000Z',
        },
      ],
    },
  ]
  const record = channelRecord({ ...base, referenceAccounts: accounts })
  for (const [key, value] of Object.entries(base)) assert.deepEqual(record[key], value)
  assert.equal(record.referenceAccounts.length, 1)
  assert.equal(record.referenceAccounts[0].handle, '@atraccionfemenina')
  assert.equal(record.referenceAccounts[0].ignoredPosts[0].postId, '1')
  // Normalization is idempotent across repeated saves.
  assert.deepEqual(channelRecord(record), record)
})

test('every filter-list label exists in the three languages', () => {
  const keys = Object.keys(referenceAccountMessages.en).sort()
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(referenceAccountMessages[lang]).sort(), keys)
    for (const value of Object.values(referenceAccountMessages[lang]))
      assert.equal(typeof value, 'string')
  }
  assert.equal(referenceAccountMessages.es.title, 'Cuentas de referencia')
  assert.equal(referenceAccountMessages.ja.title, '参考アカウント')
  assert.equal(referenceAccountMessages.en.title, 'Reference accounts')
  assert.ok(referenceAccountPlatforms.includes('tiktok'))
})
