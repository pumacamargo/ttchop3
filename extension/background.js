// TTChop3 service worker (Manifest V3, ES module).
//
// It owns three things and nothing else:
//   1. the Firebase Auth session (sign-in, refresh, sign-out) kept in
//      chrome.storage.local — the password is never stored, only the tokens;
//   2. the list of the signed-in user's channels, read from Firestore;
//   3. writing one product document into the channel the user picked.
//
// All Firestore access uses the user's own ID token and therefore the SAME
// firestore.rules as the webapp: there is no admin credential anywhere here.
import { FIREBASE_CONFIG } from './firebase-config.js'
import {
  channelFromDocument,
  parseProductId,
  productDocId,
  productDocument,
  productImportPatch,
  productPatchFields,
  toFirestoreFields,
} from './product-doc.js'
import {
  accountFromUrl,
  buildStudioPatch,
  decodeFields,
  dedupeSamples,
  mergeMetrics,
  metricsElement,
  postUrlFor,
} from './studio-upload.js'

// Every user-facing fallback error comes from `_locales/<lang>/messages.json`
// through `chrome.i18n`, so the worker never shows a loose string.
const t = (key) => chrome.i18n.getMessage(key) || key

const AUTH_KEY = 'ttchop3_auth'
const DOCUMENTS = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents`

async function getStoredAuth() {
  const data = await chrome.storage.local.get(AUTH_KEY)
  return data[AUTH_KEY] || null
}

async function setStoredAuth(auth) {
  await chrome.storage.local.set({ [AUTH_KEY]: auth })
}

async function clearStoredAuth() {
  await chrome.storage.local.remove(AUTH_KEY)
}

async function signIn(email, password) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_CONFIG.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  )
  const data = await res.json()
  if (!res.ok) throw new Error(data.error?.message || t('errorSignInFailed'))
  const auth = {
    idToken: data.idToken,
    refreshToken: data.refreshToken,
    uid: data.localId,
    email: data.email,
    expiresAt: Date.now() + Number(data.expiresIn) * 1000,
  }
  await setStoredAuth(auth)
  return auth
}

async function refreshIdToken(auth) {
  const res = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_CONFIG.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(auth.refreshToken)}`,
    },
  )
  const data = await res.json()
  if (!res.ok) throw new Error(data.error?.message || t('errorRefreshSession'))
  const updated = {
    idToken: data.id_token,
    refreshToken: data.refresh_token,
    uid: data.user_id,
    email: auth.email,
    expiresAt: Date.now() + Number(data.expires_in) * 1000,
  }
  await setStoredAuth(updated)
  return updated
}

// The ID token lives one hour; refresh it a minute early so a save never fails
// with a stale token.
async function getValidAuth() {
  let auth = await getStoredAuth()
  if (!auth) return null
  if (Date.now() > auth.expiresAt - 60000) auth = await refreshIdToken(auth)
  return auth
}

