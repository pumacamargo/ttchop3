#!/usr/bin/env node
// Limpieza de imagenes de QA huerfanas en Firebase Storage (proyecto ttchop3).
//
// POR QUE EXISTE ESTE SCRIPT
// Las cuentas desechables ttchop3-qa-* que creaba la suite de QA se borraron,
// pero sus archivos en users/<uid>/... siguen en el bucket. Las reglas de
// Storage (storage.rules) solo permiten borrar si request.auth.uid == uid y la
// cuenta del uid ya NO existe -> cualquier DELETE desde la app da 403. La via
// correcta es administrativa: el token OAuth de `firebase login`.
//
// Se considera HUERFANO todo objeto users/<uid>/... cuyo uid ya no existe en
// Firebase Auth. Asi se conservan intactas las cuentas vivas (p. ej. la de
// Arturo y hermes-dummy). Este script NUNCA toca datos de cuentas existentes.
//
// USO
//   node scripts/cleanup-qa-storage.mjs            # SOLO lista (dry-run)
//   node scripts/cleanup-qa-storage.mjs --delete   # borra los huerfanos
//
// No contiene secretos: lee el access token de la sesion local de firebase-tools
// (~/.config/configstore/firebase-tools.json). Si el token expiro, corre
// `firebase login` y vuelve a intentarlo.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const PROJECT = 'ttchop3'
const DELETE = process.argv.includes('--delete')
const CONFIGSTORE = join(homedir(), '.config/configstore/firebase-tools.json')

function readAccessToken() {
  let store
  try {
    store = JSON.parse(readFileSync(CONFIGSTORE, 'utf8'))
  } catch {
    throw new Error('No hay sesion de firebase-tools. Corre `firebase login` primero.')
  }
  const token = store?.tokens?.access_token
  const expiresAt = store?.tokens?.expires_at ?? 0
  if (!token || expiresAt - 60_000 < Date.now()) {
    throw new Error('El token de firebase-tools expiro. Corre `firebase login` y reintenta.')
  }
  return token
}

const auth = { Authorization: `Bearer ${readAccessToken()}` }

async function getJson(url) {
  const res = await fetch(url, { headers: auth })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} -> ${url}`)
  return res.json()
}

async function main() {
  const buckets = await getJson(`https://storage.googleapis.com/storage/v1/b?project=${PROJECT}`)
  const bucket = buckets.items?.[0]?.name
  if (!bucket) throw new Error(`Sin buckets en el proyecto ${PROJECT}.`)

  // uids que SI existen en Auth: sus archivos NO se tocan.
  const liveUids = new Set()
  let pageToken
  do {
    const url =
      `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:batchGet?maxResults=1000` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
    const page = await getJson(url)
    for (const u of page.users ?? []) liveUids.add(u.localId)
    pageToken = page.nextPageToken
  } while (pageToken)

  const orphans = []
  pageToken = undefined
  do {
    const url =
      `https://storage.googleapis.com/storage/v1/b/${bucket}/o?prefix=users/&maxResults=1000` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
    const page = await getJson(url)
    for (const it of page.items ?? []) {
      const uid = it.name.split('/')[1]
      if (!liveUids.has(uid)) orphans.push({ name: it.name, size: Number(it.size ?? 0) })
    }
    pageToken = page.nextPageToken
  } while (pageToken)

  orphans.sort((a, b) => a.name.localeCompare(b.name))
  const total = orphans.reduce((sum, o) => sum + o.size, 0)
  const uids = new Set(orphans.map((o) => o.name.split('/')[1]))

  console.log(`bucket: ${bucket}`)
  console.log(`cuentas vivas en Auth (intactas): ${liveUids.size}`)
  console.log(`huerfanos: ${orphans.length} archivos en ${uids.size} uids (${total} bytes)`)
  for (const o of orphans) console.log(`  ${o.name}  (${o.size} B)`)

  if (!DELETE) {
    console.log('\nDRY-RUN. Nada borrado. Repite con --delete para eliminarlos.')
    return
  }

  let ok = 0
  for (const o of orphans) {
    const url = `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(o.name)}`
    const res = await fetch(url, { method: 'DELETE', headers: auth })
    if (res.ok) ok++
    else console.error(`FALLO ${res.status} -> ${o.name}`)
  }
  console.log(`\nborrados ${ok}/${orphans.length}.`)
}

main().catch((err) => {
  console.error(`Error: ${err.message}`)
  process.exit(1)
})
