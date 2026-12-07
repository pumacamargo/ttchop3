import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { qaSession, deleteAllChannels, openChannel } from './session.mjs'
import { adminDeleteAccount, adminLookup } from './admin.mjs'

// Measures what the dashboard channel list downloads to paint the account
// avatars, and captures the mobile (375x667) evidence. Run it before and after
// the thumbnail change: `logoBytes` must collapse while the avatars stay painted.
// The list is measured from a COLD context (no cache), which is the real "abrir
// tt3" experience. Disposable accounts only, deleted at the end.
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const directory = process.env.QA_THUMB_DIR || '/root/.cache/ttchop3-thumbnail'
const CHANNELS = Number(process.env.QA_THUMB_CHANNELS || 3)
const VIEWPORT = { width: 375, height: 667 }
// The mobile (375px) drawer hides the navigation from the accessibility tree, so
// setup and measurement run at a desktop width and only resize for the capture.
const DESKTOP = { width: 1280, height: 900 }

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: DESKTOP })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const email = `ttchop3-thumb-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
let channelCreated = false
const uploaded = []

// A big, photo-like JPEG (~1-2 MB at 1600x1600) stands in for a real multi-MB
// logo, so the list's transfer size is honestly large before the fix.
async function bigLogoDataUrl(seed) {
  return page.evaluate(async (seed) => {
    const size = 1600
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    const image = ctx.createImageData(size, size)
    let value = seed * 2654435761
    for (let i = 0; i < image.data.length; i += 4) {
      value = (value * 1103515245 + 12345) & 0x7fffffff
      image.data[i] = value & 0xff
      image.data[i + 1] = (value >> 8) & 0xff
      image.data[i + 2] = (value >> 16) & 0xff
      image.data[i + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.92)
  }, seed)
}

async function signUp(target = page) {
  await target.goto(`${base}/`)
  await target.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  await target.getByRole('button', { name: 'Create account', exact: true }).click()
  await target.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await target.getByLabel('Password', { exact: true }).fill(password)
  await target.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await target.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
}

async function signIn(target) {
  await target.goto(`${base}/`)
  await target.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  await target.getByLabel('Email', { exact: true }).fill(email)
  await target.getByLabel('Password', { exact: true }).fill(password)
  await target.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
  await target.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
}

// Reads the stored logo asset (with its downloadUrl) of a channel so the run can
// delete the uploaded originals/thumbnails from Storage during cleanup.
async function logoAssets(channelId) {
  const session = await qaSession(page)
  return page.evaluate(
    async ({ channelId, uid, token }) => {
      const response = await fetch(
        `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      )
      const fields = (await response.json()).fields
      const logo =
        fields?.identity?.mapValue?.fields?.assets?.mapValue?.fields?.logo?.mapValue?.fields
      return logo
        ? {
            downloadUrl: logo.downloadUrl?.stringValue || '',
            thumbUrl: logo.thumbUrl?.stringValue || '',
          }
        : null
    },
    { channelId, uid: session.uid, token: session.stsTokenManager.accessToken },
  )
}

async function createChannelWithLogo(index) {
  await page.goto(`${base}/`)
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill(`QA thumb ${index}`)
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
  const dataUrl = await bigLogoDataUrl(index + 1)
  const buffer = Buffer.from(dataUrl.split(',')[1], 'base64')
  await page
    .locator('[data-slot="logo"] input')
    .setInputFiles({ name: `qa-logo-${index}.jpg`, mimeType: 'image/jpeg', buffer })
  await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.identity-form').waitFor({ state: 'detached' })
  const assets = await logoAssets(channelId)
  if (assets?.downloadUrl) uploaded.push(assets.downloadUrl.split('?')[0])
  if (assets?.thumbUrl) uploaded.push(assets.thumbUrl.split('?')[0])
  return {
    channelId,
    bytes: buffer.length,
    downloadUrl: assets?.downloadUrl || '',
    thumbUrl: assets?.thumbUrl || '',
  }
}

