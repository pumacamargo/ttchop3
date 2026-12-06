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
  productDocId,
  productDocument,
  productImportPatch,
  productPatchFields,
  toFirestoreFields,
} from './product-doc.js'

const AUTH_KEY = 'ttchop3_auth'
const LAST_CHANNEL_KEY = 'ttchop3_last_channel'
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
  if (!res.ok) throw new Error(data.error?.message || 'No se pudo iniciar sesion')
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
  if (!res.ok) throw new Error(data.error?.message || 'No se pudo refrescar la sesion')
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
  if (!res.ok) throw await firestoreError(res, 'No se pudieron leer los canales')
  const data = await res.json()
  return (data.documents || []).map(channelFromDocument)
}

async function fetchProducts(auth, channelId) {
  const res = await fetch(
    `${DOCUMENTS}/users/${auth.uid}/channels/${channelId}/products?pageSize=300`,
    { headers: authHeaders(auth) },
  )
  if (!res.ok) throw await firestoreError(res, 'No se pudieron leer los productos')
  const data = await res.json()
  return data.documents || []
}

function productIdOf(document) {
  return document?.fields?.productId?.stringValue || ''
}

function docIdOf(document) {
  return String(document?.name || '')
    .split('/')
    .pop()
}

// Saving is idempotent per product: an import of a product that already lives in
// the channel refreshes the scraped fields and leaves `top`, `topOrder` and
// `ideas` exactly as the user left them.
async function saveProduct(auth, channelId, scraped) {
  if (!channelId) throw new Error('Elige un canal')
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
    if (!res.ok) throw await firestoreError(res, 'No se pudo actualizar el producto')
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
  if (!res.ok) throw await firestoreError(res, 'No se pudo guardar el producto')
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
      } else if (message.type === 'GET_LAST_CHANNEL') {
        const data = await chrome.storage.local.get(LAST_CHANNEL_KEY)
        sendResponse({ ok: true, channelId: data[LAST_CHANNEL_KEY] || '' })
      } else if (message.type === 'SET_LAST_CHANNEL') {
        await chrome.storage.local.set({ [LAST_CHANNEL_KEY]: message.channelId || '' })
        sendResponse({ ok: true })
      } else {
        sendResponse({ ok: false, error: 'UNKNOWN_MESSAGE' })
      }
    } catch (error) {
      sendResponse({ ok: false, error: error.message })
    }
  })()
  return true
})
