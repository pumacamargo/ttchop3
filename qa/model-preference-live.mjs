import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { imageModels, modelPreferenceMessages } from '../src/lib/model-preference.js'

// Disposable account only. Passwords/tokens stay in process memory, never logs/files.
// Verifies: channel image/video model preference, honest empty state, inheritance into
// content (module 12 image, module 13 video), content override independence, free-form
// "to be defined" video list, and real Firestore read-back + screenshots.
const directory = '/root/.cache/ttchop3-model-preference-qa'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
let channelCreated = false

const longVideoId = 'video-model-to-be-defined-v1'

async function waitSaved() {
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await page.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
  await page.waitForFunction(
    () => ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled),
  )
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

async function capture(scope) {
  for (const [width, height] of [
    [375, 667],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      `${scope} must not overflow at ${width}x${height}`,
    )
    await page.screenshot({ path: `${directory}/${scope}-${width}x${height}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

try {
  await mkdir(directory, { recursive: true })
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page
    .getByRole('textbox', { name: 'Email', exact: true })
    .fill(`ttchop3-qa-${randomUUID()}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill(`Qa-${randomUUID()}!`)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()

  // Honest empty channel: both parameters must read "Not set", never an invented default.
  await page.locator('aside').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA model preference channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await openIdentity()
  const imageSelect = page.getByLabel('Preferred image model', { exact: true })
  const videoInput = page.getByLabel('Preferred video model', { exact: true })
  assert.equal(await imageSelect.inputValue(), '', 'Channel image model starts neutral')
  assert.equal(await videoInput.inputValue(), '', 'Channel video model starts neutral')
  assert.equal(await imageSelect.locator('option').count(), imageModels.length + 1)
  // The video field is a free-form input marked "To be defined" (no invented ids).
  assert.equal(await videoInput.evaluate((e) => e.tagName), 'INPUT')
  assert.ok(
    (await page.locator('.video-model-field').innerText()).includes(
      modelPreferenceMessages.en.pending,
    ),
    'Video model is clearly marked as pending',
  )
  await capture('channel-unset')

  // Set the channel preferences: nano-banana-2 (identity-ready image model) + free video id.
  await imageSelect.selectOption('nano-banana-2')
  await videoInput.fill(longVideoId)
  // Price/notes are visible next to each image model, with the change notice.
  const priceText = await page.locator('.image-model-field').innerText()
  for (const model of imageModels)
    assert.ok(priceText.includes(`${model.credits} ${modelPreferenceMessages.en.creditsUnit}`))
  assert.ok(priceText.includes(modelPreferenceMessages.en.priceNotice))
  await saveIdentity()
  const channelId = await page.locator('.channel-panel select').inputValue()
  const { uid, token } = await readChannelToken()
  let channel = await requestChannel(uid, token, channelId)
  assert.equal(channel.imageModel.stringValue, 'nano-banana-2')
  assert.equal(channel.videoModel.stringValue, longVideoId)
  await openIdentity()
  await capture('channel-set')

  // New content inherits both channel models (module 12 image, module 13 video).
  await page.locator('.level-navigation button').last().click()
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA inherited models')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  const publicationId = await page.evaluate(() => window.location.pathname.split('/').pop())
  assert.ok(publicationId)
  await openModule(12, 'Images')
  const contentImage = page.getByLabel('Preferred image model', { exact: true })
  assert.equal(await contentImage.inputValue(), 'nano-banana-2', 'Module 12 inherits channel image')
  await capture('module12-inherited')
  await openModule(13, 'Create media')
  const contentVideo = page.getByLabel('Preferred video model', { exact: true })
  assert.equal(await contentVideo.inputValue(), longVideoId, 'Module 13 inherits channel video')
  await capture('module13-inherited')

  // Override both at content level: the content value wins, the channel is untouched.
  await contentImage.selectOption('seedream-v4')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await openModule(13, 'Create media')
  await page.getByLabel('Preferred video model', { exact: true }).fill('content-video-model-v2')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  await page.getByRole('navigation', { name: 'Modules', exact: true }).waitFor()
  await openModule(12, 'Images')
  assert.equal(
    await page.getByLabel('Preferred image model', { exact: true }).inputValue(),
    'seedream-v4',
    'Content image override survives reload',
  )
  await capture('module12-override')
  await openModule(13, 'Create media')
  assert.equal(
    await page.getByLabel('Preferred video model', { exact: true }).inputValue(),
    'content-video-model-v2',
    'Content video override survives reload',
  )
  await capture('module13-override')

  channel = await requestChannel(uid, token, channelId)
  assert.equal(
    channel.imageModel.stringValue,
    'nano-banana-2',
    'Content edit must not change channel',
  )
  assert.equal(channel.videoModel.stringValue, longVideoId, 'Content edit must not change channel')
  const publication = await requestPublication(uid, token, channelId, publicationId)
  assert.equal(
    publication.modules.mapValue.fields['12'].mapValue.fields.data.mapValue.fields.imageModel
      .stringValue,
    'seedream-v4',
  )
  assert.equal(
    publication.modules.mapValue.fields['13'].mapValue.fields.data.mapValue.fields.videoModel
      .stringValue,
    'content-video-model-v2',
  )

  assert.deepEqual(errors, [])
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        channelStart: null,
        channelSet: { imageModel: 'nano-banana-2', videoModel: longVideoId },
        inherited: { imageModel: 'nano-banana-2', videoModel: longVideoId },
        contentOverride: { imageModel: 'seedream-v4', videoModel: 'content-video-model-v2' },
        channelAfterOverride: { imageModel: 'nano-banana-2', videoModel: longVideoId },
        captures: [
          'channel-unset',
          'channel-set',
          'module12-inherited',
          'module12-override',
          'module13-inherited',
          'module13-override',
        ],
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS model preference: honest empty channel, image/video model set at channel, both inherited by new content (modules 12/13), content overrides persist and leave the channel unchanged, free-form video marked to-be-defined, Firestore read-back, screenshots in',
    directory,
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
