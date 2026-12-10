#!/usr/bin/env node
// Borra UNA publicacion de ttchop3 (documento + subcoleccion `revisions`), SIN agente.
//
// POR QUE EXISTE
// La corrida REAL del modulo 5 exige una publicacion DESECHABLE: se crea
// (`scripts/project-action.mjs`, accion createPublication), se corre el modulo 5 con
// --write y luego se borra. La app SI sabe borrar una publicacion — su boton Delete
// (Overview) llama a `remove(uid, channel, 'publications', id)` en `src/lib/data.js` —
// pero no habia CLI para hacerlo desde una terminal. Este script hace EXACTAMENTE la
// misma operacion que `data.js#remove`: borra primero la subcoleccion `revisions`
// (Firestore no borra subcolecciones en cascada) y despues el documento, con el mismo
// token OAuth de la sesion local de `firebase login` (via `qa/admin.mjs`) que ya usan
// `tasks-mark.mjs` y `module5-recordings.mjs`.
//
// SEGURIDAD
// Por defecto se NIEGA a borrar una publicacion cuyo nombre no traiga una marca de
// prueba (`-test` o `test`). `--force` salta la marca (para un borrado deliberado de
// verdad). Borra por id EXACTO, nunca por patron. Lee de vuelta (404 del documento y
// 0 revisiones) como unica prueba de que quedo borrado.
//
// USO
//   node scripts/publication-delete.mjs --channel <cid|nombre> --publication <pid|nombre> [--force]
//
// No contiene secretos. No toca otra coleccion ni otro canal.
import { adminAccessToken } from '../qa/admin.mjs'

const PROJECT = 'ttchop3'
const UID = process.env.TTCHOP3_UID || 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name)
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const CHANNEL_ARG = arg('--channel')
const PUB_ARG = arg('--publication')
const FORCE = process.argv.includes('--force')

function decode(value) {
  if (value === null || value === undefined) return null
  if ('stringValue' in value) return value.stringValue
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('nullValue' in value) return null
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode)
  if ('mapValue' in value)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decode(v)]),
    )
  return null
}
const fields = (doc) =>
  Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, decode(v)]))

async function request(path, { method = 'GET' } = {}) {
  const token = await adminAccessToken()
  const response = await fetch(`${ROOT}/${path}`.replace(/\/$/, ''), {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  return { ok: response.ok, status: response.status, text: await response.text() }
}
async function list(path) {
  const r = await request(path)
  if (r.status === 404) return []
  if (!r.ok) throw new Error(`Firestore ${r.status}: ${r.text.slice(0, 200)}`)
  return (JSON.parse(r.text).documents || []).map((d) => ({
    id: d.name.split('/').pop(),
    ...fields(d),
  }))
}
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

function fail(msg) {
  console.error(`BORRAR ERROR: ${msg}`)
  process.exit(1)
}

async function main() {
  if (!CHANNEL_ARG || !PUB_ARG)
    fail('uso: --channel <cid|nombre> --publication <pid|nombre> [--force]')

  // 1) Canal y publicacion (id exacto o parte del nombre), igual que el modulo 5.
  const channels = await list(`users/${UID}/channels?pageSize=50`)
  const channel =
    channels.find((c) => c.id === CHANNEL_ARG) ||
    channels.find((c) => norm(c.name).includes(norm(CHANNEL_ARG)))
  if (!channel)
    fail(`canal "${CHANNEL_ARG}" no encontrado (tengo: ${channels.map((c) => c.name).join(', ')})`)

  const pubs = await list(`users/${UID}/channels/${channel.id}/publications?pageSize=200`)
  const pub =
    pubs.find((p) => p.id === PUB_ARG) ||
    pubs.find((p) => norm(p.name).includes(norm(PUB_ARG)))
  if (!pub) fail(`publicacion "${PUB_ARG}" no encontrada en ${channel.name}`)

  const BASE = `users/${UID}/channels/${channel.id}/publications/${pub.id}`

  // 2) Lectura del nombre real (la lista no trae todos los campos) + guarda de prueba.
  const doc = await request(BASE)
  if (doc.status === 404) fail(`la publicacion ${pub.id} ya no existe`)
  if (!doc.ok) fail(`GET ${doc.status}: ${doc.text.slice(0, 200)}`)
  const name = fields(JSON.parse(doc.text)).name || ''
  if (!FORCE && !/-?test/i.test(name))
    fail(
      `la publicacion ${pub.id} («${name}») no trae marca de prueba; ` +
        'usa --force solo si de verdad quieres borrarla',
    )

  // 3) Borrar la subcoleccion `revisions` (Firestore no la borra en cascada), luego el doc.
  const revisions = await list(`${BASE}/revisions?pageSize=400`)
  for (const r of revisions) {
    const d = await request(`${BASE}/revisions/${r.id}`, { method: 'DELETE' })
    if (!d.ok && d.status !== 404) fail(`DELETE revision ${r.id} ${d.status}`)
  }
  const del = await request(BASE, { method: 'DELETE' })
  if (!del.ok && del.status !== 404) fail(`DELETE ${del.status}: ${del.text.slice(0, 200)}`)

  // 4) Lectura de vuelta: la unica prueba de que quedo borrado.
  const after = await request(BASE)
  const left = await list(`${BASE}/revisions?pageSize=400`)
  if (after.status !== 404 || left.length)
    fail(`no quedo borrado: GET=${after.status} revisiones=${left.length}`)
  console.log(
    `BORRAR OK canal=${channel.name} pub=${pub.id} revisiones_borradas=${revisions.length} ` +
      `documento=404 nombre="${name}"`,
  )
}

main().catch((error) => fail(error.message))
