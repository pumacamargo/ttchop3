// Ranking por vistas de las publicaciones de un canal, usando la captura MÁS RECIENTE de cada una.
import fs from 'node:fs'
import { homedir } from 'node:os'

const cfgPath = homedir() + '/.config/configstore/firebase-tools.json'
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
let token = cfg.tokens?.access_token
if (!token || (cfg.tokens.expires_at || 0) < Date.now() + 60000) {
  const body = new URLSearchParams({
    grant_type: 'refresh_token', refresh_token: cfg.tokens.refresh_token,
    client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
    client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
  })
  const r = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body })).json()
  token = r.access_token
  cfg.tokens.access_token = token; cfg.tokens.expires_at = Date.now() + r.expires_in * 1000
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2))
}
const dec = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue)
  : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]))
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : null

const api = 'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'
const uid = 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const cid = process.argv[2] || 'Fbf0gEmVBtRtNbe6NP6M'
let page = null
const filas = []
while (true) {
  const u = `${api}/users/${uid}/channels/${cid}/publications?pageSize=100` + (page ? `&pageToken=${page}` : '')
  const r = await (await fetch(u, { headers: { Authorization: 'Bearer ' + token } })).json()
  for (const doc of r.documents || []) {
    const d = Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, dec(v)]))
    const met = Array.isArray(d.metrics) ? d.metrics : []
    if (!met.length) continue
    const ult = met.reduce((a, b) => ((a.capturedAt || '') > (b.capturedAt || '') ? a : b))
    const prim = met.reduce((a, b) => ((a.capturedAt || '') < (b.capturedAt || '') ? a : b))
    filas.push({ name: d.name, title: (d.modules?.['15']?.data?.title) || '', views: ult.views, likes: ult.likes,
                 comments: ult.comments, shares: ult.shares, capturedAt: ult.capturedAt, viewsIniciales: prim.views,
                 delta: (ult.views || 0) - (prim.views || 0), postUrl: d.postUrl || '', capturas: met.length })
  }
  page = r.nextPageToken
  if (!page) break
}
filas.sort((a, b) => (b.views || 0) - (a.views || 0))
console.log(`publicaciones con métricas: ${filas.length} (captura más reciente de cada una)\n`)
filas.forEach((f, i) => {
  const pos = String(i + 1).padStart(2)
  console.log(`${pos}. ${String(f.views).padStart(7)} views · ${String(f.likes).padStart(4)} likes · ${String(f.comments).padStart(2)} com · +${f.delta} desde la 1ª lectura (${f.capturas} capturas)`)
  console.log(`    ${f.name}`)
  console.log(`    ${f.title.slice(0, 60)}`)
  console.log(`    ${f.postUrl}`)
})
const total = filas.reduce((s, f) => s + (f.views || 0), 0)
console.log(`\nTOTAL de vistas de las ${filas.length} publicaciones: ${total.toLocaleString('en-US')}`)