async function measureDashboard() {
  const measureContext = await browser.newContext({ viewport: DESKTOP })
  const measurePage = await measureContext.newPage()
  const responses = []
  measurePage.on('response', (response) => {
    const url = response.url()
    // Storage download URLs percent-encode the object path (.../identity%2Flogo%2F...).
    if (!url.includes('firebasestorage.googleapis.com')) return
    if (!decodeURIComponent(url).includes('/identity/logo/')) return
    responses.push({
      url,
      type: response.request().resourceType(),
      length: Number(response.headers()['content-length'] || 0),
    })
  })
  await signIn(measurePage)
  await measurePage.goto(`${base}/`)
  await measurePage.waitForFunction(
    () =>
      document.querySelectorAll('.channel-card').length > 0 &&
      [...document.querySelectorAll('.channel-card img')].length ===
        document.querySelectorAll('.channel-card').length &&
      [...document.querySelectorAll('.channel-card img')].every((img) => img.naturalWidth > 0),
  )
  await measurePage.waitForTimeout(500)
  const avatars = await measurePage.locator('.channel-card img').count()
  await measurePage.setViewportSize(VIEWPORT)
  await measurePage.evaluate(() => scrollTo(0, 0))
  await measurePage.locator('#channels').screenshot({ path: `${directory}/channels-375x667.png` })
  await measurePage.screenshot({ path: `${directory}/dashboard-375x667.png`, fullPage: true })
  await measureContext.close()
  return { responses, avatars }
}

async function deleteAccount() {
  const session = await qaSession(page)
  let status = (await adminDeleteAccount(session.uid)).status
  if (status !== 200) {
    const refresh = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(session.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.stsTokenManager.refreshToken)}`,
      },
    )
    const idToken = (await refresh.json()).id_token
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(session.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    )
    status = response.status
  }
  const check = await adminLookup(session.uid)
  return { status, usersLeft: check.usersLeft }
}

const report = {
  viewport: VIEWPORT,
  channels: [],
  avatars: 0,
  logoBytes: 0,
  logoRequests: 0,
  thumbnailsUsed: 0,
}
try {
  await mkdir(directory, { recursive: true })
  await signUp()
  for (let i = 1; i <= CHANNELS; i += 1) report.channels.push(await createChannelWithLogo(i))
  const { responses, avatars } = await measureDashboard()
  const images = responses.filter((r) => r.type === 'image')
  report.avatars = avatars
  report.logoBytes = images.reduce((sum, r) => sum + r.length, 0)
  report.logoRequests = images.length
  report.thumbnailsUsed = images.filter((r) => r.url.includes('-thumb.webp')).length
  report.imageUrls = images.map((r) => ({
    url: r.url.replace(/^https:\/\/.+\/o\//, ''),
    length: r.length,
  }))
  await writeFile(`${directory}/report.json`, JSON.stringify(report, null, 2))
  assert.equal(report.avatars, CHANNELS, 'every channel must paint an avatar')
  assert.deepEqual(errors, [])
  console.log(
    `THUMBNAIL-MEASURE ${JSON.stringify({ avatars: report.avatars, logoBytes: report.logoBytes, logoRequests: report.logoRequests, thumbnailsUsed: report.thumbnailsUsed, originals: report.channels.map((c) => c.bytes) })}`,
  )
} finally {
  try {
    if (channelCreated) {
      page.on('dialog', (d) => d.accept())
      const token = (await qaSession(page)).stsTokenManager.accessToken
      for (const url of uploaded) {
        const status = await page.evaluate(
          async ({ url, token }) =>
            (await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }))
              .status,
          { url, token },
        )
        void status
      }
      await deleteAllChannels(page)
    }
    const cleanup = await deleteAccount()
    assert.equal(
      cleanup.status === 200 && cleanup.usersLeft === 0,
      true,
      `cleanup: ${JSON.stringify(cleanup)}`,
    )
  } finally {
    await browser.close()
  }
}
