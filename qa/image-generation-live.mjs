import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'

// Disposable account only. Passwords/tokens stay in process memory, never logs/files.
// Verifies: channel reference images shown in module 12, the text-ownership parameter
// at channel and content level, honest empty state, inheritance vs content override.
const directory = '/root/.cache/ttchop3-image-generation-qa'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
let channelCreated = false

async function waitSaved() {
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await page.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
}

function channelFields() {
  return page.locator('.channel-panel select')
}

async function openIdentity() {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('aside').getByRole('button', { name: 'Edit', exact: true }).click()
  await page.locator('.identity-form').waitFor()
}

async function saveIdentity() {
  await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.identity-form').waitFor({ state: 'detached' })
}

async function openModule(moduleNumber, moduleLabel) {
  await page
    .getByRole('navigation', { name: 'Modules', exact: true })
    .getByRole('button')
    .filter({ hasText: `${moduleNumber}. ${moduleLabel}` })
    .click()
  await page.locator('.module-editor').waitFor()
}

async function sessionUser() {
  return page.evaluate(async () => {
    const local = Object.keys(localStorage)
      .filter((k) => k.startsWith('firebase:authUser:'))
      .map((k) => JSON.parse(localStorage.getItem(k)))
      .find((v) => v?.stsTokenManager)
    if (local) return local
    const db = await new Promise((ok, no) => {
      const req = indexedDB.open('firebaseLocalStorageDb')
      req.onsuccess = () => ok(req.result)
      req.onerror = no
    })
    const records = await new Promise((ok, no) => {
      const r = db
        .transaction('firebaseLocalStorage', 'readonly')
        .objectStore('firebaseLocalStorage')
        .getAll()
      r.onsuccess = () => ok(r.result)
      r.onerror = no
    })
    db.close()
    return records.find((x) => x.value?.stsTokenManager)?.value
  })
}

async function readChannelToken() {
  const user = await sessionUser()
  return { uid: user.uid, token: user.stsTokenManager.accessToken }
}

async function requestChannel(uid, token, channelId) {
  const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`channel read failed ${res.status}`)
  return (await res.json()).fields
}

