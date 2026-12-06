// Reference accounts live on the channel document: the TikTok (or YouTube /
// Instagram) accounts the agent copies moulds from. Each account carries a
// filter list of posts we do NOT want proposed again, so a rejected candidate
// stays rejected across runs even when the same topic resurfaces under a new id.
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

// A filtered post is kept only when it has an id: either explicit or derived
// from its URL. `at` is an ISO timestamp; nothing is invented when it is absent.
export function normalizeIgnoredPost(post) {
  if (!post || typeof post !== 'object') return null
  const url = accountUrl(post.url) || ''
  const postId = shortText(post.postId, 200) || parsePostId(url)
  if (!postId) return null
  const at = typeof post.at === 'string' && post.at.trim() ? post.at.trim() : null
  return { postId, url, reason: shortText(post.reason, 200), at }
}

export function normalizeIgnoredPosts(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const result = []
  for (const item of list) {
    const post = normalizeIgnoredPost(item)
    if (!post || seen.has(post.postId)) continue
    seen.add(post.postId)
    result.push(post)
  }
  return result
}

// An account without a handle is meaningless: drop it instead of persisting junk.
export function normalizeReferenceAccount(account) {
  if (!account || typeof account !== 'object') return null
  const handle = shortText(account.handle, 200)
  if (!handle) return null
  return {
    handle,
    platform: referenceAccountPlatforms.includes(account.platform) ? account.platform : 'tiktok',
    url: accountUrl(account.url) || '',
    notes: shortText(account.notes, 500),
    ignoredPosts: normalizeIgnoredPosts(account.ignoredPosts),
  }
}

export function normalizeReferenceAccounts(value) {
  if (!Array.isArray(value)) return []
  return value.map(normalizeReferenceAccount).filter(Boolean)
}

export function emptyReferenceAccount() {
  return { handle: '', platform: 'tiktok', url: '', notes: '', ignoredPosts: [] }
}

// Immutable create/update: append when index is null, otherwise replace in place.
export function saveReferenceAccount(accounts, account, index = null) {
  const list = normalizeReferenceAccounts(accounts)
  const clean = normalizeReferenceAccount(account)
  if (!clean) throw new Error('Invalid reference account')
  if (index === null || index === undefined || index < 0 || index >= list.length)
    return [...list, clean]
  return list.map((item, i) => (i === index ? clean : item))
}

export function removeReferenceAccount(accounts, index) {
  return normalizeReferenceAccounts(accounts).filter((_, i) => i !== index)
}

// Adding a post that is already filtered keeps a single entry (last reason wins).
export function addIgnoredPost(accounts, index, post) {
  const list = normalizeReferenceAccounts(accounts)
  const clean = normalizeIgnoredPost(post)
  if (!clean) throw new Error('Invalid post')
  return list.map((item, i) =>
    i === index
      ? {
          ...item,
          ignoredPosts: [...item.ignoredPosts.filter((p) => p.postId !== clean.postId), clean],
        }
      : item,
  )
}

export function removeIgnoredPost(accounts, index, postId) {
  return normalizeReferenceAccounts(accounts).map((item, i) =>
    i === index
      ? { ...item, ignoredPosts: item.ignoredPosts.filter((p) => p.postId !== postId) }
      : item,
  )
}

// The agent calls this before proposing candidates and drops the matches.
export function isIgnoredPost(accounts, postId) {
  return normalizeReferenceAccounts(accounts).some((item) =>
    item.ignoredPosts.some((post) => post.postId === postId),
  )
}

export const referenceAccountMessages = {
  en: {
    title: 'Reference accounts',
    help: 'Accounts the agent copies moulds from. Filter out the posts you do not want proposed again.',
    add: 'Add account',
    edit: 'Edit',
    save: 'Save account',
    cancel: 'Cancel',
    remove: 'Delete',
    handle: 'Handle',
    handlePlaceholder: '@account',
    platform: 'Platform',
    url: 'Profile URL',
    urlHelp: 'Public profile of this account. Example: https://www.tiktok.com/@account',
    notes: 'Notes',
    empty: 'No reference accounts yet.',
    invalid: 'Enter at least a handle to save the account.',
    ignoredTitle: 'Filtered posts',
    ignoredHelp: 'Posts the agent must not propose again for this account.',
    postUrl: 'Post URL',
    postUrlPlaceholder: 'https://www.tiktok.com/@account/video/123…',
    reason: 'Reason',
    reasonPlaceholder: 'already made',
    addPost: 'Add to filter',
    removePost: 'Remove',
    postId: 'Post ID',
    postInvalid: 'Paste a post URL that contains the post ID.',
    noIgnored: 'No filtered posts.',
  },
  es: {
    title: 'Cuentas de referencia',
    help: 'Cuentas de las que el agente saca moldes. Filtra los posts que no quieres que vuelva a proponer.',
    add: 'Agregar cuenta',
    edit: 'Editar',
    save: 'Guardar cuenta',
    cancel: 'Cancelar',
    remove: 'Eliminar',
    handle: 'Usuario',
    handlePlaceholder: '@cuenta',
    platform: 'Plataforma',
    url: 'URL del perfil',
    urlHelp: 'Perfil público de esta cuenta. Ejemplo: https://www.tiktok.com/@cuenta',
    notes: 'Notas',
    empty: 'Todavía no hay cuentas de referencia.',
    invalid: 'Escribe al menos un usuario para guardar la cuenta.',
    ignoredTitle: 'Posts filtrados',
    ignoredHelp: 'Posts que el agente no debe volver a proponer para esta cuenta.',
    postUrl: 'URL del post',
    postUrlPlaceholder: 'https://www.tiktok.com/@cuenta/video/123…',
    reason: 'Motivo',
    reasonPlaceholder: 'ya hecho',
    addPost: 'Agregar al filtro',
    removePost: 'Quitar',
    postId: 'ID del post',
    postInvalid: 'Pega una URL de post que contenga el ID.',
    noIgnored: 'Sin posts filtrados.',
  },
  ja: {
    title: '参考アカウント',
    help: 'エージェントが型を取り込むアカウント。再提案してほしくない投稿を除外できます。',
    add: 'アカウントを追加',
    edit: '編集',
    save: 'アカウントを保存',
    cancel: 'キャンセル',
    remove: '削除',
    handle: 'ユーザー名',
    handlePlaceholder: '@account',
    platform: 'プラットフォーム',
    url: 'プロフィールURL',
    urlHelp: 'このアカウントの公開プロフィール。例：https://www.tiktok.com/@account',
    notes: 'メモ',
    empty: '参考アカウントはまだありません。',
    invalid: '保存するには少なくともユーザー名を入力してください。',
    ignoredTitle: '除外した投稿',
    ignoredHelp: 'このアカウントでエージェントが再提案してはいけない投稿。',
    postUrl: '投稿URL',
    postUrlPlaceholder: 'https://www.tiktok.com/@account/video/123…',
    reason: '理由',
    reasonPlaceholder: '作成済み',
    addPost: 'フィルターに追加',
    removePost: '削除',
    postId: '投稿ID',
    postInvalid: '投稿IDを含むURLを貼り付けてください。',
    noIgnored: '除外した投稿はありません。',
  },
}
