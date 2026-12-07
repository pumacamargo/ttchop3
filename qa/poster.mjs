import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { qaSession, deleteAllChannels, openChannel, focusModule } from './session.mjs'
import { adminDeleteAccount, adminLookup } from './admin.mjs'

// Mide lo que baja la LISTA de publicaciones (portada) y la LISTA de canales
// (avatar), antes y despues, y captura la evidencia a 375x667. Solo cuentas
// desechables: se borran al final. No toca publicaciones ni canales reales.
//
// PUBLICACIONES: un modulo 2 cuyo primer archivo es un VIDEO. Antes la tarjeta
// bajaba el video (MB, y lo reproducia); ahora baja un poster WebP (decenas de KB).
// CANALES: la lista/forma ya pinta la miniatura ligera (KB) en vez del logo (MB).
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const directory = process.env.QA_POSTER_DIR || '/root/.cache/ttchop3-poster'
const VIEWPORT = { width: 375, height: 667 }
const DESKTOP = { width: 1280, height: 900 }

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: DESKTOP })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const email = `ttchop3-poster-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
let channelCreated = false
const uploaded = []

// Un logo tipo foto (~1 MB a 1600x1600) hace que la lista se note pesada antes.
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

async function waitSaved(target = page) {
  await target.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await target.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
}

async function field(target, path) {
  const session = await qaSession(target)
  return { uid: session.uid, token: session.stsTokenManager.accessToken }
}

function channelDocumentUrl(uid, channelId) {
  return `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}`
}

// Crea un canal con un logo pesado y devuelve el canal y los bytes del original.
async function createChannelWithLogo() {
  await page.goto(`${base}/`)
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA poster channel')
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
  const dataUrl = await bigLogoDataUrl(7)
  const buffer = Buffer.from(dataUrl.split(',')[1], 'base64')
  await page
    .locator('[data-slot="logo"] input')
    .setInputFiles({ name: 'qa-logo.jpg', mimeType: 'image/jpeg', buffer })
  await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.identity-form').waitFor({ state: 'detached' })
  return { channelId, bytes: buffer.length }
}

// El logo asset (downloadUrl + thumbUrl) del canal, para medir y limpiar.
async function logoAssets(channelId) {
  const { uid, token } = await field(page)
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
    { channelId, uid, token },
  )
}

// Un video vertical de prueba (~1-2 MB) hace de media real del modulo 2.
function makeVideoFixture(path) {
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=720x1280:rate=24',
    '-t',
    '6',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    '2M',
    '-movflags',
    '+faststart',
    '-y',
    path,
  ])
}

async function createPublicationWithVideo(channelId, video) {
  await openChannel(page, channelId)
  await page.getByRole('textbox', { name: 'New publication', exact: true }).waitFor()
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill('QA poster video')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await page.locator('#overview').waitFor()
  await focusModule(page, 2)
  const files = [
    {
      url: 'https://ttchop3-qa.invalid/clip.mp4',
      name: 'QA video',
      kind: 'video',
      width: 720,
      height: 1280,
      bytes: video.length,
    },
  ]
  await page.getByLabel('Media files', { exact: true }).fill(JSON.stringify(files))
  await page.getByLabel('Source URL', { exact: true }).fill('https://example.com/qa-reference')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  // El póster se genera y sube antes de guardar; espera a que la portada quede lista.
  const { uid, token } = await field(page)
  let coverUrl = ''
  for (let attempt = 0; attempt < 20; attempt += 1) {
    coverUrl = await page.evaluate(
      async ({ uid, channelId, token }) => {
        const list = await fetch(
          `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${channelId}/publications`,
          { headers: { Authorization: `Bearer ${token}` } },
        )
        const documents = (await list.json()).documents || []
        const doc = documents[0]
        return doc?.fields?.coverUrl?.stringValue || ''
      },
      { uid, channelId, token },
    )
    if (coverUrl.includes('/poster/')) break
    await page.waitForTimeout(500)
  }
  return { coverUrl, videoBytes: video.length }
}

// Lista de canales del dashboard: mide los bytes de imagen que realmente baja.
async function measureChannelList(channelId) {
  const measureContext = await browser.newContext({ viewport: DESKTOP })
  const measurePage = await measureContext.newPage()
  const responses = []
  measurePage.on('response', (response) => {
    const url = response.url()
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
      [...document.querySelectorAll('.channel-card img')].every((img) => img.naturalWidth > 0),
  )
  await measurePage.waitForTimeout(500)
  const images = responses.filter((r) => r.type === 'image')
  await measurePage.setViewportSize(VIEWPORT)
  await measurePage.evaluate(() => scrollTo(0, 0))
  await measurePage.locator('#channels').screenshot({ path: `${directory}/channels-375x667.png` })
  await measurePage.screenshot({
    path: `${directory}/channel-list-375x667.png`,
    fullPage: true,
  })
  await measureContext.close()
  return {
    listBytes: images.reduce((sum, r) => sum + r.length, 0),
    requests: images.length,
    thumbnailsUsed: images.filter((r) => r.url.includes('-thumb.webp')).length,
    images: images.map((r) => ({
      url: r.url.replace(/^https:\/\/.+?\/o\//, ''),
      length: r.length,
    })),
  }
}

// Lista de publicaciones del canal: mide los bytes de imagen de la portada.
async function measurePublicationList(channelId) {
  const measureContext = await browser.newContext({ viewport: DESKTOP })
  const measurePage = await measureContext.newPage()
  const responses = []
  measurePage.on('response', (response) => {
    const url = response.url()
    if (!url.includes('firebasestorage.googleapis.com')) return
    responses.push({
      url,
      status: response.status(),
      type: response.request().resourceType(),
      length: Number(response.headers()['content-length'] || 0),
    })
  })
  await signIn(measurePage)
  await openChannel(measurePage, channelId)
  await measurePage.waitForFunction(
    () => {
      const cards = [...document.querySelectorAll('.publication-card')]
      if (!cards.length) return false
      return cards.every((card) => {
        const video = card.querySelector('.publication-cover video')
        if (video) return video.readyState >= 1
        const img = card.querySelector('.publication-cover img')
        return img && img.complete
      })
    },
    null,
    { timeout: 20000 },
  )
  await measurePage.waitForTimeout(500)
  const coverKind = await measurePage.evaluate(() => {
    const img = document.querySelector('.publication-cover img')
    const video = document.querySelector('.publication-cover video')
    return {
      img: Boolean(img && img.naturalWidth > 0),
      video: Boolean(video),
      src: img?.src || video?.src || '',
    }
  })
  const images = responses.filter((r) => r.type === 'image')
  await measurePage.setViewportSize(VIEWPORT)
  await measurePage.evaluate(() => scrollTo(0, 0))
  await measurePage.locator('.publication-grid').screenshot({
    path: `${directory}/publications-375x667.png`,
  })
  await measurePage.screenshot({
    path: `${directory}/publication-list-375x667.png`,
    fullPage: true,
  })
  await measureContext.close()
  return {
    listBytes: images.reduce((sum, r) => sum + r.length, 0),
    requests: images.length,
    coverKind,
    images: images.map((r) => ({
      url: r.url.replace(/^https:\/\/.+?\/o\//, ''),
      length: r.length,
    })),
  }
}

async function deleteAccount() {
  const session = await qaSession(page)
  const status = (await adminDeleteAccount(session.uid)).status
  const check = await adminLookup(session.uid)
  return { status, usersLeft: check.usersLeft }
}

const report = { viewport: VIEWPORT, channels: {}, publications: {} }
try {
  await mkdir(directory, { recursive: true })
  const image = await readFile(new URL('../public/logo-mark.png', import.meta.url))
  const fixturePath = `${directory}/qa-clip.mp4`
  makeVideoFixture(fixturePath)
  const video = await readFile(fixturePath)
  // El video de prueba se sirve con CORS para poder sacarle el cuadro en el canvas.
  await page.route('https://ttchop3-qa.invalid/**', async (route) => {
    const clip = route.request().url().endsWith('.mp4')
    await route.fulfill({
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': clip ? 'video/mp4' : 'image/png',
      },
      body: clip ? video : image,
    })
  })

  await signUp()
  const { channelId, bytes } = await createChannelWithLogo()
  const logo = await logoAssets(channelId)
  if (logo?.downloadUrl) uploaded.push(logo.downloadUrl.split('?')[0])
  if (logo?.thumbUrl) uploaded.push(logo.thumbUrl.split('?')[0])
  assert.ok(logo?.thumbUrl, 'el canal guarda una miniatura ligera')
  report.channels = { originalBytes: bytes, ...logo, ...(await measureChannelList(channelId)) }

  // La forma de identidad tambien pinta la miniatura, no el original.
  await openChannel(page, channelId)
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Visual identity', exact: true })
    .click()
  await page.locator('.identity-form').waitFor()
  const previewSrc = await page.locator('[data-slot="logo"] .identity-preview').getAttribute('src')
  report.channels.previewSrc = previewSrc || ''
  assert.match(decodeURIComponent(previewSrc || ''), /-thumb\.webp/, 'la forma usa el thumbUrl')

  const publication = await createPublicationWithVideo(channelId, video)
  report.publications.videoBytes = publication.videoBytes
  report.publications.coverUrl = publication.coverUrl
  assert.match(
    decodeURIComponent(publication.coverUrl),
    /\/publications\/[^/]+\/poster\/poster\.webp/,
    'la portada es el poster webp de esa publicacion',
  )
  assert.notEqual(publication.coverUrl, 'https://ttchop3-qa.invalid/clip.mp4')
  if (publication.coverUrl) uploaded.push(publication.coverUrl.split('?')[0])

  report.publications = {
    ...report.publications,
    ...(await measurePublicationList(channelId)),
  }
  console.log('POSTER-REPORT ' + JSON.stringify(report))
  assert.equal(report.publications.coverKind.img, true, 'la portada se pinta como foto fija')
  assert.equal(report.publications.coverKind.video, false, 'la portada no es un video')

  await writeFile(`${directory}/report.json`, JSON.stringify(report, null, 2))
  const pct = (a, b) => `${Math.round((1 - b / a) * 100)}%`
  console.log(
    'POSTER-SUMMARY ' +
      JSON.stringify({
        publications: {
          beforeBytes: report.publications.videoBytes,
          afterBytes: report.publications.listBytes,
          saved: pct(report.publications.videoBytes, report.publications.listBytes),
          coverKind: report.publications.coverKind,
        },
        channels: {
          beforeBytes: report.channels.originalBytes,
          afterBytes: report.channels.listBytes,
          saved: pct(report.channels.originalBytes, report.channels.listBytes),
          thumbnailsUsed: report.channels.thumbnailsUsed,
        },
      }),
  )
  assert.deepEqual(errors, [])
} finally {
  try {
    if (channelCreated) {
      page.on('dialog', (d) => d.accept())
      const token = (await qaSession(page)).stsTokenManager.accessToken
      for (const url of uploaded) {
        await page.evaluate(
          async ({ url, token }) =>
            (await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }))
              .status,
          { url, token },
        )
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
