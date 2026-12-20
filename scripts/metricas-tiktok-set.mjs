// Escribe en ttchop3 las métricas de TikTok Studio en las publicaciones de un canal.
// Uso: node escribir_metricas.mjs <archivo.json> [--write] [--canal <cid>]
// El formato del JSON: { "<pid>": { item_id, cuenta, postUrl, publishedAt, metric: {...} } }
// Sin --write es DRY-RUN (dice qué escribiría y en qué publicación, sin tocar nada).
import fs from 'node:fs'
import { homedir } from 'node:os'

const DRY = !process.argv.includes('--write')
const ARCHIVO = process.argv[2] || '/root/payload_metricas.json'
const uid = 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const cidIdx = process.argv.indexOf('--canal')
const cid = cidIdx > 0 ? process.argv[cidIdx + 1] : 'Fbf0gEmVBtRtNbe6NP6M' // Hamaca Shop
const api = 'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'

const cfgPath = homedir() + '/.config/configstore/firebase-tools.json'
let token = null
async function tok() {
  if (token && Date.now() < expira) return token
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
  if (cfg.tokens?.access_token && (cfg.tokens.expires_at || 0) > Date.now() + 60000) {
    token = cfg.tokens.access_token; expira = cfg.tokens.expires_at; return token
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token', refresh_token: cfg.tokens.refresh_token,
    client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
    client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
  })
  const r = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body })).json()
  if (!r.access_token) throw new Error('no pude refrescar el token: ' + JSON.stringify(r).slice(0, 200))
  token = r.access_token; expira = Date.now() + r.expires_in * 1000
  const cfg2 = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
  cfg2.tokens = { ...(cfg2.tokens || {}), access_token: token, expires_at: expira }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg2, null, 2))
  return token
}
let expira = 0

const enc = (v) => (v === null || v === undefined) ? { nullValue: null }
  : typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }
const docFields = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, enc(v)]))
const dec = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue)
  : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]))
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : null

const datos = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'))
const pids = Object.keys(datos)
console.log(`canal ${cid} · publicaciones a actualizar: ${pids.length} · modo: ${DRY ? 'DRY-RUN' : 'ESCRITURA'}`)

let ok = 0, fallos = 0
for (const pid of pids) {
  const d = datos[pid]
  const campos = {
    postUrl: d.postUrl,
    postId: d.item_id,
    published: true,
    publishedAt: d.publishedAt,
    metrics: [d.metric],
  }
  const base = `${api}/users/${uid}/channels/${cid}/publications/${pid}`
  const actual = await (await fetch(base, { headers: { Authorization: 'Bearer ' + await tok() } })).json()
  const prev = actual.fields ? Object.fromEntries(Object.entries(actual.fields).map(([k, v]) => [k, dec(v)])) : null
  if (!prev) { console.log(`  ✗ ${pid}: no encontré el documento`); fallos++; continue }
  if (DRY) {
    console.log(`  ${pid} | ${prev.name}`)
    console.log(`      antes: postUrl=${JSON.stringify(prev.postUrl || '')} postId=${JSON.stringify(prev.postId || '')} published=${prev.published} metrics=${Array.isArray(prev.metrics) ? prev.metrics.length : '?'}`)
    console.log(`      ahora: postUrl=${d.postUrl}`)
    console.log(`             postId=${d.item_id} published=true publishedAt=${d.publishedAt}`)
    console.log(`             metrics=[views=${d.metric.views} likes=${d.metric.likes} comments=${d.metric.comments} shares=${d.metric.shares} dur=${d.metric.durationS}s @${d.metric.capturedAt}]`)
    continue
  }
  const url = base + '?' + Object.keys(campos).map((k) => 'updateMask.fieldPaths=' + k).join('&')
  const r = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await tok(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: docFields(campos) }) })
  if (!r.ok) { console.log(`  ✗ ${pid}: HTTP ${r.status} ${(await r.text()).slice(0, 150)}`); fallos++; continue }
  const back = (await (await fetch(base, { headers: { Authorization: 'Bearer ' + await tok() } })).json()).fields
  const b = Object.fromEntries(Object.entries(back).map(([k, v]) => [k, dec(v)]))
  const bien = b.postId === d.item_id && b.published === true && typeof b.postUrl === 'string' && Array.isArray(b.metrics) && b.metrics.length >= 1
    && b.metrics[0].views === d.metric.views
  console.log(`  ${bien ? '✓' : '✗'} ${pid} | ${b.name} | postId=${b.postId} published=${b.published} views=${b.metrics?.[0]?.views}`)
  bien ? ok++ : fallos++
}
console.log(`\nlisto: ${ok} verificadas · ${fallos} con problema${DRY ? ' (dry-run: no se escribió nada)' : ''}`)
