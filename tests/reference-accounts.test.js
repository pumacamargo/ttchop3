import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  parsePostId,
  normalizeIgnoredPost,
  normalizeIgnoredPosts,
  addIgnoredPost,
  removeIgnoredPost,
  isIgnoredPost,
  withIgnoredPosts,
  referenceAccountMessages,
  referenceAccountPlatforms,
} from '../src/lib/reference-accounts.js'
import { channelRecord } from '../src/lib/identity.js'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

// A reference account document as stored in the channel's `references`
// sub-collection: url/platform/tags plus the ignored-post filter.
const reference = (overrides = {}) => ({
  id: 'ref-1',
  url: 'https://www.tiktok.com/@mottoapp',
  platform: 'tiktok',
  tags: ['qa', 'moulds'],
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

test('the filter list keeps only posts with an id and dedupes by post id', () => {
  const list = normalizeIgnoredPosts([
    { postId: 'a', at: '2026-12-06T00:00:00.000Z' },
    { postId: 'a', reason: 'dup' },
    { url: 'https://x.io/@someone' },
    null,
    42,
  ])
  assert.equal(list.length, 1)
  assert.equal(list[0].postId, 'a')
  assert.equal(list[0].reason, '')
  assert.equal(list[0].at, '2026-12-06T00:00:00.000Z')
  assert.deepEqual(normalizeIgnoredPosts(undefined), [])
  assert.deepEqual(normalizeIgnoredPosts('nope'), [])
  assert.equal(normalizeIgnoredPost(null), null)
  assert.equal(normalizeIgnoredPost({ reason: 'no id' }), null)
  // A post id is derived from its URL when it is not supplied.
  assert.equal(normalizeIgnoredPost({ url: 'https://www.instagram.com/p/AbC/' }).postId, 'AbC')
})

test('add and remove a post on one account filter, deduped by post id', () => {
  let posts = []
  const post = {
    postId: '7000000000000000000',
    url: 'https://www.tiktok.com/@mottoapp/video/7000000000000000000',
    reason: 'already made',
    at: '2026-12-06T00:00:00.000Z',
  }
  posts = addIgnoredPost(posts, post)
  assert.equal(posts.length, 1)
  assert.equal(isIgnoredPost(posts, '7000000000000000000'), true)
  assert.equal(isIgnoredPost(posts, 'other'), false)
  // The same id replaces the previous entry instead of duplicating it.
  posts = addIgnoredPost(posts, { ...post, reason: 'tema repetido' })
  assert.equal(posts.length, 1)
  assert.equal(posts[0].reason, 'tema repetido')
  // A post id can be derived from the URL alone.
  posts = addIgnoredPost(posts, { url: 'https://www.tiktok.com/@mottoapp/video/999' })
  assert.deepEqual(
    posts.map((p) => p.postId),
    ['7000000000000000000', '999'],
  )
  posts = removeIgnoredPost(posts, '7000000000000000000')
  assert.deepEqual(
    posts.map((p) => p.postId),
    ['999'],
  )
  assert.throws(() => addIgnoredPost(posts, { reason: 'no url' }), /Invalid/)
  // Removing an unknown id is a no-op and the original list is never mutated.
  assert.equal(removeIgnoredPost(posts, 'missing').length, 1)
  assert.equal(posts.length, 1)
})

test('saving the filter never drops the account url, platform or tags', () => {
  const account = reference({ ignoredPosts: [{ postId: 'a', reason: 'x' }] })
  const next = withIgnoredPosts(
    account,
    addIgnoredPost(account.ignoredPosts, {
      url: 'https://www.tiktok.com/@mottoapp/video/999',
    }),
  )
  assert.equal(next.url, account.url)
  assert.equal(next.platform, account.platform)
  assert.deepEqual(next.tags, account.tags)
  assert.deepEqual(
    next.ignoredPosts.map((p) => p.postId),
    ['a', '999'],
  )
  // The Firestore document id is not part of the stored payload.
  assert.equal('id' in next, false)
  assert.throws(() => withIgnoredPosts(null, []), /Invalid reference/)
})

test('every filter-list label exists in the three languages', () => {
  const keys = Object.keys(referenceAccountMessages.en).sort()
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(referenceAccountMessages[lang]).sort(), keys)
    for (const value of Object.values(referenceAccountMessages[lang]))
      assert.equal(typeof value, 'string')
    assert.ok(referenceAccountMessages[lang].ignoredTitle.length > 0)
  }
  assert.equal(referenceAccountMessages.en.ignoredTitle, 'Filtered posts')
  assert.equal(referenceAccountMessages.es.ignoredTitle, 'Posts filtrados')
  assert.equal(referenceAccountMessages.ja.ignoredTitle, '除外した投稿')
  assert.ok(referenceAccountPlatforms.includes('tiktok'))
})

test('the channel document no longer carries a referenceAccounts field', () => {
  const record = channelRecord({ name: 'X', referenceAccounts: [{ handle: '@a' }] })
  assert.equal('referenceAccounts' in record, false)
  assert.equal(record.name, 'X')
})

test('Visual identity renders no reference-accounts list anymore', () => {
  const identityForm = read('src/components/ChannelIdentityForm.jsx')
  assert.doesNotMatch(identityForm, /ReferenceAccountsCard/)
  assert.doesNotMatch(identityForm, /referenceAccounts/)
  assert.doesNotMatch(identityForm, /ignoredPosts/)
  // The channel record no longer normalizes or stores reference accounts.
  assert.doesNotMatch(read('src/lib/identity.js'), /normalizeReferenceAccounts/)
  // The old card component was removed, not left as dead code.
  assert.throws(() => read('src/components/ReferenceAccountsCard.jsx'), /ENOENT/)
})
