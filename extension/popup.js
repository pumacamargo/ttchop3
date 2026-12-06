// Popup: sign in / sign out and a read-only view of the user's channels, so the
// channel the product will be saved into is never a surprise.
const loginView = document.getElementById('loginView')
const loggedInView = document.getElementById('loggedInView')
const sessionEmail = document.getElementById('sessionEmail')
const channelList = document.getElementById('channelList')
const statusEl = document.getElementById('status')
const loginBtn = document.getElementById('loginBtn')
const logoutBtn = document.getElementById('logoutBtn')
const refreshBtn = document.getElementById('refreshBtn')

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
  setStatus('Leyendo tus canales…')
  const response = await chrome.runtime.sendMessage({ type: 'GET_CHANNELS' })
  if (!response?.ok) {
    setStatus(response?.error || 'No se pudieron leer tus canales.')
    return
  }
  const channels = response.channels || []
  if (!channels.length) {
    setStatus('Todavía no tienes canales en ttchop3.')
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
    setStatus('Escribe tu correo y tu contraseña.')
    return
  }
  loginBtn.disabled = true
  setStatus('Iniciando sesión…')
  const response = await chrome.runtime.sendMessage({ type: 'LOGIN', email, password })
  loginBtn.disabled = false
  document.getElementById('password').value = ''
  if (response?.ok) {
    showLoggedIn(response.email)
    await loadChannels()
  } else {
    setStatus(response?.error || 'No se pudo iniciar sesión.')
  }
})

logoutBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'LOGOUT' })
  showLoggedOut()
  setStatus('Sesión cerrada.', true)
})

refreshBtn.addEventListener('click', loadChannels)

refreshView()
