// Copying a product id to the clipboard from the products screen.
//
// The app is served over https and the call happens inside a tap, so
// `navigator.clipboard` is the normal path; the promise still rejects when the
// document is not focused (or the origin is not secure), so `execCommand` stays as
// the fallback. Both branches are exercised from `tests/clipboard.test.js` with a
// fake environment, so no branch is left untested.
//
// The environment is a parameter (`env`) instead of a bare global so the tests can
// drive it; in the app it defaults to the global object.

export async function copyText(value, env = globalThis) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return false
  const clipboard = env?.navigator?.clipboard
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text)
      return true
    } catch {
      // Not focused, or no permission: fall through to the legacy path.
    }
  }
  return legacyCopy(text, env?.document)
}

function legacyCopy(text, document) {
  try {
    if (!document || typeof document.createElement !== 'function' || !document.body) return false
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '-1000px'
    document.body.appendChild(area)
    let copied = false
    try {
      if (typeof area.select === 'function') area.select()
      // `execCommand` answers `false` when the copy did not happen, but some
      // browsers answer `undefined` while still copying, so only an explicit
      // `false` counts as a failure (a headless Chromium did exactly that: the id
      // reached the clipboard and the button stayed unconfirmed).
      copied = typeof document.execCommand === 'function' && document.execCommand('copy') !== false
    } catch {
      copied = false
    }
    try {
      document.body.removeChild(area)
    } catch {
      // The textarea is already gone: nothing left to clean up.
    }
    return copied
  } catch {
    return false
  }
}
