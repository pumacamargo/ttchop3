// Popup: sign in / sign out and a read-only view of the user's channels, so the
// channel the product will be saved into is never a surprise.
//
// Plus (FASE 1 de estadísticas de TikTok Studio): muestra cuántas capturas crudas hay
// guardadas en chrome.storage.local (`studioSamples`), permite descargarlas como JSON y
// vaciarlas. Esto NO toca Firestore ni el login: solo lee/escribe storage local.
//
// Every visible string is read from `_locales/<lang>/messages.json` through
// `chrome.i18n`, which picks the language from the browser: there is no selector
// of its own and no loose string in this file.
const t = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key

const loginView = document.getElementById('loginView')
const loggedInView = document.getElementById('loggedInView')
const sessionEmail = document.getElementById('sessionEmail')
const channelList = document.getElementById('channelList')
const statusEl = document.getElementById('status')
const loginBtn = document.getElementById('loginBtn')
const logoutBtn = document.getElementById('logoutBtn')
const refreshBtn = document.getElementById('refreshBtn')
const samplesLine = document.getElementById('samplesLine')
const downloadSamplesBtn = document.getElementById('downloadSamplesBtn')
const clearSamplesBtn = document.getElementById('clearSamplesBtn')

// The service worker answers with a code when the session is gone; show the same
// copy the rest of the UI uses instead of the raw code.
const describeError = (code) => (code === 'NOT_LOGGED_IN' ? t('errorNotSignedIn') : code)

// Fill every `data-i18n` node and mirror the browser language onto <html lang>.
function localize() {
  document.documentElement.lang = chrome.i18n.getUILanguage()
  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n)
  }
}

function setStatus(message, ok = false) {
  statusEl.textContent = message || ''
  statusEl.className = ok ? 'ok' : ''
}

function showLoggedIn(email) {
  loginView.style.display = 'none'
  loggedInView.style.display = 'block'
  sessionEmail.textContent = email
}

function showLoggedOut() {
  loginView.style.display = 'block'
  loggedInView.style.display = 'none'
  channelList.innerHTML = ''
}

async function loadChannels() {
  channelList.innerHTML = ''
  setStatus(t('statusReadingChannels'))
  const response = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS' })
  if (!response?.ok) {
    setStatus(describeError(response?.error) || t('errorReadChannels'))
    return
  }
  const channels = response.channels || []
  if (!channels.length) {
    setStatus(t('statusNoChannels'))
    return
  }
  setStatus('')
  for (const channel of channels) {
    const item = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = channel.name
    const meta = document.createElement('small')
    meta.textContent = `${channel.platform || '—'} · ${channel.id}`
    item.appendChild(name)
    item.appendChild(meta)
    channelList.appendChild(item)
  }
}

async function refreshView() {
  const response = await chrome.runtime.sendMessage({ type: 'GET_SESSION' })
  if (response?.ok && response.email) {
    showLoggedIn(response.email)
    await loadChannels()
  } else {
    showLoggedOut()
    setStatus('')
  }
}

loginBtn.addEventListener('click', async () => {
  const email = document.getElementById('email').value.trim()
  const password = document.getElementById('password').value
  if (!email || !password) {
    setStatus(t('errorCredentialsRequired'))
    return
  }
  loginBtn.disabled = true
  setStatus(t('statusSigningIn'))
  const response = await chrome.runtime.sendMessage({ type: 'LOGIN', email, password })
  loginBtn.disabled = false
  document.getElementById('password').value = ''
  if (response?.ok) {
    showLoggedIn(response.email)
    await loadChannels()
  } else {
    setStatus(response?.error || t('errorSignIn'))
  }
})

logoutBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'LOGOUT' })
  showLoggedOut()
  setStatus(t('statusSignedOut'), true)
})

refreshBtn.addEventListener('click', loadChannels)

// --- Capturas crudas de TikTok Studio (solo chrome.storage.local) -------------------------

const STUDIO_SAMPLES_KEY = 'studioSamples'

async function readSamples() {
  const data = await chrome.storage.local.get(STUDIO_SAMPLES_KEY)
  const samples = data[STUDIO_SAMPLES_KEY]
  return Array.isArray(samples) ? samples : []
}

async function updateSamplesLine() {
  const samples = await readSamples()
  samplesLine.textContent = t('samplesCount', [String(samples.length)])
}

downloadSamplesBtn.addEventListener('click', async () => {
  const samples = await readSamples()
  const blob = new Blob([JSON.stringify(samples, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const fecha = new Date().toISOString().slice(0, 10)
  anchor.href = url
  anchor.download = `studio-samples-${fecha}.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

clearSamplesBtn.addEventListener('click', async () => {
  if (!window.confirm(t('clearSamplesConfirm'))) return
  await chrome.storage.local.remove(STUDIO_SAMPLES_KEY)
  await updateSamplesLine()
})

localize()
updateSamplesLine()
refreshView()
