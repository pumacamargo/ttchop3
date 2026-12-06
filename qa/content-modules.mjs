import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { qaSession, deleteAllChannels, focusModule } from './session.mjs'

// Disposable account only. Verifies the publication redesign: visual-only module
// toggles in the sidebar, enabled modules rendered in order, the compact default
// views (thumbnails, GIF-style videos, zoom), the collapsed Advanced editor, the
// overview closing the page, and no Firestore writes from the toggles.
const directory = process.env.QA_CONTENT_MODULES_DIR || '/root/.cache/ttchop3-content-modules'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
let channelCreated = false
await mkdir(directory, { recursive: true })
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
async function deleteAccount(targetPage = page) {
  return targetPage.evaluate(async () => {
    const user = await (async () => {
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
      return records.find((record) => record.value?.stsTokenManager)?.value
    })()
    if (!user) throw new Error('Disposable session not found')
    const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}`
    await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` },
    })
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
async function moduleStatuses(publicationId) {
  const session = await qaSession(page)
  const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${session.uid}/channels/${new URL(page.url()).pathname.split('/')[2]}/publications/${publicationId}`
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
  })
  const fields = (await response.json()).fields.modules.mapValue.fields
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, v.mapValue.fields.status.stringValue]),
  )
}
const results = []
async function shot(name) {
  const { width, height } = page.viewportSize()
  const path = `${directory}/${name}-${width}x${height}.png`
  await page.screenshot({ path })
  results.push({ name, width, height, path })
}
try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA modules channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await page.setViewportSize({ width: 1440, height: 900 })
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA modules publication')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  const publicationId = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(publicationId)
  // The page starts with every toggle off: only the gallery and the overview.
  assert.equal(await page.locator('.module-section').count(), 0)
  assert.equal(
    await page.getByRole('navigation', { name: 'Modules' }).getByRole('checkbox').count(),
    17,
  )
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Modules' })
      .getByRole('checkbox')
      .first()
      .isChecked(),
    false,
  )
  assert.equal(await page.locator('nav button > svg').count(), 17)
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('checkbox').first().check()
  assert.equal(await page.locator('.module-section').count(), 1)
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('checkbox').first().uncheck()

  // Serve a real video + images for module 2 without any external request.
  const image = await readFile(new URL('../public/logo-mark.png', import.meta.url))
  const fixture = `${directory}/test-pattern.mp4`
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=24',
    '-t',
    '15',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-y',
    fixture,
  ])
  const video = await readFile(fixture)
  await page.route('https://ttchop3-qa.invalid/**', async (route) => {
    const clip = route.request().url().endsWith('.mp4')
    await route.fulfill({
      contentType: clip ? 'video/mp4' : 'image/png',
      body: clip ? video : image,
    })
  })
  // Module 2: thumbnails + GIF-style videos.
  await focusModule(page, 2)
  await page.getByLabel('Media files', { exact: true }).fill(
    JSON.stringify([
      {
        url: 'https://ttchop3-qa.invalid/logo-1.png',
        name: 'QA logo 1',
        kind: 'image',
        width: 256,
        height: 256,
        bytes: image.length,
      },
      {
        url: 'https://ttchop3-qa.invalid/clip.mp4',
        name: 'QA clip',
        kind: 'video',
        width: 320,
        height: 240,
        bytes: video.length,
      },
    ]),
  )
  await page.getByLabel('Source URL', { exact: true }).fill('https://example.com/qa-reference')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  // Module 3, 8, 15 quick facts/text.
  await focusModule(page, 3)
  await page.getByLabel('Media type', { exact: true }).selectOption('video')
  await page.getByLabel('Resolution', { exact: true }).fill('1080x1920')
  await page.getByLabel('Supplied script', { exact: true }).fill('QA supplied script')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await focusModule(page, 8)
  await page
    .getByLabel('Theme / concept', { exact: true })
    .fill('QA concept paragraph for the default view')
  await page
    .getByLabel('Script versions', { exact: true })
    .fill(
      JSON.stringify([
        { id: 'v1', script: 'QA script version paragraph', createdAt: '2026-12-06' },
      ]),
    )
  await page.getByLabel('Approved version ID', { exact: true }).fill('v1')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await focusModule(page, 15)
  await page.getByLabel('Post title', { exact: true }).fill('QA post title')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  const statusesBefore = await moduleStatuses(publicationId)

  // One module enabled: only module 2 is on the page.
  await focusModule(page, 2)
  await page.evaluate(() => scrollTo(0, 0))
  assert.equal(await page.locator('.module-section').count(), 1)
  assert.equal(await page.locator('.module-section h2').first().innerText(), '2. Download media')
  assert.equal(await page.locator('.module-media-thumb').count(), 2)
  // Video behaves like a GIF only while it is in the viewport.
  await page.locator('.module-media-thumb video').scrollIntoViewIfNeeded()
  await page.waitForFunction(() => {
    const v = document.querySelector('.module-media-thumb video')
    return v && !v.paused && v.currentTime > 0.1
  })
  // Clicking a thumbnail opens the shared zoom viewer.
  await page.locator('.module-media-thumb').first().click()
  await page.locator('.media-viewer[open]').waitFor()
  await page.getByRole('button', { name: 'Close viewer', exact: true }).click()
  assert.equal(await page.locator('.media-viewer').count(), 0)
  await shot('one-module-desktop')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await shot('one-module-mobile')

  // Several modules enabled at once, in numeric order, overview closing the page.
  await page.setViewportSize({ width: 1440, height: 900 })
  const nav = page.getByRole('navigation', { name: 'Modules', exact: true })
  for (const n of [1, 2, 3, 8, 15]) {
    const box = nav
      .locator('.module-row')
      .nth(n - 1)
      .getByRole('checkbox')
    if (!(await box.isChecked())) await box.check()
  }
  await page.evaluate(() => scrollTo(0, 0))
  assert.equal(await page.locator('.module-section').count(), 5)
  assert.deepEqual(await page.locator('.module-section h2').allInnerTexts(), [
    '1. Find media',
    '2. Download media',
    '3. Organize media',
    '8. Create script / concept',
    '15. Title and description',
  ])
  // The overview card is visually last: below the whole module list.
  const geometry = await page.evaluate(() => ({
    listBottom: document.querySelector('.module-list').getBoundingClientRect().bottom,
    overviewTop: document.querySelector('.content-overview').getBoundingClientRect().top,
  }))
  assert.ok(geometry.overviewTop >= geometry.listBottom - 1, JSON.stringify(geometry))
  // The technical editor is collapsed by default (any section opened earlier is
  // closed first so this reflects a fresh page state).
  for (const summary of await page.locator('details.module-advanced[open] > summary').all())
    await summary.click()
  assert.equal(
    await page
      .locator('details.module-advanced')
      .first()
      .evaluate((d) => d.open),
    false,
  )
  assert.equal(await page.locator('.module-editor:visible').count(), 0)
  await shot('many-modules-desktop')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await shot('many-modules-mobile')
  // Sidebar with the toggles: desktop and the mobile drawer.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(() => scrollTo(0, 0))
  await shot('sidebar-toggles-desktop')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByRole('button', { name: 'Open menu', exact: true }).click()
  await page.waitForTimeout(250)
  await shot('sidebar-toggles-mobile')
  await page.keyboard.press('Escape')

  // Advanced opens on demand and reveals the real editor.
  await page.setViewportSize({ width: 1440, height: 900 })
  const firstAdvanced = page.locator('details.module-advanced').first()
  await firstAdvanced.locator('summary').click()
  assert.equal(await firstAdvanced.evaluate((d) => d.open), true)
  await page.locator('.module-editor').first().waitFor()
  await shot('advanced-open-desktop')

  // Reload keeps the toggles (localStorage) but the editors collapse again.
  await page.reload()
  await page.locator('.shell').waitFor()
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.module-section').count(), 5)
  assert.equal(await page.locator('.module-editor:visible').count(), 0)

  // Toggles are visual only: no Firestore module status changed.
  const statusesAfter = await moduleStatuses(publicationId)
  assert.deepEqual(statusesAfter, statusesBefore)
  // And a second publication starts with every toggle off.
  await page.locator('.level-navigation button').last().click()
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA modules publication 2')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  assert.equal(await page.locator('.module-section').count(), 0)
  assert.deepEqual(errors, [])
  await writeFile(`${directory}/results.json`, JSON.stringify({ results, statusesAfter }, null, 2))
  console.log(
    'PASS content modules: toggles off by default and per publication, one/many modules in order, overview last, GIF-style videos, zoom, collapsed advanced, localStorage persistence, no Firestore writes, no mobile overflow',
    JSON.stringify(results),
  )
} catch (error) {
  console.error('Content-modules QA failure:', error.message)
  await page.screenshot({ path: `${directory}/failure.png`, fullPage: true })
  throw error
} finally {
  try {
    if (channelCreated) {
      await page.setViewportSize({ width: 1440, height: 900 })
      page.on('dialog', (dialog) => dialog.accept())
      await deleteAllChannels(page)
    }
    await page.goto(base)
    await page
      .locator('.shell')
      .waitFor()
      .catch(() => {})
    assert.equal(await deleteAccount(), true, 'Disposable Auth user must be deleted')
    console.log('PASS cleanup: content-modules channel and Auth user removed')
  } finally {
    await browser.close()
  }
}
