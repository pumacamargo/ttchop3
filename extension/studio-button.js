// ttchop3 — Botón flotante para TikTok Studio (https://www.tiktok.com/tiktokstudio/*).
//
// Sube las métricas capturadas (fase 1, `studioSamples` en chrome.storage.local) a las
// publicaciones de ttchop3 SIN abrir el popup: manda las capturas al service worker con el
// MISMO mensaje que usa el popup (`UPLOAD_STUDIO_METRICS`) y muestra el resultado en la propia
// página. Aquí NO se empareja ni se escribe en Firestore: eso vive en `background.js`, que
// además empareja por `postId` en TODOS los canales del usuario cuando no se le pasa un canal.
//
// Es el hermano de `content.js` (productos): inyecta un botón flotante abajo a la derecha que
// aparece solo, con su propio CSS (`studio.css`, declarado en el manifest). Todo va envuelto en
// try/catch y no se toca la UI de Studio más allá de este elemento propio.
// IMPORTANTE: todo el cuerpo va dentro de una IIFE.
// Los ficheros de un MISMO content_scripts comparten el mundo aislado (un solo scope
// global). studio-content.js ya declara STUDIO_SAMPLES_KEY y readSamples; sin la IIFE
// este archivo lanzaba SyntaxError al compilarse y Chrome lo descartaba ENTERO (el boton
// nunca se creaba). La IIFE aisla el scope de este fichero y evita cualquier choque.
(() => {
const BUTTON_ID = 'ttchop3-studio-btn'
const STUDIO_SAMPLES_KEY = 'studioSamples'
const REVERT_MS = 6000

// Todo texto visible sale de `_locales/<lang>/messages.json` (mismo criterio que `content.js`).
const t = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key

// El service worker responde con un código cuando la sesión ya no está: se muestra el mismo
// texto que el resto de la UI en vez del código crudo.
const describeError = (code) => (code === 'NOT_LOGGED_IN' ? t('errorNotSignedIn') : code)

async function readSamples() {
  try {
    const data = await chrome.storage.local.get(STUDIO_SAMPLES_KEY)
    const samples = data[STUDIO_SAMPLES_KEY]
    return Array.isArray(samples) ? samples : []
  } catch (error) {
    return []
  }
}

// Pinta un estado momentáneo en el botón y lo devuelve solo a su texto normal a los pocos
// segundos. `kind` ('success' / 'error') pinta el color; sin `kind` deja el estado base.
let revertTimer = null
function paint(button, text, kind) {
  clearTimeout(revertTimer)
  button.textContent = text
  button.className = kind || ''
  if (kind) {
    revertTimer = setTimeout(() => {
      button.textContent = t('studioUploadButton')
      button.className = ''
    }, REVERT_MS)
  }
}

async function uploadMetrics(button) {
  button.disabled = true
  button.className = ''
  button.textContent = t('statusUploading')
  try {
    const samples = await readSamples()
    if (!samples.length) {
      paint(button, t('uploadNoSamples'), 'error')
      return
    }
    const session = await chrome.runtime.sendMessage({ type: 'GET_SESSION' })
    if (!session?.ok || !session.email) {
      paint(button, t('errorNotSignedIn'), 'error')
      return
    }
    // Sin `channelId`: el service worker empareja por `postId` en todos los canales del usuario.
    const response = await chrome.runtime.sendMessage({ type: 'UPLOAD_STUDIO_METRICS', samples })
    if (!response?.ok) {
      paint(button, describeError(response?.error) || t('errorUploadMetrics'), 'error')
      return
    }
    let text = t('studioUploadResult', [
      String(response.publicaciones || 0),
      String(response.sinFicha || 0),
    ])
    const errores = response.errores || []
    if (errores.length) text += ` · ${t('studioUploadError', [String(errores.length)])}`
    paint(button, text, errores.length ? 'error' : 'success')
  } catch (error) {
    paint(button, t('errorExtensionUpdated'), 'error')
  } finally {
    button.disabled = false
  }
}

function injectButton() {
  if (!document.body || document.getElementById(BUTTON_ID)) return
  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.type = 'button'
  button.textContent = t('studioUploadButton')
  button.addEventListener('click', () => uploadMetrics(button))
  document.body.appendChild(button)
}

function tryInject() {
  try {
    injectButton()
  } catch (error) {
    // Nunca romper la página de TikTok por un error de nuestro lado.
  }
}

tryInject()
const observer = new MutationObserver(() => tryInject())
observer.observe(document.body, { childList: true, subtree: true })
setInterval(tryInject, 2000)
})()