async function requestPublication(uid, token, channelId, publicationId) {
  const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}/publications/${publicationId}`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`publication read failed ${res.status}`)
  return (await res.json()).fields
}

try {
  await mkdir(directory, { recursive: true })
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(
    `ttchop3-qa-${randomUUID()}@example.com`,
  )
  await page.getByLabel('Password', { exact: true }).fill(`Qa-${randomUUID()}!`)
  await page
    .locator('form')
    .getByRole('button', { name: 'Create account', exact: true })
    .click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()

  // Honest empty channel: the parameter must read "Not set", never a made-up decision.
  await page.locator('aside').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA image generation channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await openIdentity()
  assert.equal(
    await page.getByLabel('Who adds the slide text?', { exact: true }).inputValue(),
    '',
    'Channel with no decision must show the neutral "Not set" option',
  )
  assert.equal(
    await page.getByLabel('Who adds the slide text?', { exact: true }).locator('option').count(),
    3,
  )

  // Upload reference images so module 12 has real channel art to show. No provider calls.
  const fixture = await readFile(new URL('../public/logo-mark.png', import.meta.url))
  for (const slot of ['logo', 'colors', 'style', 'typography'])
    await page
      .locator(`[data-slot="${slot}"] input`)
      .setInputFiles({ name: `${slot}.png`, mimeType: 'image/png', buffer: fixture })
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.identity-preview')].filter((e) => e.naturalWidth > 0)
        .length === 4,
  )
  // Set the channel decision: AI creates the complete image (Totocha-style).
  await page
    .getByLabel('Who adds the slide text?', { exact: true })
    .selectOption('complete')
  await saveIdentity()
  await page.waitForFunction(
    () => document.querySelector('#overview .channel-logo img')?.naturalWidth > 0,
  )
  const channelId = await channelFields().inputValue()
  const { uid, token } = await readChannelToken()
  let channel = await requestChannel(uid, token, channelId)
  assert.equal(channel.imageTextMode.stringValue, 'complete')

  // New publication inherits the channel decision.
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill('QA inherited')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  const publicationId = await page.evaluate(() => window.location.pathname.split('/').pop())
  assert.ok(publicationId, 'Publication route must carry its id')
  // Give module 3 a supplied script so module 12 is not blocked.
  await openModule(3, 'Organize media')
  await page.getByLabel('Supplied script', { exact: true }).fill('Disposable QA script')
  await page.locator('.module-editor').getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()

  // Module 12: channel reference images shown as generation input, inherited value.
  await openModule(12, 'Images')
  await page.locator('.image-generation-inputs').waitFor()
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.generation-reference img')].filter(
        (e) => e.naturalWidth > 0,
      ).length === 4,
  )
  assert.equal(await page.locator('.generation-reference').count(), 4)
  assert.equal(await page.locator('.generation-reference input[readonly]').count(), 4)
  const urls = await page.locator('.generation-reference input[readonly]').evaluateAll((n) =>
    n.map((e) => e.value),
  )
  assert.ok(
    urls.every((u) => u.startsWith('https://firebasestorage.googleapis.com/')),
    'Each reference exposes its real Storage URL',
  )
  assert.equal(
    await page.getByLabel('Who adds the slide text?', { exact: true }).inputValue(),
    'complete',
    'New content inherits the channel decision',
  )
  await page.screenshot({
    path: `${directory}/module12-desktop-1440x900.png`,
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('.image-generation-inputs').evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.waitForTimeout(300)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Module 12 must not overflow on mobile',
  )
  await page.screenshot({ path: `${directory}/module12-mobile-375x667.png`, fullPage: true })
  await page.setViewportSize({ width: 1440, height: 900 })

  // Override at content level: AI creates only the background.
  await page.getByLabel('Who adds the slide text?', { exact: true }).selectOption('background-only')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  await page.getByRole('combobox', { name: 'Channel', exact: true }).waitFor()
  await page
    .getByRole('navigation', { name: 'Modules', exact: true })
    .getByRole('button')
    .filter({ hasText: '12. Images' })
    .waitFor()
  await openModule(12, 'Images')
  assert.equal(
    await page.getByLabel('Who adds the slide text?', { exact: true }).inputValue(),
    'background-only',
    'Content override survives reload',
  )
  // The channel decision is untouched by the content override.
  channel = await requestChannel(uid, token, channelId)
  assert.equal(channel.imageTextMode.stringValue, 'complete', 'Content edit must not change the channel')
  let publication = await requestPublication(uid, token, channelId, publicationId)
  assert.equal(
    publication.modules.mapValue.fields['12'].mapValue.fields.data.mapValue.fields.imageTextMode
      .stringValue,
    'background-only',
  )

  // A second new publication still inherits the channel value independently.
  await page.locator('.level-navigation button').last().click()
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill('QA inherited 2')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  await openModule(12, 'Images')
  assert.equal(
    await page.getByLabel('Who adds the slide text?', { exact: true }).inputValue(),
    'complete',
    'A fresh content inherits the channel decision again',
  )

  // Channel-side evidence of the parameter, mobile and desktop.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('.level-navigation button').last().click()
  await openIdentity()
  await page.locator('.identity-form').evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.screenshot({ path: `${directory}/channel-desktop-1440x900.png`, fullPage: true })
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('.identity-form').evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.waitForTimeout(300)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'Channel form must not overflow on mobile',
  )
  await page.screenshot({ path: `${directory}/channel-mobile-375x667.png`, fullPage: true })

  assert.deepEqual(errors, [])
  console.log(
    'PASS image-generation: honest empty channel, 4 real references shown in module 12 with URLs, channel decision, new content inherits it twice, content override persists and leaves the channel unchanged, 4 viewport captures',
  )
} catch (error) {
  console.error('QA failure:', error.message)
  console.error('QA browser errors:', JSON.stringify(errors))
  await page.screenshot({ path: `${directory}/failed.png`, fullPage: true })
  throw error
} finally {
  try {
    if (channelCreated) {
      await page.setViewportSize({ width: 1440, height: 900 })
      page.on('dialog', (d) => d.accept())
      if (await page.locator('.content-context').count())
        await page.locator('.level-navigation button').last().click()
      await page.locator('aside').getByRole('button', { name: 'Delete', exact: true }).click()
      await waitSaved()
      console.log('PASS cleanup: disposable channel and publications deleted')
    }
    const deleted = await page.evaluate(async () => {
      const local = Object.keys(localStorage)
        .filter((key) => key.startsWith('firebase:authUser:'))
        .map((key) => JSON.parse(localStorage.getItem(key)))
        .find((value) => value?.stsTokenManager)
      let user = local
      if (!user) {
        const db = await new Promise((ok, no) => {
          const req = indexedDB.open('firebaseLocalStorageDb')
          req.onsuccess = () => ok(req.result)
          req.onerror = no
        })
        const records = await new Promise((ok, no) => {
          const r = db
            .transaction('firebaseLocalStorage', 'readonly')
            .objectStore('firebaseLocalStorage')
            .getAll()
          r.onsuccess = () => ok(r.result)
          r.onerror = no
        })
        db.close()
        user = records.find((x) => x.value?.stsTokenManager)?.value
      }
      const r = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(user.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: user.stsTokenManager.accessToken }),
        },
      )
      return r.ok
    })
    assert.equal(deleted, true, 'Disposable Auth user must be deleted')
    console.log('PASS cleanup: disposable Firebase Auth user deleted')
  } finally {
    await browser.close()
  }
}
