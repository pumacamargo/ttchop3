// Popup: sign in / sign out, the user's channels (now selectable) and the TikTok Studio
// captures, so the channel a product or a batch of metrics goes into is never a surprise.
//
// FASE 1 (estadísticas de TikTok Studio): muestra cuántas capturas crudas hay guardadas en
// chrome.storage.local (`studioSamples`), permite descargarlas como JSON y vaciarlas.
//
// FASE 2 (subir): con un canal seleccionado, el botón «Subir a TTChop3» manda TODAS las capturas
// al service worker, que las empareja por `postId` con las publicaciones del canal y escribe las
// métricas en Firestore. Aquí solo se recogen las capturas y se muestra el resultado.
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
const uploadMetricsBtn = document.getElementById('uploadMetricsBtn')
const uploadResultEl = document.getElementById('uploadResult')

// The service worker answers with a code when the session is gone; show the same
// copy the rest of the UI uses instead of the raw code.
const describeError = (code) => (code === 'NOT_LOGGED_IN' ? t('errorNotSignedIn') : code)

// The selectable channel list: `channels` holds what the worker returned and
// `selectedChannelId` is the radio the user picked (empty until they pick one).
let channels = []
let selectedChannelId = ''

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

function setUploadResult(message, ok = false) {
  uploadResultEl.textContent = message || ''
  uploadResultEl.className = ok ? 'ok' : ''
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
  channels = []
  selectedChannelId = ''
}

async function loadChannels() {
  channelList.innerHTML = ''
  selectedChannelId = ''
  setStatus(t('statusReadingChannels'))
  const response = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS' })
  if (!response?.ok) {
    setStatus(describeError(response?.error) || t('errorReadChannels'))
    return
  }
  channels = response.channels || []
  if (!channels.length) {
    setStatus(t('statusNoChannels'))
    return
  }
  setStatus('')
  for (const channel of channels) {
    const item = document.createElement('li')
    // Cada canal es un radio: el popup no preselecciona ninguno, así que el botón de subir
    // avisa hasta que elijas (misma regla que el selector de producto del content script).
    const row = document.createElement('label')
    row.className = 'channel-row'
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.className = 'channel-pick'
    radio.name = 'channel'
    radio.value = channel.id
    radio.addEventListener('change', () => {
      selectedChannelId = channel.id
      // Se recuerda el último canal elegido: el botón flotante de TikTok Studio (que no pregunta
      // canal) lo usa para empezar la búsqueda por ahí y sigue con el resto de canales.
      chrome.storage.local.set({ ttchop3_channel: channel.id })
      for (const node of channelList.querySelectorAll('li')) {
        node.classList.toggle('selected', node.contains(radio))
      }
    })
    const body = document.createElement('span')
    const name = document.createElement('span')
    name.textContent = channel.name
    const meta = document.createElement('small')
    meta.textContent = `${channel.platform || '—'} · ${channel.id}`
    body.appendChild(name)
    body.appendChild(meta)
    row.appendChild(radio)
    row.appendChild(body)
    item.appendChild(row)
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

// --- Subir a TTChop3 (FASE 2): capturas -> publicaciones por `postId` ---------------------

uploadMetricsBtn.addEventListener('click', async () => {
  const session = await chrome.runtime.sendMessage({ type: 'GET_SESSION' })
  if (!session?.ok || !session.email) {
    setUploadResult(t('errorNotSignedIn'))
    return
  }
  const channel = channels.find((item) => item.id === selectedChannelId)
  if (!channel) {
    setUploadResult(t('selectChannelHint'))
    return
  }
  const samples = await readSamples()
  if (!samples.length) {
    setUploadResult(t('uploadNoSamples'))
    return
  }
  uploadMetricsBtn.disabled = true
  const label = uploadMetricsBtn.textContent
  uploadMetricsBtn.textContent = t('statusUploading')
  setUploadResult('')
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'UPLOAD_STUDIO_METRICS',
      channelId: channel.id,
      samples,
    })
    if (!response?.ok) {
      setUploadResult(describeError(response?.error) || t('errorUploadMetrics'))
      return
    }
    const errores = response.errores || []
    let text = t('uploadResult', [
      String(response.subidos || 0),
      String(response.publicaciones || 0),
      String(response.sinFicha || 0),
    ])
    if (errores.length) {
      text += `\n${t('uploadErrors', [String(errores.length)])}`
      for (const error of errores) {
        text += `\n· ${error.itemIds.join(', ')}: ${error.message}`
      }
    }
    setUploadResult(text, errores.length === 0)
  } catch (error) {
    setUploadResult(t('errorUploadMetrics'))
  } finally {
    uploadMetricsBtn.disabled = false
    uploadMetricsBtn.textContent = label
  }
})

localize()
updateSamplesLine()
refreshView()
