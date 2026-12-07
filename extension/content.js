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
  const path = raw.match(/\/(?:pdp|product)\/(\d{3,})/)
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

function scrapeProduct() {
  const name = document.querySelector('h1')?.textContent.trim() || ''
  if (!name) return null
  const url = productUrl()
  if (!/^https?:\/\//.test(url)) return null
  return { name, url, productId: productId(), price: findPrice(), image: findImage(name) }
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
