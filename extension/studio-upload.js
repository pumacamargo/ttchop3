// ttchop3 — Lógica pura de la subida de métricas de TikTok Studio a Firestore.
//
// FASE 2 (subir): a diferencia de `content.js` (productos) y de la captura de la fase 1
// (`studio-content.js`), este módulo NO lee ni escribe `chrome.storage.local`: recibe las
// capturas ya guardadas (`studioSamples`) y las traduce al documento de la publicación de
// ttchop3. El service worker (`background.js`) es quien tiene la sesión y hace el PATCH.
//
// Aquí solo viven funciones puras y testeables con `node`, igual que `product-doc.js`:
// deduplicar capturas, armar el elemento de `metrics` y tipar los valores para la API REST.
//
// Destino: `users/{uid}/channels/{cid}/publications/{pid}`, donde `pid` es la publicación
// cuyo `postId` coincide con el `item_id` del video capturado.

export const STUDIO_SOURCE = 'tiktok-studio'

// Campos del documento que se escriben con updateMask (PATCH parcial: el resto del documento
// — name, modules, status, notas, etc. — no se toca).
export const studioPatchFields = ['postUrl', 'postId', 'published', 'publishedAt', 'metrics']

// --- Enteros y segundos ---------------------------------------------------------------
// Los contadores y `duration` llegan como string / número desde el crudo de TikTok Studio.
// Un valor raro nunca rompe la subida: se degrada a 0.
export function toInt(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

// `duration` viene en MILISEGUNDOS; el documento lo guarda en segundos con decimales
// (doubleValue): 36167 -> 36.167.
export function toSeconds(durationMs) {
  const n = Number(durationMs)
  return Number.isFinite(n) && n >= 0 ? n / 1000 : 0
}

// Fecha de publicación del post: `post_time` (o `create_time`) en segundos epoch -> ISO.
// Sin fecha válida se devuelve cadena vacía (no se inventa una fecha).
export function postPublishedAt(item) {
  const raw = item?.post_time ?? item?.create_time
  const seconds = Number(raw)
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  return new Date(seconds * 1000).toISOString()
}

// --- Handle y URL canónica ------------------------------------------------------------
const cleanHandle = (value) => String(value ?? '').trim().replace(/^@+/, '')

export function postUrlFor(account, itemId) {
  const handle = cleanHandle(account)
  const id = String(itemId ?? '').trim()
  if (!handle || !id) return ''
  return `https://www.tiktok.com/@${handle}/video/${id}`
}

// Cuenta tomada de un postUrl ya guardado (respaldo cuando la captura no trajo handle).
export function accountFromUrl(url) {
  const match = String(url ?? '').match(/@([A-Za-z0-9_.]+)\/video\//)
  return match ? match[1] : ''
}

// --- Deduplicación de capturas --------------------------------------------------------
// Toma TODAS las capturas de `studioSamples`, saca cada `item_list[]` y, por cada `item_id`,
// se queda con la captura MÁS RECIENTE (`capturadoEn`). Devuelve:
//   { itemId, item, capturedAt, cuenta }
export function dedupeSamples(samples) {
  const byItem = new Map()
  for (const sample of Array.isArray(samples) ? samples : []) {
    const crudo = sample?.crudo
    if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) continue
    if (!Array.isArray(crudo.item_list)) continue
    const capturedAt = typeof sample?.capturadoEn === 'string' ? sample.capturadoEn : ''
    const cuenta = cleanHandle(sample?.cuenta)
    for (const item of crudo.item_list) {
      if (!item || item.item_id === undefined || item.item_id === null) continue
      const itemId = String(item.item_id)
      const previous = byItem.get(itemId)
      if (previous && previous.capturedAt >= capturedAt) continue
      byItem.set(itemId, { itemId, item, capturedAt, cuenta })
    }
  }
  return [...byItem.values()]
}

// --- Elemento de `metrics` ------------------------------------------------------------
// Un elemento por captura (así queda histórico): { capturedAt, source, publishedAt,
// durationS, views, likes, comments, shares, favorites }.
export function metricsElement(video) {
  const item = video?.item || {}
  return {
    capturedAt: String(video?.capturedAt || ''),
    source: STUDIO_SOURCE,
    publishedAt: postPublishedAt(item),
    durationS: toSeconds(item.duration),
    views: toInt(item.play_count),
    likes: toInt(item.like_count),
    comments: toInt(item.comment_count),
    shares: toInt(item.share_count),
    favorites: toInt(item.favorite_count),
  }
}

const sameMetric = (metric) =>
  `${String(metric?.capturedAt || '')}|${String(metric?.source || '')}`

// Une los elementos nuevos con los que ya había en la publicación, sin duplicar el mismo
// `capturedAt` + `source` (volver a subir la misma captura no acumula basura).
export function mergeMetrics(existing, additions) {
  const out = Array.isArray(existing) ? existing.slice() : []
  const seen = new Set(out.map(sameMetric))
  for (const metric of additions) {
    const key = sameMetric(metric)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(metric)
  }
  return out
}

// --- Tipado para la API REST de Firestore ---------------------------------------------
// OJO: el cuerpo del documento es { fields: { <campo>: <Value> } }, nunca { fields: { mapValue } }.
function metricValue(metric) {
  return {
    mapValue: {
      fields: {
        capturedAt: { stringValue: String(metric.capturedAt || '') },
        source: { stringValue: String(metric.source || '') },
        publishedAt: { stringValue: String(metric.publishedAt || '') },
        durationS: { doubleValue: Number(metric.durationS) || 0 },
        views: { integerValue: String(toInt(metric.views)) },
        likes: { integerValue: String(toInt(metric.likes)) },
        comments: { integerValue: String(toInt(metric.comments)) },
        shares: { integerValue: String(toInt(metric.shares)) },
        favorites: { integerValue: String(toInt(metric.favorites)) },
      },
    },
  }
}

export function metricsToFirestore(metrics) {
  return {
    arrayValue: {
      values: (Array.isArray(metrics) ? metrics : []).map(metricValue),
    },
  }
}

// Cuerpo del PATCH: solo los campos presentes (y su mismo conjunto para el updateMask).
// Sin `account` no se puede armar `postUrl`: se omite ese campo en vez de inventar una URL.
export function buildStudioPatch({ postUrl, postId, publishedAt, metrics }) {
  const fields = {
    postId: { stringValue: String(postId || '') },
    published: { booleanValue: true },
    publishedAt: { stringValue: String(publishedAt || '') },
    metrics: metricsToFirestore(metrics),
  }
  if (postUrl) fields.postUrl = { stringValue: String(postUrl) }
  return { fields, mask: Object.keys(fields) }
}

// Decodifica los valores tipados que devuelve Firestore (mismo criterio que `product-doc`
// no necesita: aquí sí hay que LEER los `metrics` actuales antes de reescribirlos).
export function decodeValue(value) {
  if (value === null || value === undefined) return null
  if ('stringValue' in value) return value.stringValue
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('nullValue' in value) return null
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue)
  if ('mapValue' in value) {
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([key, val]) => [key, decodeValue(val)]),
    )
  }
  return null
}

export function decodeFields(document) {
  return Object.fromEntries(
    Object.entries(document?.fields || {}).map(([key, value]) => [key, decodeValue(value)]),
  )
}
