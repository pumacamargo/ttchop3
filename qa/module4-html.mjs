import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { deleteAllChannels, focusModule } from './session.mjs'

// Live check for the module 4 (Desmenuzar) HTML attachment:
//   - the pasted-link path: type a link, "Use link", save, reload, see it next to shots;
//   - the upload path: attach a real .html file (goes to this publication+module's
//     Storage folder, URL saved in data.html), save, reload, see the link.
// Both run on a disposable QA account, against the deployed Hosting. Screenshots at
// 375x667 of the editor-with-HTML and the standard view. Cleanup deletes the account
// and its Firestore doc (Storage orphans are removed by scripts/cleanup-qa-storage.mjs).

const directory = process.env.QA_MODULE4_HTML_DIR || '/root/.cache/ttchop3-module4-html'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const sampleHtml = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Desmenuzado QA</title></head>
<body><h1>Desmenuzado QA</h1><p>Fixture de QA; no es un desmenuzado real.</p></body></html>
`
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await mkdir(directory, { recursive: true })
const samplePath = `${directory}/desmenuzado-qa.html`
await writeFile(samplePath, sampleHtml)

async function waitSaved() {
  // The HTML widget owns buttons that stay disabled on purpose (e.g. "Use link"
  // with an empty field); ignore them so they do not hide the save result.
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')]
        .filter((b) => !b.closest('.module-html-field'))
        .some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await page.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
  await page.waitForTimeout(200)
}

async function deleteAccount() {
  return page.evaluate(async () => {
    const local = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
    let user = local
    if (!user) {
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
      user = records.find((record) => record.value?.stsTokenManager)?.value
    }
    if (!user) throw new Error('Disposable session not found')
    await fetch(
      `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` },
      },
    )
    const removed = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(user.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: user.stsTokenManager.accessToken }),
      },
    )
    return removed.ok
  })
}

const results = []
let channelId = ''

// A real, same-origin image so the shots strip renders a visible thumbnail (module 2
// has no upload UI, so the frame URL is a recorded path — here the app's own asset).
const shotFrame = `${base}/logo-mark.png`

async function newPublication(widthVideo) {
  const origin = new URL(page.url()).origin
  await page.goto(`${origin}/channel/${encodeURIComponent(channelId)}`)
  await page.getByRole('textbox', { name: 'New publication', exact: true }).waitFor()
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill(widthVideo)
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  // Module 3 declares video + a reference, so module 4's inputs are satisfied.
  await focusModule(page, 3)
  await page.getByLabel('Name', { exact: true }).fill(widthVideo)
  await page.getByLabel('Media type', { exact: true }).selectOption('video')
  await page
    .getByLabel('Reference URL / NAS path', { exact: true })
    .fill('https://www.tiktok.com/@qa/reference/1')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  return new URL(page.url()).pathname.split('/').at(-1)
}

async function saveModule4() {
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  // On mobile the content nav lives in a closed drawer; wait for the module list,
  // which focusModule then uses.
  await page.locator('[aria-label="Modules"]').waitFor({ state: 'attached' })
}

async function shot(name) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate(() => {
    const section = document.querySelector('.module-section[data-module="4"]')
    if (section) window.scrollBy(0, section.getBoundingClientRect().top - 8)
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  assert.equal(overflow, false, `${name}: no horizontal overflow at 375px`)
  const path = `${directory}/${name}-375x667.png`
  await page.screenshot({ path })
  results.push({ name, path, overflow })
}

// The breakdown-HTML link must be painted in the readable-text zone (inside the
// module's default view, outside the shots row) and, when there is a transcription,
// right under it. This is what Arturo asked for: the URL where the breakdown is read.
async function assertLinkInTextZone(section, url) {
  const link = section.locator('.module-html-link')
  await link.waitFor()
  assert.equal(await link.getAttribute('href'), url)
  const inTextZone = await link.evaluate(
    (element) =>
      Boolean(element.closest('.module-default')) && !element.closest('.module-media-row'),
  )
  assert.ok(inTextZone, 'the breakdown link renders in the text zone, not the shots row')
  const placement = await section.evaluate((sec) => {
    const text = sec.querySelector('.module-text')
    const link = sec.querySelector('.module-html-link')
    if (!text || !link) return null
    return text.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING
      ? 'after'
      : 'before'
  })
  return placement
}

let created = false
try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA module 4 HTML channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  created = true
  channelId = new URL(page.url()).pathname.split('/').filter(Boolean)[1]
  assert.ok(channelId, 'channel id')

  // ---- Case A: pasted link ----
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPublication('QA link pegado')
  await focusModule(page, 4)
  await page.getByLabel('Shots', { exact: true }).fill(
    JSON.stringify(
      [
        {
          number: 1,
          timeRange: '0-3s',
          framing: 'medium',
          angle: '',
          movement: '',
          depthOfField: '',
          description: 'QA toma 1',
          frames: [shotFrame],
        },
      ],
      null,
      2,
    ),
  )
  await page
    .getByLabel('Transcription', { exact: true })
    .fill('Transcripción de QA: la rasuradora 2 en 1 en dos pasos.')
  const pastedLink = 'https://ttchop3.web.app/desmenuzado-ejemplo.html'
  await page.getByLabel('HTML link', { exact: true }).fill(pastedLink)
  await page.getByRole('button', { name: 'Use link', exact: true }).click()
  const aCurrent = await page.locator('.module-html-current a').first().getAttribute('href')
  assert.equal(aCurrent, pastedLink, 'the pasted link becomes the current HTML')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('.module-section[data-module="4"]').scrollIntoViewIfNeeded()
  await shot('editor-link')
  await saveModule4()

  await focusModule(page, 4)
  const aSection = page.locator('.module-section[data-module="4"]')
  assert.ok((await aSection.locator('.module-media-thumb').count()) > 0, 'shots strip present')
  assert.equal(
    await assertLinkInTextZone(aSection, pastedLink),
    'after',
    'the breakdown link sits under the transcription, in the text zone',
  )
  assert.ok((await aSection.locator('.module-html-link').textContent()).includes('View breakdown'))
  await aSection.locator('details.module-advanced').evaluate((element) => {
    element.open = false
  })
  await shot('view-transcript-link')

  // ---- Case B: uploaded file ----
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPublication('QA html subido')
  await focusModule(page, 4)
  await page.getByLabel('Shots', { exact: true }).fill(
    JSON.stringify(
      [
        {
          number: 1,
          timeRange: '0-3s',
          framing: 'medium',
          angle: '',
          movement: '',
          depthOfField: '',
          description: 'QA toma 1',
          frames: [shotFrame],
        },
      ],
      null,
      2,
    ),
  )
  await page.getByLabel('Upload HTML file', { exact: true }).setInputFiles(samplePath)
  const uploaded = page.locator('.module-section[data-module="4"] .module-html-current a')
  await uploaded.waitFor({ timeout: 30000 })
  const uploadUrl = await uploaded.getAttribute('href')
  assert.ok(
    /storage\.googleapis\.com|firebasestorage\.googleapis\.com|firebasestorage\.app/.test(
      uploadUrl,
    ),
    `uploaded URL must be a Storage URL, got ${uploadUrl}`,
  )
  assert.ok(
    uploadUrl.includes('/modules%2F4%2F') || decodeURIComponent(uploadUrl).includes('/modules/4/'),
    'upload lands in module 4 folder',
  )
  assert.ok(
    decodeURIComponent(uploadUrl).includes('.html?') ||
      decodeURIComponent(uploadUrl).endsWith('.html'),
    'upload keeps the .html extension',
  )
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('.module-section[data-module="4"]').scrollIntoViewIfNeeded()
  await shot('editor-upload')
  await saveModule4()

  await focusModule(page, 4)
  const bSection = page.locator('.module-section[data-module="4"]')
  assert.ok((await bSection.locator('.module-media-thumb').count()) > 0, 'shots strip present')
  assert.equal(await bSection.locator('.module-text').count(), 0, 'no transcription in this case')
  assert.equal(
    await assertLinkInTextZone(bSection, uploadUrl),
    null,
    'with no transcription the link still renders in the text zone',
  )
  await bSection.locator('details.module-advanced').evaluate((element) => {
    element.open = false
  })
  await shot('view-no-transcript-link')

  // The uploaded document really exists at its URL.
  const fetched = await page.request.get(uploadUrl)
  assert.equal(fetched.status(), 200, 'uploaded HTML is served')
  assert.ok((await fetched.text()).includes('Desmenuzado QA'), 'uploaded HTML content matches')

  assert.deepEqual(errors, [])
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        fixture: 'Disposable QA account only; the breakdown HTML is a synthetic fixture.',
        results,
        pasted: { url: pastedLink, shot: shotFrame, linkRendered: true },
        uploaded: { url: uploadUrl, bytes: (await fetched.body()).length, served: 200 },
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS module 4 HTML: the pasted link and the uploaded .html are saved in the module data and painted in the text zone (under the transcription, or alone when there is none); 375x667 captures written',
    JSON.stringify(results),
  )
} finally {
  if (created) {
    const channels = await deleteAllChannels(page).catch((error) => ({ error: String(error) }))
    const removed = await deleteAccount().catch((error) => ({ error: String(error) }))
    console.log('cleanup:', JSON.stringify({ channels, accountRemoved: removed }))
  }
  await browser.close()
}
