// A product lives INSIDE a channel document, never in a global collection:
//
//   users/{uid}/channels/{cid}/products/{pid}
//   { url, productId, name, price, image,
//     description, images: [], sold, rating, reviews, seller, scrapedAt,
//     savedAt, savedBy, top: false, topOrder: 0, ideas: [ { text, at } ] }
//
// `description`, `images`, `sold`, `rating`, `reviews`, `seller` y `scrapedAt` son el
// scrape completo de la ficha (lo que ya hacía ttchop2 con el HTML del PDP), en TEXTO
// tal como lo muestra la página.
//
// The shape is a contract shared by three places; keep them in sync:
//   - this file (the app, which also owns the UI)
//   - extension/product-doc.js (the Chrome extension, which writes over REST)
//   - firestore.rules (which validates every write)
// `tests/products.test.js` compares the two JavaScript copies field by field.

export const productFields = [
  'url',
  'productId',
  'name',
  'price',
  'image',
  'description',
  'images',
  'sold',
  'rating',
  'reviews',
  'seller',
  'scrapedAt',
  'savedAt',
  'savedBy',
  'top',
  'topOrder',
  'ideas',
]

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

// Lo que la extensión alcanza a leer de la ficha (Arturo, 2026-12-09: «tiene que sacar
// toda la información, como tt2»). Todo es TEXTO TAL COMO LO MUESTRA LA PÁGINA —«4,500
// sold», «4.4», «820»— porque el número viene formateado por TikTok y cada consumidor lo
// interpreta; nadie inventa cifras aquí. Si un dato no está en la página queda vacío.
export const scrapedLimits = {
  description: 20000,
  images: 20,
  sold: 60,
  rating: 20,
  reviews: 60,
  seller: 200,
}

