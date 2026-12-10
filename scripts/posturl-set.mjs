#!/usr/bin/env node
// Escribe el `postUrl` (link del PROPIO post) de una publicacion de ttchop3 SIN agente.
//
// POR QUE EXISTE
// La publicacion de ttchop3 guarda en `postUrl` el link del video de REFERENCIA (el del
// creador que se recreo, p.ej. @elcapitanc1) y `metrics` vacio, asi que no se puede cruzar
// con TikTok para ver que video funciono mejor. Sacar y escribir ese link a mano era una
// sesion de agente larga y repetitiva (palanca 1 del plan de costo). Aqui es determinista.
//
// ENTRADA EXPLICITA: --channel <cid|nombre> --publication <pid|nombre> --url <url>.
// El emparejamiento post <-> publicacion lo confirma Arturo; el script NO lo adivina.
//
// USO
//   node scripts/posturl-set.mjs --channel "Hamaca Shop" --list      # que publicaciones hay
//   node scripts/posturl-set.mjs --channel "Hamaca Shop" --publication "la FALSA" \
//        --url "https://www.tiktok.com/@hamaca.shop/video/123" [--metrics '<json>']
//
//   Sin --write es DRY-RUN: imprime que escribiria y el postUrl ANTERIOR, sin tocar nada.
//   --write  hace el PATCH con updateMask=postUrl (+metrics si se pasa) y lee de vuelta.
//
// Escribe SOLO esos campos (no pisa el resto del documento). El token es el OAuth de la
// sesion local de `firebase login` (lo refresca qa/admin.mjs). No lee .env, no imprime tokens.
import { adminAccessToken } from '../qa/admin.mjs'
import { encode } from './project-action.mjs'

const PROJECT = 'ttchop3'
const UID = process.env.TTCHOP3_UID || 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`
const args = process.argv.slice(2)
const DRY = !args.includes('--write')
const LIST = args.includes('--list')

function opt(name) {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const channelArg = opt('--channel')
const publicationArg = opt('--publication')
const urlArg = opt('--url')
const metricsArg = opt('--metrics')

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

async function request(path, { method = 'GET', body } = {}) {
  const token = await adminAccessToken()
  const response = await fetch(`${ROOT}/${path}`.replace(/\/$/, ''), {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { ok: response.ok, status: response.status, text: await response.text() }
}
async function list(path) {
  const r = await request(path)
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

function fail(message) {
  console.error(`POSTURL ERROR: ${message}`)
  process.exit(1)
}

async function main() {
  if (!channelArg)
    fail(
      'uso: node scripts/posturl-set.mjs --channel <cid|nombre> --publication <pid|nombre> --url <url> [--metrics <json>] [--write]',
    )

  const channels = await list(`users/${UID}/channels?pageSize=50`)
  const channel =
    channels.find((c) => c.id === channelArg) ||
    channels.find((c) => norm(c.name).includes(norm(channelArg)))
  if (!channel)
    fail(`no encuentro el canal "${channelArg}" (tengo: ${channels.map((c) => c.name).join(', ')})`)

  const pubs = await list(`users/${UID}/channels/${channel.id}/publications?pageSize=100`)
  if (LIST) {
    for (const p of pubs)
      console.log(
        `- ${p.id} | ${p.name} | postUrl=${p.postUrl ? p.postUrl : '(vacio)'} | published=${p.published}`,
      )
    console.log(`# ${pubs.length} publicaciones en ${channel.name}`)
    return
  }

  if (!publicationArg) fail('falta --publication <pid|nombre> (o usa --list para verlas)')
  const matches = pubs.filter(
    (p) => p.id === publicationArg || norm(p.name).includes(norm(publicationArg)),
  )
  if (matches.length === 0)
    fail(`no encuentro la publicacion "${publicationArg}" en ${channel.name}`)
  if (matches.length > 1)
    fail(
      `"${publicationArg}" casa con ${matches.length} publicaciones en ${channel.name}: ` +
        matches.map((p) => `${p.id} («${p.name}»)`).join(', ') +
        ' — pasa el id',
    )
  const pub = matches[0]

  if (!urlArg) fail('falta --url <url> (sin --url solo se puede usar --list)')
  if (!/^https?:\/\/(www\.)?tiktok\.com\/@[^/]+\/video\/\d+/.test(urlArg))
    fail(
      `la url no parece canonica de TikTok: ${urlArg} (espero https://www.tiktok.com/@cuenta/video/<id>)`,
    )
  const metrics = metricsArg ? JSON.parse(metricsArg) : undefined

  const patchFields = { postUrl: urlArg }
  if (metrics !== undefined) patchFields.metrics = metrics

  if (DRY) {
    console.log(
      `POSTURL DRY canal=${channel.name} publicacion=${pub.id} («${pub.name}») ` +
        `postUrl_ANTERIOR=${pub.postUrl || '(vacio)'} -> NUEVO=${urlArg}` +
        (metrics !== undefined ? ` metrics=${JSON.stringify(metrics)}` : '') +
        ' [no se escribio]',
    )
    return
  }

  const mask = Object.keys(patchFields)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&')
  const body = {
    fields: Object.fromEntries(Object.entries(patchFields).map(([k, v]) => [k, encode(v)])),
  }
  const patch = await request(
    `users/${UID}/channels/${channel.id}/publications/${pub.id}?${mask}`,
    { method: 'PATCH', body },
  )
  if (!patch.ok) fail(`PATCH ${patch.status}: ${patch.text.slice(0, 300)}`)

  // Lectura de vuelta: la unica prueba de que quedo.
  const read = fields(
    JSON.parse((await request(`users/${UID}/channels/${channel.id}/publications/${pub.id}`)).text),
  )
  const ok =
    read.postUrl === urlArg &&
    (metrics === undefined || JSON.stringify(read.metrics) === JSON.stringify(metrics))
  console.log(
    `POSTURL OK canal=${channel.name} publicacion=${read.name} id=${pub.id} ` +
      `postUrl_ANTERIOR=${pub.postUrl || '(vacio)'} postUrl=${read.postUrl} ` +
      `metrics=${JSON.stringify(read.metrics)} verificado=${ok ? 'si' : 'NO'}`,
  )
  if (!ok) fail('la lectura de vuelta no coincide con lo escrito')
}

main().catch((error) => fail(error.message))
