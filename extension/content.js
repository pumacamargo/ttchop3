// Content script for TikTok Shop product pages.
//
// It reads the product from the page the user is already looking at, asks the
// service worker for the signed-in user's channels, and lets the user pick the
// channel the product is saved into. It never writes to Firestore itself: it
// sends the scraped data to the service worker, which holds the session.
//
// Every UI element it draws uses `all: initial` plus explicit styles, so the
// aggressive TikTok CSS cannot leak into the panel and vice versa. Every visible
// string comes from `_locales/<lang>/messages.json` through `chrome.i18n`.
const PICKER_ID = 'ttchop3-picker'
const BUTTON_ID = 'ttchop3-import-btn'
const TOAST_ID = 'ttchop3-toast'

const t = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key

const PRICE_PATTERN = /(?:[¥$€£₩]|JPY|USD|MXN|CNY|円)\s?\d[\d.,]*/

function productIdFrom(value) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return ''
  // Dos formas de enlace conviven: .../pdp/<id> y .../pdp/<slug>/<id> (las fichas japonesas
  // traen la babosa del titulo). Sin contemplar la babosa el producto quedaba SIN id: se guardaba
  // con id de documento aleatorio y al reimportarlo se creaba un duplicado. Mismo criterio que
  // `parseProductId` de `product-doc.js`.
  const path = raw.match(/\/(?:pdp|product)\/(?:[^/?#]+\/)?(\d{3,})/)
  if (path) return path[1]
  const query = raw.match(/[?&](?:product_id|productId)=(\d{3,})/)
  return query ? query[1] : ''
}

function canonicalUrl() {
  return document.querySelector('link[rel="canonical"]')?.href || ''
}

function productUrl() {
  const raw = canonicalUrl() || location.href
  return raw.split('?')[0].split('#')[0]
}

function productId() {
  return productIdFrom(canonicalUrl()) || productIdFrom(location.href)
}

function findImage(name) {
  if (name) {
    const match = [...document.querySelectorAll('img')].find((img) => img.alt === name && img.src)
    if (match) return match.src
  }
  const meta = document.querySelector('meta[property="og:image"]')?.content
  return meta ? meta.trim() : ''
}

// Best effort: the price sits next to the product title, and TikTok changes its
// markup often. A missing price only leaves the field empty; the product is
// still saved.
function findPrice() {
  const meta = document.querySelector(
    'meta[property="product:price:amount"], meta[property="og:price:amount"]',
  )?.content
  if (meta) return meta.trim()
  const title = document.querySelector('h1')
  if (!title) return ''
  const container = title.closest('div')?.parentElement || document.body
  const match = (container.innerText || '').slice(0, 2000).match(PRICE_PATTERN)
  return match ? match[0].trim() : ''
}

// --- El scrape completo de la ficha (2026-12-09) -----------------------------
// Arturo: la extensión «tiene que sacar toda la información, como tt2». Además del
// nombre, el precio y la imagen, se leen el vendedor, los vendidos, la calificación, el
// número de reseñas, la descripción del listado y sus imágenes.
//
// Todo se guarda como TEXTO TAL CUAL LO MUESTRA LA PÁGINA («4.5K sold», «4.4», «820»):
// TikTok da el número ya formateado y quien lo use decide cómo leerlo. Aquí no se
// calcula ni se completa nada.
//
// TikTok Shop cambia su marcado seguido, así que cada dato intenta varias vías y NINGUNA
// puede tumbar la importación: lo que no se encuentre queda vacío y el producto se guarda
// igual (misma regla que el precio desde el principio).
const MAX_DESCRIPTION = 20000
const MAX_IMAGES = 20
const flat = (value) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
const byHint = (hint) => [...document.querySelectorAll(`[class*="${hint}" i], [id*="${hint}" i]`)]
const numberIn = (value) => (flat(value).match(/\d[\d.,]*\s*[KkMm万千]?\+?/) || [''])[0].trim()
const bestHintText = (hints, max) => {
  let best = ''
  for (const hint of hints) {
    for (const element of byHint(hint)) {
      const value = flat(element.innerText || element.textContent)
      if (value && value.length <= max && value.length > best.length) best = value
    }
  }
  return best
}
const topText = () => flat(document.body.innerText).slice(0, 20000)

function findSold() {
  const direct = bestHintText(['soldCount', 'salesCount', 'sold', 'sales'], 60)
  const number = numberIn(direct)
  if (number) return number
  const match = topText().match(
    /(\d[\d.,]*\s*[KkMm万千]?\+?)\s*(?:sold|vendidos|個販売|件販売|販売|売れ)/i,
  )
  return match ? flat(match[1]) : ''
}

function findRating() {
  const meta = document.querySelector('[itemprop="ratingValue"]')?.content
  if (meta && /\d/.test(meta)) return flat(meta)
  for (const hint of ['ratingValue', 'productRating', 'rating', 'star']) {
    for (const element of byHint(hint)) {
      const value = flat(element.innerText || element.textContent)
      if (/^\d(?:[.,]\d)?$/.test(value)) return value
    }
  }
  // La primera prueba real (2026-12-09) dejó la calificación VACÍA en las cinco fichas,
  // incluidas las de 1,417 y 310 reseñas: no siempre vive en un elemento con «rating» o
  // «star» en la clase. Se busca el decimal de 1 a 5 pegado al número de reseñas —TikTok lo
  // pinta como «4.4 (1417)» o «★4.4 · 1417件のレビュー»— y, si no, justo antes del paréntesis.
  const texto = topText()
  const reviews = findReviews()
  if (reviews) {
    const at = texto.indexOf(reviews)
    if (at >= 0) {
      const ventana = texto.slice(Math.max(0, at - 90), at + reviews.length + 90)
      const cerca = ventana.match(/(?:^|[^\d.,])([1-5][.,]\d)(?!\d)/)
      if (cerca) return cerca[1]
    }
  }
  const match = texto.match(/([1-5][.,]\d)\s*(?:\(|（|★|点)/)
  return match ? flat(match[1]) : ''
}

function findReviews() {
  const match = topText().match(
    /(\d[\d.,]*\s*[KkMm]?\+?)\s*(?:件のレビュー|件レビュー|レビュー|reviews?|reseñas?|reseña|valoraciones?)/i,
  )
  if (match) return flat(match[1])
  // La cifra entre paréntesis que acompaña a las estrellas: «4.4 (820)».
  const junto = topText().match(/\d(?:[.,]\d)?\s*[(（]\s*(\d[\d.,]*\s*[KkMm]?)\s*[)）]/)
  return junto ? flat(junto[1]) : ''
}

// «TikTok Shop» es la plataforma, no la tienda; los botones y encabezados tampoco son el
// nombre. La primera prueba real (2026-12-09) devolvió «TikTok Shop» en las cinco fichas.
const NO_ES_TIENDA =
  /^(tiktok\s*shop|tiktok|フォロー|フォロー中|フォローする|ショップを見る|ショップへ|ショップ|公式|見る|もっと見る|すべて見る|view shop|visit|ver|see|shop|store)$/i

function findSeller() {
  const titulo = flat(document.querySelector('h1')?.textContent || '')
  // El TÍTULO no es la tienda. En las tres fichas probadas (2026-12-13) los hints devolvían el título;
  // y el título puede incluso ACABAR en el nombre de la tienda, así que solo se descarta el candidato
  // que ES el título o lo CONTIENE — nunca al revés.
  const esTitulo = (value) => Boolean(titulo) && (value === titulo || value.includes(titulo))
  const limpia = (value) =>
    flat(value)
      .replace(/\s*(フォロー中|フォローする|フォロー|Follow)\s*$/i, '')
      .trim()

  // 1) Lo más fiable: la etiqueta del propio listado («Sold by …» / «販売元»). Se busca sobre el
  //    innerText CRUDO, porque `flat` se come los saltos de línea y el nombre de la tienda vive en su
  //    propia línea (después viene el título).
  const etiqueta = (document.body.innerText || '').match(
    /(?:Sold by|販売元|ショップ名)\s*[:：]?\s*([^\n]{1,80})/i,
  )
  if (etiqueta) {
    const value = limpia(etiqueta[1])
    if (value && value.length <= 200 && !esTitulo(value) && !NO_ES_TIENDA.test(value)) return value
  }

  // 2) Elementos cuyo nombre en el marcado apunta a la tienda; 3) enlaces de tienda (descartando los
  //    de categoría y migas —la segunda prueba real, 2026-12-09, devolvió «Phones & Electronics»—).
  const candidatos = []
  for (const hint of ['shopName', 'sellerName', 'shop-name', 'storeName', 'shopInfo', 'seller']) {
    for (const element of byHint(hint)) {
      const value = limpia(element.innerText || element.textContent)
      if (value && value.length <= 200) candidatos.push(value)
    }
  }
  const NO_ES_TIENDA_URL =
    /\/c\/|\/category|\/categories|\/search|\/results|breadcrumb|\/collection/i
  for (const selector of [
    'a[href*="/shop/"]',
    'a[href*="/store/"]',
    'a[href*="shop.tiktok.com"]',
    'a[href*="/view/shop"]',
  ]) {
    for (const link of document.querySelectorAll(selector)) {
      if (NO_ES_TIENDA_URL.test(link.getAttribute('href') || '')) continue
      const value = limpia(link.innerText || link.textContent)
      if (value && value.length <= 200) candidatos.push(value)
    }
  }
  return (
    candidatos.find(
      (value) =>
        value && !esTitulo(value) && !NO_ES_TIENDA.test(value) && !/tiktok\s*shop/i.test(value),
    ) || ''
  )
}
function findDescription() {
  let best = ''
  for (const hint of ['productDescription', 'description', 'detail-desc', 'desc']) {
    for (const element of byHint(hint)) {
      const value = flat(element.innerText || element.textContent)
      if (value.length > best.length && value.length <= MAX_DESCRIPTION) best = value
    }
  }
  if (best.length >= 40) return best
  // Respaldo: el bloque que sigue al encabezado de la descripción.
  const titulo = topText().match(
    /(?:商品説明|商品詳細|商品の説明|説明|About this item|Description|Product description)([\s\S]{40,8000})/i,
  )
  return titulo ? flat(titulo[1]).slice(0, MAX_DESCRIPTION) : best
}

function findImages() {
  const vistas = new Set()
  const salida = []
  for (const img of document.querySelectorAll('img[src]')) {
    const src = img.src
    if (!/^https?:/.test(src)) continue
    if (!/ibyteimg|oec|tiktokcdn|tiktok/i.test(src)) continue
    if (/avatar|icon|logo|badge|flag/i.test(src)) continue
    // Avatares de la tienda o de quien reseña: no son fotos del listado. En el primer
    // intento real (2026-12-09) se colaron dos («/avt-0068/…» y «cropcenter:100:100»).
    if (/\/avt-|common-sign|cropcenter:100:100|\/avatar/i.test(src)) continue
    if (vistas.has(src)) continue
    vistas.add(src)
    salida.push(src)
    if (salida.length >= MAX_IMAGES) break
  }
  return salida
}

function scrapeProduct() {
  const name = document.querySelector('h1')?.textContent.trim() || ''
  if (!name) return null
  const url = productUrl()
  if (!/^https?:\/\//.test(url)) return null
  return {
    name,
    url,
    productId: productId(),
    price: findPrice(),
    image: findImage(name),
    description: findDescription(),
    images: findImages(),
    sold: findSold(),
    rating: findRating(),
    reviews: findReviews(),
    seller: findSeller(),
    scrapedAt: new Date().toISOString(),
  }
}

// The service worker answers with a code when the session is gone; show the same
// copy the rest of the UI uses instead of the raw code.
const describeError = (code) => (code === 'NOT_LOGGED_IN' ? t('errorNotSignedIn') : code)

function showToast(message, kind) {
  let toast = document.getElementById(TOAST_ID)
  if (!toast) {
    toast = document.createElement('div')
    toast.id = TOAST_ID
    document.body.appendChild(toast)
  }
  toast.textContent = message
  toast.className = kind || ''
  clearTimeout(showToast.timer)
  showToast.timer = setTimeout(() => toast.remove(), 6000)
}

// Resolves with the chosen channel, or rejects when the user cancels.
function pickChannel(channels) {
  return new Promise((resolve, reject) => {
    document.getElementById(PICKER_ID)?.remove()
    const root = document.createElement('div')
    root.id = PICKER_ID
    const title = document.createElement('div')
    title.className = 'ttchop3-picker-title'
    title.textContent = t('pickerTitle')
    const list = document.createElement('div')
    list.className = 'ttchop3-picker-list'
    const radios = []
    channels.forEach((channel) => {
      const row = document.createElement('label')
      row.className = 'ttchop3-picker-row'
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'ttchop3-channel'
      radio.value = channel.id
      radios.push(radio)
      const span = document.createElement('span')
      span.textContent = channel.name
      row.appendChild(radio)
      row.appendChild(span)
      list.appendChild(row)
    })
    const actions = document.createElement('div')
    actions.className = 'ttchop3-picker-actions'
    const cancel = document.createElement('button')
    cancel.type = 'button'
    cancel.className = 'ttchop3-cancel'
    cancel.textContent = t('cancelButton')
    const ok = document.createElement('button')
    ok.type = 'button'
    ok.className = 'ttchop3-ok'
    ok.textContent = t('saveButton')
    // No channel is preselected and the last one is never remembered: the confirm
    // button stays disabled until the user picks a channel explicitly.
    ok.disabled = true
    const syncOk = () => {
      ok.disabled = !radios.some((radio) => radio.checked)
    }
    list.addEventListener('change', syncOk)
    actions.appendChild(cancel)
    actions.appendChild(ok)
    root.appendChild(title)
    root.appendChild(list)
    root.appendChild(actions)
    document.body.appendChild(root)

    const cleanup = () => {
      document.removeEventListener('click', onDocumentClick, true)
      root.remove()
    }
    function onDocumentClick(event) {
      if (!root.contains(event.target)) {
        cleanup()
        reject(new Error('cancelled'))
      }
    }
    setTimeout(() => document.addEventListener('click', onDocumentClick, true), 0)
    cancel.addEventListener('click', () => {
      cleanup()
      reject(new Error('cancelled'))
    })
    ok.addEventListener('click', () => {
      const chosen = radios.find((radio) => radio.checked)
      if (!chosen) return
      cleanup()
      resolve(channels.find((channel) => channel.id === chosen.value))
    })
  })
}

async function importProduct(button) {
  const scraped = scrapeProduct()
  if (!scraped) {
    showToast(t('errorScrape'), 'error')
    return
  }
  button.disabled = true
  const label = button.textContent
  button.textContent = t('statusReadingChannels')
  try {
    const session = await chrome.runtime.sendMessage({ type: 'GET_SESSION' })
    if (!session?.ok || !session.email) {
      showToast(t('errorNotSignedIn'), 'error')
      return
    }
    const response = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS' })
    if (!response?.ok) {
      showToast(describeError(response?.error) || t('errorReadChannels'), 'error')
      return
    }
    const channels = response.channels || []
    if (!channels.length) {
      showToast(t('errorNoChannels'), 'error')
      return
    }
    button.textContent = label
    let channel
    try {
      channel = await pickChannel(channels)
    } catch {
      return // the user cancelled the picker: nothing is saved
    }
    button.disabled = true
    button.textContent = t('statusSaving')
    const saved = await chrome.runtime.sendMessage({
      type: 'SAVE_PRODUCT',
      channelId: channel.id,
      scraped,
    })
    if (saved?.ok) {
      const product = scraped.name.slice(0, 40)
      showToast(
        saved.replaced
          ? t('toastUpdated', [product, channel.name])
          : t('toastSaved', [product, channel.name]),
        'success',
      )
    } else {
      showToast(saved?.error || t('errorSaveProduct'), 'error')
    }
  } catch (error) {
    showToast(t('errorExtensionUpdated'), 'error')
  } finally {
    button.disabled = false
    button.textContent = label
  }
}

function injectButton() {
  if (document.getElementById(BUTTON_ID)) return
  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.type = 'button'
  button.textContent = t('importButton')
  button.addEventListener('click', () => importProduct(button))
  document.body.appendChild(button)
}

function tryInject() {
  if (scrapeProduct()) injectButton()
}

tryInject()
const observer = new MutationObserver(() => tryInject())
observer.observe(document.body, { childList: true, subtree: true })
setInterval(tryInject, 2000)