export function normalizeImages(list) {
  if (!Array.isArray(list)) return []
  const vistas = new Set()
  const salida = []
  for (const cruda of list) {
    const url = text(cruda, 2000)
    if (!url || !/^https?:\/\//.test(url) || vistas.has(url)) continue
    vistas.add(url)
    salida.push(url)
    if (salida.length >= scrapedLimits.images) break
  }
  return salida
}

// TikTok Shop writes a product name for its search index, not for a 375px card:
// the real ones run past 150 characters. Every headline in the section (the top
// focus list and the product cards) shows this shortened form and CSS clamps it
// to two lines on top of it, so a long name can never push the buttons off the
// screen. The full name is never lost: it stays in the element's `title` and one
// tap on the shortened headline reveals it.
export const titleLimit = 60

// A separator means "here a Japanese/English label ends". When one appears close
// enough to the character budget the title is cut there instead of mid-token, so
// the ellipsis never lands in the middle of a word ("…ARグラス、" reads broken).
const titleBreaks = new Set([
  ' ',
  '\n',
  '\t',
  '、',
  '。',
  '，',
  ',',
  '・',
  '／',
  '/',
  '｜',
  '|',
  '（',
  '(',
  '）',
  ')',
  '【',
  '】',
  '「',
  '」',
  '『',
  '』',
  '：',
  ':',
  ';',
  '；',
  '！',
  '!',
  '？',
  '?',
  '〜',
  '～',
  '~',
  '-',
])

// What the products screen copies when a product name is tapped (Arturo,
// 2026-12-16): the numeric product id, the one that goes in the canonical URL,
// because that is what identifies the product here and in any chat where it gets
// pasted. A product saved without a parsable id falls back to its own document id,
// so the tap never copies nothing.
export function clipboardText(product = {}) {
  const id = typeof product?.productId === 'string' ? product.productId.trim() : ''
  return id || String(product?.id || '')
}

export function shortTitle(name, max = titleLimit) {
  const value = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : ''
  if (value.length <= max) return value
  const head = value.slice(0, max)
  let cut = -1
  for (let index = head.length - 1; index >= 0; index -= 1) {
    if (titleBreaks.has(head[index])) {
      cut = index
      break
    }
  }
  // The separator only wins when it still leaves a usable headline; a title made
  // of one endless token falls back to the hard limit.
  const end = cut >= Math.floor(max / 2) ? cut : max
  return `${head.slice(0, end).trimEnd()}…`
}

// Numeric product id, stable regardless of the link format: it appears in the
// canonical URL (.../pdp/{id}), in the rendered URL (.../product/{id}) and in
// the product_id query parameter of shared links.
export function parseProductId(value) {
  if (typeof value !== 'string') return ''
  const raw = value.trim()
  if (!raw) return ''
  if (/^\d{3,}$/.test(raw)) return raw
  // Dos formas de enlace conviven: .../pdp/<id> y .../pdp/<slug>/<id> (las fichas
  // japonesas traen la babosa del título). Sin esto, un producto con enlace con babosa
  // quedaba SIN id: la reimportación no lo reconocía y creaba un duplicado (2026-12-09).
  const path = raw.match(/\/(?:pdp|product)\/(?:[^/?#]+\/)?(\d{3,})/)
  if (path) return path[1]
  const query = raw.match(/[?&](?:product_id|productId)=(\d{3,})/)
  return query ? query[1] : ''
}

// An idea is a plain note plus the date it was written. `at` is an ISO string;
// nothing is invented when it is missing.
export function normalizeIdea(idea) {
  if (!idea || typeof idea !== 'object') return null
  const body = text(idea.text, 2000)
  if (!body) return null
  const at = text(idea.at, 40)
  return { text: body, at: at || null }
}

export function normalizeIdeas(list) {
  if (!Array.isArray(list)) return []
  return list.map(normalizeIdea).filter(Boolean)
}

// Ideas are addressed by their position in the list: the stored document only
// carries `text` and `at`, so there is no other stable key to point at.
export function addIdea(ideas, body, now = new Date().toISOString()) {
  const idea = normalizeIdea({ text: body, at: now })
  if (!idea) throw new Error('Empty idea')
  return [...normalizeIdeas(ideas), idea]
}

// Editing keeps the original date: the note still belongs to the day it was
// written, and the document shape stays exactly { text, at }.
export function updateIdea(ideas, index, body) {
  const list = normalizeIdeas(ideas)
  if (!Number.isInteger(index) || index < 0 || index >= list.length) throw new Error('Unknown idea')
  const edited = normalizeIdea({ text: body, at: list[index].at })
  if (!edited) throw new Error('Empty idea')
  return list.map((idea, i) => (i === index ? edited : idea))
}

export function removeIdea(ideas, index) {
  const list = normalizeIdeas(ideas)
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return list
  return list.filter((_, i) => i !== index)
}

// The complete document. Everything the extension scrapes and everything the
// user edits passes through here, so both writers produce the same fields.
export function productRecord(input = {}, { savedBy = '', now = new Date().toISOString() } = {}) {
  const name = text(input.name, 300)
  if (!name) throw new Error('Product name is required')
  const url = text(input.url, 1000)
  if (!/^https?:\/\//.test(url)) throw new Error('Product URL must be http(s)')
  return {
    url,
    productId: text(input.productId, 200) || parseProductId(url),
    name,
    price: text(input.price, 100),
    image: text(input.image, 2000),
    description: text(input.description, scrapedLimits.description),
    images: normalizeImages(input.images),
    sold: text(input.sold, scrapedLimits.sold),
    rating: text(input.rating, scrapedLimits.rating),
    reviews: text(input.reviews, scrapedLimits.reviews),
    seller: text(input.seller, scrapedLimits.seller),
    scrapedAt: text(input.scrapedAt, 40) || now,
    savedAt: text(input.savedAt, 40) || now,
    savedBy: text(input.savedBy, 300) || text(savedBy, 300),
    top: input.top === true,
    topOrder: Number.isInteger(input.topOrder) && input.topOrder > 0 ? input.topOrder : 0,
    ideas: normalizeIdeas(input.ideas),
  }
}

// Re-importing a product updates what the page says and NEVER drops what the
// user owns: `top`, `topOrder` and `ideas` survive a fresh scrape.
export function mergeProduct(product, patch) {
  return productRecord({ ...product, ...patch }, { savedBy: patch?.savedBy })
}

// The focus list: top products in their saved order. `savedAt` breaks ties so a
// product marked top without an explicit order still has a stable place.
export function topProducts(products = []) {
  return products
    .filter((product) => product?.top === true)
    .slice()
    .sort(
      (a, b) =>
        (a.topOrder || 0) - (b.topOrder || 0) ||
        String(a.savedAt || '').localeCompare(String(b.savedAt || '')),
    )
}

// A Fisher-Yates shuffle over a copy: the caller owns nothing here and the
// input list is never touched.
export function shuffled(items = [], random = Math.random) {
  const list = items.slice()
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

// The channel page's top strip shows a fresh random order on every visit so
// every focused product gets seen; the editable order stays in `topProducts`.
export function randomTopProducts(products = [], random = Math.random) {
  return shuffled(topProducts(products), random)
}

// Rewrite the whole top list at once: `ordered` is the new order of top ids.
// Everything outside it is unmarked; the order is renumbered 0..n-1.
function withTopOrder(products, ordered) {
  return products.map((product) => {
    const index = ordered.indexOf(product.id)
    return { ...product, top: index >= 0, topOrder: index > 0 ? index : 0 }
  })
}

export function setTop(products, id, on) {
  const ordered = topProducts(products)
    .map((product) => product.id)
    .filter((value) => value !== id)
  if (on) ordered.push(id)
  return withTopOrder(products, ordered)
}

export function moveTop(products, id, delta) {
  const ordered = topProducts(products).map((product) => product.id)
  const from = ordered.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= ordered.length) return products
  ordered.splice(to, 0, ordered.splice(from, 1)[0])
  return withTopOrder(products, ordered)
}

// Rotate the focus: the first top product goes to the end and the next one
// takes its place. Nothing is deleted, so the rotation never loses a product.
export function rotateTop(products) {
  const ordered = topProducts(products).map((product) => product.id)
  if (ordered.length < 2) return products
  ordered.push(ordered.shift())
  return withTopOrder(products, ordered)
}

export const productMessages = {
  en: {
    title: 'Products',
    help: 'Products saved from the TikTok Shop extension, or added here by pasting the product link. Nothing is generated or published. Tap a product name to copy its ID; the arrow unfolds the long ones.',
    newProduct: 'Add product',
    productUrl: 'Product URL',
    productName: 'Product name',
    productPrice: 'Price',
    productSold: 'Sold',
    productRating: 'Rating',
    productReviews: 'Reviews',
    productSeller: 'Shop',
    productImage: 'Image URL',
    addProduct: 'Save product',
    cancel: 'Cancel',
    empty: 'No products yet. Save one from the extension or add it here.',
    topTitle: 'Top products',
    topHelp:
      'The products you are focusing on right now. Mark, reorder or rotate them without deleting anything.',
    noTop: 'No product is marked as top yet.',
    allTitle: 'All products',
    markTop: 'Mark as top',
    unmarkTop: 'Remove from top',
    moveUp: 'Move up',
    moveDown: 'Move down',
    rotate: 'Rotate focus',
    open: 'Browser',
    delete: 'Delete',
    ideas: 'Idea',
    ideasHelp: 'Notes for this product. They stay with the product in this channel.',
    ideaText: 'New idea',
    ideaPlaceholder: 'What video would you make with this product?',
    addIdea: 'Save idea',
    noIdeas: 'No ideas yet.',
    editIdea: 'Edit',
    saveIdea: 'Save change',
    cancelIdea: 'Cancel',
    removeIdea: 'Delete',
    savedAt: 'Saved',
    savedBy: 'Saved by',
    id: 'Product ID',
    copyId: 'Copy product ID',
    copied: 'Copied',
    nameRequired: 'Write a product name and an http(s) link.',
  },
  es: {
    title: 'Productos',
    help: 'Productos guardados desde la extensión de TikTok Shop, o agregados aquí pegando el enlace del producto. No se genera ni se publica nada. Toca el nombre de un producto para copiar su ID; la flecha despliega los nombres largos.',
    newProduct: 'Agregar producto',
    productUrl: 'URL del producto',
    productName: 'Nombre del producto',
    productPrice: 'Precio',
    productSold: 'Vendidos',
    productRating: 'Calificación',
    productReviews: 'Reseñas',
    productSeller: 'Tienda',
    productImage: 'URL de imagen',
    addProduct: 'Guardar producto',
    cancel: 'Cancelar',
    empty: 'Todavía no hay productos. Guarda uno desde la extensión o agrégalo aquí.',
    topTitle: 'Productos top',
    topHelp:
      'Los productos en los que te estás enfocando ahora. Márcalos, reordénalos o rótalos sin borrar nada.',
    noTop: 'Todavía no marcaste ningún producto como top.',
    allTitle: 'Todos los productos',
    markTop: 'Marcar como top',
    unmarkTop: 'Quitar de top',
    moveUp: 'Subir',
    moveDown: 'Bajar',
    rotate: 'Rotar el foco',
    open: 'Navegador',
    delete: 'Eliminar',
    ideas: 'Idea',
    ideasHelp: 'Notas de este producto. Se quedan con el producto en este canal.',
    ideaText: 'Nueva idea',
    ideaPlaceholder: '¿Qué video harías con este producto?',
    addIdea: 'Guardar idea',
    noIdeas: 'Todavía no hay ideas.',
    editIdea: 'Editar',
    saveIdea: 'Guardar cambio',
    cancelIdea: 'Cancelar',
    removeIdea: 'Eliminar',
    savedAt: 'Guardado',
    savedBy: 'Guardado por',
    id: 'ID del producto',
    copyId: 'Copiar ID del producto',
    copied: 'Copiado',
    nameRequired: 'Escribe un nombre de producto y un enlace http(s).',
  },
  ja: {
    title: '商品',
    help: 'TikTok Shopの拡張機能で保存した商品、または商品リンクを貼ってここで追加した商品です。生成や投稿は行いません。商品名をタップするとIDをコピーします。矢印で長い名前を展開できます。',
    newProduct: '商品を追加',
    productUrl: '商品URL',
    productName: '商品名',
    productPrice: '価格',
    productSold: '販売数',
    productRating: '評価',
    productReviews: 'レビュー',
    productSeller: 'ショップ',
    productImage: '画像URL',
    addProduct: '商品を保存',
    cancel: 'キャンセル',
    empty: '商品はまだありません。拡張機能で保存するか、ここで追加してください。',
    topTitle: 'トップ商品',
    topHelp: 'いま注力している商品です。削除せずにマーク・並べ替え・ローテーションできます。',
    noTop: 'トップ商品はまだありません。',
    allTitle: 'すべての商品',
    markTop: 'トップにする',
    unmarkTop: 'トップから外す',
    moveUp: '上へ',
    moveDown: '下へ',
    rotate: 'フォーカスを回す',
    open: 'ブラウザ',
    delete: '削除',
    ideas: 'アイデア',
    ideasHelp: 'この商品のメモです。このチャンネルの商品と一緒に保存されます。',
    ideaText: '新しいアイデア',
    ideaPlaceholder: 'この商品でどんな動画を作りますか？',
    addIdea: 'アイデアを保存',
    noIdeas: 'アイデアはまだありません。',
    editIdea: '編集',
    saveIdea: '変更を保存',
    cancelIdea: 'キャンセル',
    removeIdea: '削除',
    savedAt: '保存日',
    savedBy: '保存者',
    id: '商品ID',
    copyId: '商品IDをコピー',
    copied: 'コピーしました',
    nameRequired: '商品名とhttp(s)のリンクを入力してください。',
  },
}
