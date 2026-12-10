// Administrative access to the disposable ttchop3 Auth accounts.
//
// The disposable QA users delete themselves with their own ID token, but that
// token can be stale or rotated by the client SDK (the suite stores it in
// localStorage, not always the live copy), which made runs fail with
// `400 INVALID_ID_TOKEN` and leave the account behind. The reliable path is the
// same one used to clean an orphan by hand: the OAuth token of the local
// `firebase login` session, with `accounts:delete` addressed by `localId`.
//
// This module reads that token from the firebase-tools configstore and refreshes
// it when it has expired, so the suite never depends on a live browser session.
// No secret is hardcoded: the client id/secret are firebase-tools' own public
// CLI credentials, and the token/refresh token live only in the local store.
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PROJECT = 'ttchop3'
const CONFIGSTORE = join(homedir(), '.config/configstore/firebase-tools.json')
// firebase-tools CLI OAuth client (public values, see firebase-tools lib/api.js).
const CLIENT_ID = '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com'
const CLIENT_SECRET = 'j9iVZfS8kkCEFUPaAeJV0sAi'
// El endpoint /o/oauth2/v3/token de accounts.google.com quedo muerto (404); el
// intercambio de refresh token vive en oauth2.googleapis.com/token. Con la URL vieja
// el refresco falla con un 404 en HTML y parece un problema de permisos.
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const ROOT = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`

function readStore() {
  try {
    return JSON.parse(readFileSync(CONFIGSTORE, 'utf8'))
  } catch {
    throw new Error('No hay sesion de firebase-tools. Corre `firebase login` primero.')
  }
}

// A valid access token for the CLI session, refreshed on demand. The configstore
// is the single source of truth; refreshed tokens are written back so later
// steps (and other scripts) reuse them.
export async function adminAccessToken() {
  const store = readStore()
  const tokens = store.tokens
  if (!tokens?.refresh_token) {
    throw new Error('La sesion de firebase-tools no tiene refresh token. Corre `firebase login`.')
  }
  if (tokens.access_token && (tokens.expires_at ?? 0) - 60_000 > Date.now()) {
    return tokens.access_token
  }
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }).toString(),
  })
  const body = await response.text()
  if (!response.ok) {
    throw new Error(`El token de firebase-tools no se pudo refrescar (${response.status}): ${body}`)
  }
  const refreshed = JSON.parse(body)
  tokens.access_token = refreshed.access_token
  tokens.expires_at = Date.now() + Number(refreshed.expires_in) * 1000
  if (refreshed.refresh_token) tokens.refresh_token = refreshed.refresh_token
  writeFileSync(CONFIGSTORE, JSON.stringify(store))
  return tokens.access_token
}

// A result carries the raw status and body so a failure can report WHY it
// failed (the previous cleanup only surfaced the bare status code).
async function request(url, { method = 'GET', body } = {}) {
  const token = await adminAccessToken()
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: response.status, text: await response.text() }
}

export async function adminDeleteAccount(localId) {
  return request(`${ROOT}/accounts:delete`, { method: 'POST', body: { localId } })
}

export async function adminLookup(localId) {
  const result = await request(`${ROOT}/accounts:lookup`, {
    method: 'POST',
    body: { localId: [localId] },
  })
  let usersLeft = null
  if (result.status === 200) usersLeft = JSON.parse(result.text).users?.length ?? 0
  else if (result.text.includes('USER_NOT_FOUND')) usersLeft = 0
  return { status: result.status, usersLeft, text: result.text }
}

// Every Auth account in the project, paged. Used to prove no disposable account
// survived the suite.
export async function listAuthAccounts() {
  const token = await adminAccessToken()
  const users = []
  let pageToken
  do {
    const query = `maxResults=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`
    const response = await fetch(`${ROOT}/accounts:batchGet?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`No se pudieron listar las cuentas Auth (${response.status}): ${text}`)
    }
    const page = JSON.parse(text)
    for (const user of page.users ?? []) users.push({ uid: user.localId, email: user.email })
    pageToken = page.nextPageToken
  } while (pageToken)
  return users
}
