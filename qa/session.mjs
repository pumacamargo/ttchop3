import assert from 'node:assert/strict'

// Keep disposable QA credentials in memory, including after Firebase migrates persistence.
export async function qaSession(page) {
  return page.evaluate(async () => {
    const local = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
    if (local) return local
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('firebaseLocalStorageDb')
      request.onsuccess = () => resolve(request.result)
      request.onerror = reject
    })
    const records = await new Promise((resolve, reject) => {
      const request = db
        .transaction('firebaseLocalStorage', 'readonly')
        .objectStore('firebaseLocalStorage')
        .getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = reject
    })
    db.close()
    const user = records.find((record) => record.value?.stsTokenManager)?.value
    if (!user) throw new Error('Disposable QA session not found')
    return user
  })
}

// The sidebar channel controls were removed from the UI: the /channel/{id} route
// segment is the current channel, and the dashboard channel cards are the entry
// point for creating and selecting channels.
export function currentChannelId(page) {
  return new URL(page.url()).pathname.split('/').filter(Boolean)[1] || ''
}

export async function openChannel(page, id) {
  const origin = new URL(page.url()).origin
  await page.goto(`${origin}/channel/${id}`)
  await page.getByRole('navigation', { name: 'Channel navigation', exact: true }).waitFor()
}

// Recursively remove a user channel tree through the Firestore REST API; the UI
// no longer exposes a channel delete control.
export async function deleteAllChannels(page) {
  const session = await qaSession(page)
  const uid = session.uid
  const token = session.stsTokenManager.accessToken
  const root = 'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'
  const headers = { Authorization: `Bearer ${token}` }
  const list = async (path) => {
    const response = await fetch(`${root}/${path}`, { headers })
    if (!response.ok) return []
    return ((await response.json()).documents || []).map(
      (document) => document.name.split('/documents/')[1],
    )
  }
  const remove = (path) => fetch(`${root}/${path}`, { method: 'DELETE', headers })
  const channels = await list(`users/${uid}/channels`)
  for (const channel of channels) {
    for (const sub of ['publications', 'references']) {
      for (const document of await list(`${channel}/${sub}`)) await remove(document)
    }
    await remove(channel)
  }
  assert.equal((await list(`users/${uid}/channels`)).length, 0, 'cleanup removes all channels')
  return channels.length
}
