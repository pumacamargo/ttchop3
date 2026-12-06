// The extension's copy of the ttchop3 product document contract.
//
// Chrome only loads files inside this directory, so the extension cannot import
// `src/lib/products.js`. The app owns the same shape in that file; the three
// copies (app, this one, firestore.rules) are kept in sync by
// `tests/products.test.js`, which compares both JavaScript implementations.
//
//   users/{uid}/channels/{cid}/products/{pid}
//   { url, productId, name, price, image, savedAt, savedBy,
//     top: false, topOrder: 0, ideas: [ { text, at } ] }

export const productFields = [
  'url',
  'productId',
  'name',
  'price',
  'image',
  'savedAt',
  'savedBy',
  'top',
  'topOrder',
  'ideas',
]

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

// Numeric product id, stable regardless of the link format: it appears in the
// canonical URL (.../pdp/{id}), in the rendered URL (.../product/{id}) and in
// the product_id query parameter of shared links.
export function parseProductId(value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw) return ''
  if (/^\d{3,}$/.test(raw)) return raw
  const path = raw.match(/\/(?:pdp|product)\/(\d{3,})/)
  if (path) return path[1]
  const query = raw.match(/[?&](?:product_id|productId)=(\d{3,})/)
  return query ? query[1] : ''
}

// The complete document. `top`, `topOrder` and `ideas` always start empty: the
// extension imports a product, it never touches the user's focus list or notes.
export function productDocument(scraped = {}, { savedBy, now = new Date().toISOString() } = {}) {
  const name = text(scraped.name, 300)
  if (!name) throw new Error('Product name is required')
  const url = text(scraped.url, 1000)
  if (!/^https?:\/\//.test(url)) throw new Error('Product URL must be http(s)')
  const savedByValue = text(savedBy, 300)
  if (!savedByValue) throw new Error('Missing signed-in user')
  return {
    url,
    productId: text(scraped.productId, 200) || parseProductId(url),
    name,
    price: text(scraped.price, 100),
    image: text(scraped.image, 2000),
    savedAt: now,
    savedBy: savedByValue,
    top: false,
    topOrder: 0,
    ideas: [],
  }
}

// Re-importing a product that already lives in the channel refreshes what the
// page says and never drops the user's focus mark, order or notes.
export function productImportPatch(scraped = {}, { savedBy, now = new Date().toISOString() } = {}) {
  const document = productDocument(scraped, { savedBy, now })
  return {
    url: document.url,
    productId: document.productId,
    name: document.name,
    price: document.price,
    image: document.image,
    savedAt: document.savedAt,
    savedBy: document.savedBy,
  }
}

export const productPatchFields = [
  'url',
  'productId',
  'name',
  'price',
  'image',
  'savedAt',
  'savedBy',
]

// A deterministic document id keeps a product's id stable across imports; a
// product without a readable numeric id falls back to a random one.
export function productDocId(document, random = Math.random) {
  const id = document?.productId
  if (id) return `p_${id}`
  return `p_${random().toString(36).slice(2, 11)}`
}

// Firestore REST payload: every value is explicitly typed.
export function toFirestoreFields(document) {
  return {
    url: { stringValue: String(document.url || '') },
    productId: { stringValue: String(document.productId || '') },
    name: { stringValue: String(document.name || '') },
    price: { stringValue: String(document.price || '') },
    image: { stringValue: String(document.image || '') },
    savedAt: { stringValue: String(document.savedAt || '') },
    savedBy: { stringValue: String(document.savedBy || '') },
    top: { booleanValue: document.top === true },
    topOrder: { integerValue: String(Number.isInteger(document.topOrder) ? document.topOrder : 0) },
    ideas: {
      arrayValue: {
        values: (Array.isArray(document.ideas) ? document.ideas : []).map((idea) => ({
          mapValue: {
            fields: {
              text: { stringValue: String(idea?.text || '') },
              at: { stringValue: String(idea?.at || '') },
            },
          },
        })),
      },
    },
  }
}

// Firestore REST responses come back typed; the extension only needs the id and
// the name to offer the channel list.
export function channelFromDocument(document) {
  const id = String(document?.name || '')
    .split('/')
    .pop()
  const fields = document?.fields || {}
  return {
    id,
    name: fields.name?.stringValue || id,
    platform: fields.platform?.stringValue || '',
  }
}