function authHeaders(auth) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.idToken}` }
}

async function firestoreError(res, fallback) {
  const data = await res.json().catch(() => ({}))
  return new Error(data.error?.message || `${fallback} (${res.status})`)
}

async function fetchChannels(auth) {
  const res = await fetch(`${DOCUMENTS}/users/${auth.uid}/channels?pageSize=100`, {
    headers: authHeaders(auth),
  })
  if (!res.ok) throw await firestoreError(res, t('errorReadChannels'))
  const data = await res.json()
  return (data.documents || []).map(channelFromDocument)
}

async function fetchProducts(auth, channelId) {
  const res = await fetch(
    `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/products?pageSize=300`,
    { headers: authHeaders(auth) },
  )
  if (!res.ok) throw await firestoreError(res, t('errorReadProducts'))
  const data = await res.json()
  return data.documents || []
}

function productIdOf(document) {
  const guardado = document?.fields?.productId?.stringValue || ''
  if (guardado) return guardado
  // Los productos guardados antes del arreglo (enlaces con babosa) no traen id: se saca de
  // su URL para que la reimportación los reconozca en vez de crear un duplicado.
  return parseProductId(document?.fields?.url?.stringValue || '')
}

function docIdOf(document) {
  return String(document?.name || '')
    .split('/')
    .pop()
}

// --- Subida de métricas de TikTok Studio (fase 2) -----------------------------------------
// Lee las publicaciones del canal (con paginación), empareja cada video capturado con la
// publicación cuyo `postId` coincide con el `item_id`, y escribe SOLO esos documentos con
// updateMask. Un video sin publicación se cuenta como «sin ficha»: nunca se crea un documento.
async function fetchPublications(auth, channelId) {
  const documents = []
  let pageToken = ''
  do {
    const query = `pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`
    const res = await fetch(
      `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/publications?${query}`,
      { headers: authHeaders(auth) },
    )
    if (!res.ok) throw await firestoreError(res, t('errorReadPublications'))
    const data = await res.json()
    documents.push(...(data.documents || []))
    pageToken = data.nextPageToken || ''
  } while (pageToken)
  return documents
}

// Canal preferido guardado por el popup (el último que eligió). Solo ORDENA la búsqueda: si el
// usuario no tiene ninguno guardado, se empieza igual y se recorren todos los canales.
const PREFERRED_CHANNEL_KEY = 'ttchop3_channel'

async function getPreferredChannelId() {
  try {
    const data = await chrome.storage.local.get(PREFERRED_CHANNEL_KEY)
    const value = data[PREFERRED_CHANNEL_KEY]
    return typeof value === 'string' ? value : ''
  } catch (error) {
    return ''
  }
}

// Escribe las métricas de los videos que encuentren su publicación (mismo `postId` que el
// `item_id`) en UN canal y acumula el resultado en `acc`. Los videos ya emparejados en un canal
// anterior (`acc.matched`) se saltan, de modo que el primero que tenga la publicación la
// actualiza y los demás canales no la reescriben.
async function uploadChannelMetrics(auth, channelId, videos, acc) {
  const publications = await fetchPublications(auth, channelId)

  // Índice postId -> publicación, para emparejar por item_id. Si dos publicaciones comparten
  // postId (no debería), gana la primera y la segunda se ignora.
  const byPostId = new Map()
  for (const document of publications) {
    const fields = decodeFields(document)
    const postId = String(fields.postId || '')
    if (postId && !byPostId.has(postId)) byPostId.set(postId, { id: docIdOf(document), fields })
  }

  // Agrupa los videos emparejados por publicación: un PATCH por documento (fusiona métricas).
  const groups = new Map()
  for (const video of videos) {
    if (acc.matched.has(video.itemId)) continue
    const publication = byPostId.get(video.itemId)
    if (!publication) continue
    acc.matched.add(video.itemId)
    let group = groups.get(publication.id)
    if (!group) {
      group = { id: publication.id, existing: publication.fields, videos: [] }
      groups.set(publication.id, group)
    }
    group.videos.push(video)
  }

  for (const group of groups.values()) {
    try {
      const additions = group.videos.map(metricsElement)
      const metrics = mergeMetrics(group.existing.metrics, additions)
      const { itemId, cuenta } = group.videos[0]
      const postUrl =
        postUrlFor(cuenta, itemId) || postUrlFor(accountFromUrl(group.existing.postUrl), itemId)
      const patch = buildStudioPatch({
        postUrl,
        postId: itemId,
        publishedAt: additions[0]?.publishedAt || '',
        metrics,
      })
      const mask = patch.mask.map((name) => `updateMask.fieldPaths=${name}`).join('&')
      const res = await fetch(
        `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/publications/${group.id}?${mask}`,
        {
          method: 'PATCH',
          headers: authHeaders(auth),
          body: JSON.stringify({ fields: patch.fields }),
        },
      )
      if (!res.ok) throw await firestoreError(res, t('errorUploadMetrics'))
      acc.subidos += group.videos.length
      acc.publicaciones++
    } catch (error) {
      // Un video con problema no aborta el lote: se acumula y se reporta en la UI.
      acc.errores.push({
        itemIds: group.videos.map((video) => video.itemId),
        message: error.message,
      })
    }
  }
}

// Subida de métricas de Studio. Con `channelId` (popup) escribe SOLO en ese canal; sin él (botón
// flotante de TikTok Studio) empareja por `postId` en TODOS los canales del usuario, empezando
// por el que el popup tenga guardado. Un video sin publicación en ningún canal se cuenta como
// «sin ficha»: nunca se crea un documento.
async function uploadStudioMetrics(auth, channelId, samples) {
  const videos = dedupeSamples(samples)
  let channelIds
  if (channelId) {
    channelIds = [channelId]
  } else {
    const channels = await fetchChannels(auth)
    if (!channels.length) throw new Error(t('errorNoChannels'))
    channelIds = channels.map((channel) => channel.id)
    const preferred = await getPreferredChannelId()
    if (preferred && channelIds.includes(preferred)) {
      channelIds = [preferred, ...channelIds.filter((id) => id !== preferred)]
    }
  }

  const acc = { subidos: 0, publicaciones: 0, errores: [], matched: new Set() }
  for (const id of channelIds) {
    await uploadChannelMetrics(auth, id, videos, acc)
  }
  return {
    videos: videos.length,
    subidos: acc.subidos,
    publicaciones: acc.publicaciones,
    sinFicha: videos.length - acc.matched.size,
    errores: acc.errores,
  }
}

// Saving is idempotent per product: an import of a product that already lives in
// the channel refreshes the scraped fields and leaves `top`, `topOrder` and
// `ideas` exactly as the user left them.
async function saveProduct(auth, channelId, scraped) {
  if (!channelId) throw new Error(t('errorPickChannel'))
  const document = productDocument(scraped, { savedBy: auth.email })
  const patch = productImportPatch(scraped, { savedBy: auth.email })
  const existing = document.productId
    ? (await fetchProducts(auth, channelId)).find(
        (item) => productIdOf(item) === document.productId,
      )
    : null
  if (existing) {
    const id = docIdOf(existing)
    const fields = toFirestoreFields({ ...document, ...patch })
    const body = {}
    for (const name of productPatchFields) body[name] = fields[name]
    const mask = productPatchFields.map((name) => `updateMask.fieldPaths=${name}`).join('&')
    const res = await fetch(
      `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/products/${id}?${mask}`,
      { method: 'PATCH', headers: authHeaders(auth), body: JSON.stringify({ fields: body }) },
    )
    if (!res.ok) throw await firestoreError(res, t('errorUpdateProduct'))
    return { product: { ...document, id }, replaced: true }
  }
  let id = productDocId(document)
  let res = await fetch(
    `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/products?documentId=${id}`,
    {
      method: 'POST',
      headers: authHeaders(auth),
      body: JSON.stringify({ fields: toFirestoreFields(document) }),
    },
  )
  if (res.status === 409) {
    id = productDocId({}, () => Math.random())
    res = await fetch(
      `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/products?documentId=${id}`,
      {
        method: 'POST',
        headers: authHeaders(auth),
        body: JSON.stringify({ fields: toFirestoreFields(document) }),
      },
    )
  }
  if (!res.ok) throw await firestoreError(res, t('errorSaveProduct'))
  return { product: { ...document, id }, replaced: false }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  ;(async () => {
    try {
      if (message.type === 'LOGIN') {
        const auth = await signIn(message.email, message.password)
        sendResponse({ ok: true, email: auth.email, uid: auth.uid })
      } else if (message.type === 'LOGOUT') {
        await clearStoredAuth()
        sendResponse({ ok: true })
      } else if (message.type === 'GET_SESSION') {
        const auth = await getStoredAuth()
        sendResponse({ ok: true, email: auth?.email || null, uid: auth?.uid || null })
      } else if (message.type === 'GET_CHANNELS') {
        const auth = await getValidAuth()
        if (!auth) {
          sendResponse({ ok: false, error: 'NOT_LOGGED_IN' })
          return
        }
        sendResponse({ ok: true, channels: await fetchChannels(auth) })
      } else if (message.type === 'SAVE_PRODUCT') {
        const auth = await getValidAuth()
        if (!auth) {
          sendResponse({ ok: false, error: 'NOT_LOGGED_IN' })
          return
        }
        const result = await saveProduct(auth, message.channelId, message.scraped)
        sendResponse({ ok: true, ...result })
      } else if (message.type === 'UPLOAD_STUDIO_METRICS') {
        const auth = await getValidAuth()
        if (!auth) {
          sendResponse({ ok: false, error: 'NOT_LOGGED_IN' })
          return
        }
        const result = await uploadStudioMetrics(auth, message.channelId, message.samples)
        sendResponse({ ok: true, ...result })
      } else {
        sendResponse({ ok: false, error: 'UNKNOWN_MESSAGE' })
      }
    } catch (error) {
      sendResponse({ ok: false, error: error.message })
    }
  })()
  return true
})
