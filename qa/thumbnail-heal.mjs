import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { qaSession, deleteAllChannels, openChannel } from './session.mjs'
import { adminDeleteAccount, adminLookup } from './admin.mjs'

// Verifies the migration path: a logo stored before thumbnails existed (a
// downloadUrl but no thumbUrl/thumbStoragePath) must heal on first view — the app
// builds a small thumbnail from the original, stores it, and the list starts
// loading the small one. Disposable account only, deleted at the end.
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const DESKTOP = { width: 1280, height: 900 }

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: DESKTOP })
const page = await context.newPage()
page.on('console', (message) => {
  if (message.type() === 'error') console.log('PAGE-ERROR', message.text())
})
page.on('requestfailed', (request) => {
  if (request.url().includes('firebasestorage')) {
    console.log('REQFAIL', request.url().slice(0, 200), request.failure()?.errorText)
  }
})
const thumbResponses = []
page.on('response', (response) => {
  if (decodeURIComponent(response.url()).includes('-thumb.webp'))
    thumbResponses.push({ url: response.url().slice(0, 120), status: response.status() })
})
const email = `ttchop3-heal-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
let channelCreated = false

async function identityField(target = page) {
  const session = await qaSession(target)
  return { session, uid: session.uid, token: session.stsTokenManager.accessToken }
}

function documentUrl(uid, channelId) {
  return `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`
}

// Rewrites only the channel's `identity` map, stripping thumbnail fields so the
// asset looks exactly like one uploaded before this change.
async function makeLegacy(channelId, token) {
  return page.evaluate(
    async ({ uid, channelId, token }) => {
      const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`
      const current = (
        await (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).json()
      ).fields
      const logo = current.identity.mapValue.fields.assets.mapValue.fields.logo.mapValue.fields
      delete logo.thumbUrl
      delete logo.thumbStoragePath
      const response = await fetch(`${url}?updateMask.fieldPaths=identity`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { identity: current.identity } }),
      })
      return { status: response.status, logo }
    },
    { uid: (await identityField()).uid, channelId, token },
  )
}

async function readLogo(channelId, token) {
  return page.evaluate(
    async ({ uid, channelId, token }) => {
      const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`
      const fields = (
        await (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).json()
      ).fields
      return fields.identity.mapValue.fields.assets.mapValue.fields.logo.mapValue.fields
    },
    { uid: (await identityField()).uid, channelId, token },
  )
}

try {
  await page.goto(`${base}/`)
  await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA heal channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.identity-form').waitFor({ state: 'detached' })
  channelCreated = true
  const channelId = new URL(page.url()).pathname.split('/').filter(Boolean)[1]
  await openChannel(page, channelId)
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Visual identity', exact: true })
    .click()
  await page.locator('.identity-form').waitFor()
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 900
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#123456'
    ctx.fillRect(0, 0, 900, 900)
    return canvas.toDataURL('image/jpeg', 0.9)
  })
  await page.locator('[data-slot="logo"] input').setInputFiles({
    name: 'heal.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  })
  await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.identity-form').waitFor({ state: 'detached' })

  const { token } = await identityField()
  const legacy = await makeLegacy(channelId, token)
  assert.equal(legacy.status, 200, 'legacy rewrite accepted')
  assert.equal(legacy.logo.thumbUrl, undefined, 'legacy asset has no thumbnail URL')
  const downloadUrl = legacy.logo.downloadUrl.stringValue

  // Open the dashboard: the heal must fire and persist the thumbnail.
  await page.goto(`${base}/`)
  await page.waitForFunction(() => document.querySelector('.channel-card img')?.naturalWidth > 0)
  let healed = null
  for (let attempt = 0; attempt < 25; attempt += 1) {
    healed = await readLogo(channelId, token)
    if (healed.thumbUrl?.stringValue) break
    await page.waitForTimeout(1000)
  }
  console.log('THUMB-RESPONSES', JSON.stringify(thumbResponses))
  assert.ok(healed.thumbUrl?.stringValue, 'heal persisted a thumbnail URL')
  assert.match(decodeURIComponent(healed.thumbUrl.stringValue), /-thumb\.webp/)
  assert.notEqual(healed.thumbUrl.stringValue, downloadUrl)
  const src = await page.locator('.channel-card img').getAttribute('src')
  assert.match(decodeURIComponent(src), /-thumb\.webp/)
  console.log(
    `THUMBNAIL-HEAL PASS ${JSON.stringify({ downloadUrl: downloadUrl.slice(0, 60), thumbUrl: healed.thumbUrl.stringValue.slice(0, 60) })}`,
  )
} finally {
  try {
    if (channelCreated) {
      page.on('dialog', (d) => d.accept())
      await deleteAllChannels(page)
    }
    const session = await qaSession(page).catch(() => null)
    if (session) {
      const status = (await adminDeleteAccount(session.uid)).status
      const check = await adminLookup(session.uid)
      assert.equal(status === 200 && check.usersLeft === 0, true, 'cleanup')
    }
  } finally {
    await browser.close()
  }
}
