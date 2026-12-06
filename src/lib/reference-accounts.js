// A reference account is a document in the channel's `references` sub-collection
// (url + platform + tags). Its blacklist lives INSIDE that document, so a
// rejected candidate stays rejected for exactly the account it was rejected on
// and nothing has to be duplicated onto the channel document.
import { accountUrl } from './account-url.js'

export const referenceAccountPlatforms = ['tiktok', 'youtube', 'instagram']

// Pull a stable post id out of a pasted profile/post URL. Accepts the full URL
// (TikTok /video/ and /photo/, Instagram /p/ /reel/ /reels/, YouTube /shorts/
// and watch?v=) or a bare id, so pasting the whole link is enough.
export function parsePostId(value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw) return ''
  if (!/[/?#\s]/.test(raw)) return raw
  let url
  try {
    url = new URL(raw)
  } catch {
    try {
      url = new URL(`https://${raw}`)
    } catch {
      return ''
    }
  }
  const path = url.pathname
  for (const pattern of [
    /\/video\/([A-Za-z0-9_-]+)/,
    /\/photo\/([A-Za-z0-9_-]+)/,
    /\/reels?\/([A-Za-z0-9_-]+)/,
    /\/p\/([A-Za-z0-9_-]+)/,
    /\/shorts\/([A-Za-z0-9_-]+)/,
  ]) {
    const match = path.match(pattern)
    if (match) return match[1]
  }
  return url.searchParams.get('v') || ''
}

function shortText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

// A blacklisted post is kept only when it has an id: either explicit or derived
// from its URL. `at` is an ISO timestamp; nothing is invented when it is absent.
export function normalizeBlacklistEntry(post) {
  if (!post || typeof post !== 'object') return null
  const url = accountUrl(post.url) || ''
  const postId = shortText(post.postId, 200) || parsePostId(url)
  if (!postId) return null
  const at = typeof post.at === 'string' && post.at.trim() ? post.at.trim() : null
  return { postId, url, reason: shortText(post.reason, 200), at }
}

export function normalizeBlacklist(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const result = []
  for (const item of list) {
    const post = normalizeBlacklistEntry(item)
    if (!post || seen.has(post.postId)) continue
    seen.add(post.postId)
    result.push(post)
  }
  return result
}

// Add a blacklisted post to one account's list, deduped by post id: the same
// post replaces its previous entry (last reason wins) instead of being stored
// twice.
export function addBlacklistEntry(posts, post) {
  const clean = normalizeBlacklistEntry(post)
  if (!clean) throw new Error('Invalid post')
  return [...normalizeBlacklist(posts).filter((item) => item.postId !== clean.postId), clean]
}

export function removeBlacklistEntry(posts, postId) {
  const target = shortText(postId, 200)
  return normalizeBlacklist(posts).filter((item) => item.postId !== target)
}

// The agent calls this before proposing candidates and drops the matches.
export function isBlacklisted(posts, postId) {
  const target = shortText(postId, 200)
  return normalizeBlacklist(posts).some((item) => item.postId === target)
}

// Merge a blacklist back into an existing reference account document WITHOUT
// dropping its url/platform/tags: saving the blacklist must never erase the
// account.
export function withBlacklist(reference, posts) {
  if (!reference || typeof reference !== 'object') throw new Error('Invalid reference')
  const { id: _id, ...account } = reference
  return { ...account, blacklist: normalizeBlacklist(posts) }
}

export const referenceAccountMessages = {
  en: {
    blacklistTitle: 'Blacklist',
    blacklistHelp: 'Posts the agent must not propose again for this account.',
    postUrl: 'Post URL',
    postUrlPlaceholder: 'https://www.tiktok.com/@account/video/123…',
    reason: 'Reason',
    reasonPlaceholder: 'already made',
    addPost: 'Add to blacklist',
    removePost: 'Remove',
    postId: 'Post ID',
    postInvalid: 'Paste a post URL that contains the post ID.',
    noBlacklist: 'No blacklisted posts.',
  },
  es: {
    blacklistTitle: 'Blacklist',
    blacklistHelp: 'Posts que el agente no debe volver a proponer para esta cuenta.',
    postUrl: 'URL del post',
    postUrlPlaceholder: 'https://www.tiktok.com/@cuenta/video/123…',
    reason: 'Motivo',
    reasonPlaceholder: 'ya lo hice',
    addPost: 'Agregar a la blacklist',
    removePost: 'Quitar',
    postId: 'ID del post',
    postInvalid: 'Pega una URL de post que contenga el ID.',
    noBlacklist: 'Sin posts en la blacklist.',
  },
  ja: {
    blacklistTitle: 'Blacklist',
    blacklistHelp: 'このアカウントでエージェントが再提案してはいけない投稿。',
    postUrl: '投稿URL',
    postUrlPlaceholder: 'https://www.tiktok.com/@account/video/123…',
    reason: '理由',
    reasonPlaceholder: '作成済み',
    addPost: 'Blacklistに追加',
    removePost: '削除',
    postId: '投稿ID',
    postInvalid: '投稿IDを含むURLを貼り付けてください。',
    noBlacklist: 'Blacklistは空です。',
  },
}
