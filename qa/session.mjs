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

// The publication page now renders a module section only while its visual toggle
// is on, and the technical editor stays collapsed under "Advanced". Enable
// exactly one module and open its editor, so the QA scripts keep a single set of
// form labels/roles on screen (unique selectors) and a real saved state.
export async function focusModule(page, n) {
  // CSS locators, not getByRole: a closed mobile drawer is visibility:hidden and
  // an open drawer makes the content inert, so the accessibility tree omits both.
  const nav = page.locator('[aria-label="Modules"]')
  await nav.waitFor({ state: 'attached' })
  const width = page.viewportSize()?.width ?? 1280
  if (width < 640 && !(await page.locator('.shell.menu-open').count())) {
    const opener = page.getByRole('button', { name: 'Open menu', exact: true })
    await opener.waitFor()
    await opener.click()
    await page.locator('.shell.menu-open').waitFor()
  }
  const rows = nav.locator('.module-row')
  await rows.first().waitFor({ state: 'attached' })
  const total = await rows.count()
  for (let i = 0; i < total; i += 1) {
    const box = rows.nth(i).locator('input[type="checkbox"]')
    const wanted = i === n - 1
    if ((await box.isChecked()) !== wanted) await box.setChecked(wanted)
  }
  const section = page.locator(`.module-section[data-module="${n}"]`)
  await section.waitFor()
  // A mobile drawer leaves the content inert; close it before touching the page.
  if (await page.locator('.shell.menu-open').count()) {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.shell.menu-open'))
  }
  // The Advanced container is uncontrolled, so open it directly instead of
  // clicking its summary (which a live drawer or animation could still block).
  await section.locator('details.module-advanced').evaluate((element) => {
    element.open = true
  })
  await section.scrollIntoViewIfNeeded()
  return section
}

// The pipeline menu is data driven: after a route change the project loads from
// Firestore and React paints the 17 rows in a later commit than the shell, so a
// fixed delay races the paint. Wait for the rows to exist, then for the nav to be
// visible: a closed mobile drawer is visibility:hidden and out of the a11y tree.
export async function waitForModules(page) {
  await page.waitForFunction(
    () => document.querySelectorAll('[aria-label="Modules"] .module-row').length === 17,
  )
  await page.locator('[aria-label="Modules"] button').first().waitFor()
  return page.locator('[aria-label="Modules"]')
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
    for (const sub of ['publications', 'references', 'products', 'tasks']) {
      for (const document of await list(`${channel}/${sub}`)) await remove(document)
    }
    await remove(channel)
  }
  assert.equal((await list(`users/${uid}/channels`)).length, 0, 'cleanup removes all channels')
  return channels.length
}
