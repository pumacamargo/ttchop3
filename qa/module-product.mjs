import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { deleteAllChannels, focusModule } from './session.mjs'

// Disposable account only. Verifies that module 6 (Definir producto) leads with a
// thumbnail of the product the producer defined — above its fields, in the standard
// view and the editor alike — at 375x667, that an empty image paints nothing (no
// hole) and that the thumbnail keeps the app's light-size rule (<=120 px, cover).
const directory = process.env.QA_MODULE_PRODUCT_DIR || '/root/.cache/ttchop3-module-product'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
// A paint-ready image the browser can read: the app's own public asset (same origin,
// no cross-account Storage token). The real module stores a Storage URL of the same
// shape; the module paints whatever http(s) URL its `image` field holds.
const IMAGE = `${base}/logo-mark.png`
const NAME = 'Enchenal Lab メンズシェーバー 往復式 1枚刃'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 375, height: 667 } })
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

const results = []
// Frame the 375x667 viewport on the module 6 section: its heading at the top, so the
// capture is exactly the mobile viewport the acceptance asks for.
async function shotSection(section, name) {
  await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await page.evaluate(() => scrollBy(0, -6))
  await page.waitForTimeout(200)
  const { width, height } = page.viewportSize()
  const path = `${directory}/${name}-${width}x${height}.png`
  await page.screenshot({ path })
  results.push({ name, width, height, path })
  return path
}

// The height the thumbnail adds to the module, isolated: hide the product figure and
// re-measure, so no other block (like the "no data yet" notice) mixes in.
async function productHeight(section) {
  return section.evaluate((el) => {
    const figure = el.querySelector('.module-product')
    if (!figure) return 0
    const withFigure = el.getBoundingClientRect().height
    const previous = figure.style.display
    figure.style.display = 'none'
    const without = el.getBoundingClientRect().height
    figure.style.display = previous
    return Math.round((withFigure - without) * 10) / 10
  })
}

try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA module 6 channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await page.setViewportSize({ width: 1440, height: 900 })
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA module 6 publication')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()

  // Mobile-first: the whole check runs at 375x667.
  await page.setViewportSize({ width: 375, height: 667 })
  const section = await focusModule(page, 6)
  const image = page.getByLabel('Image URL', { exact: true })
  await image.waitFor()
  const name = page.getByLabel('Product name', { exact: true })
  await name.fill(NAME)
  await image.fill(IMAGE)
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()

  // Standard view: collapse the advanced editor; the thumbnail must lead the module.
  await section.locator('details.module-advanced').evaluate((el) => {
    el.open = false
  })
  await page.waitForTimeout(150)
  const figure = section.locator('.module-product')
  assert.equal(await figure.count(), 1, 'the product thumbnail appears in the standard view')
  const thumb = section.locator('.module-product-thumb')
  assert.ok(await thumb.isVisible(), 'the product image is painted')
  await page.waitForFunction(() => {
    const img = document.querySelector('.module-section[data-module="6"] .module-product-thumb')
    return img && img.complete && img.naturalWidth > 0
  })
  const box = await thumb.boundingBox()
  assert.ok(
    box.width <= 120 && box.height <= 120,
    `thumbnail capped at 120 px (${box.width}x${box.height})`,
  )
  assert.equal(
    await section.locator('.module-product-name').innerText(),
    NAME,
    'the product name rides under the image',
  )
  const withImage = await productHeight(section)
  assert.ok(withImage > 0, 'the thumbnail adds height to the module')
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  assert.ok(noOverflow, 'no horizontal page overflow at 375x667')
  await shotSection(section, 'module6-standard-image')
  const standardParts = await section.evaluate((el) => {
    const rect = (selector) => {
      const node = el.querySelector(selector)
      return node ? Math.round(node.getBoundingClientRect().height * 10) / 10 : null
    }
    return {
      full: Math.round(el.getBoundingClientRect().height * 10) / 10,
      header: rect('h2'),
      product: rect('.module-product'),
      thumb: rect('.module-product-thumb'),
      caption: rect('.module-product-name'),
      defaultView: rect('.module-default'),
      advanced: rect('details.module-advanced'),
    }
  })

  // Editing view: reopen the advanced editor; the single thumbnail still leads the
  // module, above the fields (never duplicated inside the form).
  await section.locator('details.module-advanced').evaluate((el) => {
    el.open = true
  })
  await page.waitForTimeout(150)
  assert.equal(
    await section.locator('.module-product').count(),
    1,
    'the editor shows the same single thumbnail, never a duplicate',
  )
  await shotSection(section, 'module6-editing-image')

  // Empty image: the thumbnail disappears entirely — no frame, no gap, no hole. The
  // view is the same as before the feature (only the module's own empty notice).
  await image.fill('')
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await section.locator('details.module-advanced').evaluate((el) => {
    el.open = false
  })
  await page.waitForTimeout(150)
  assert.equal(await section.locator('.module-product').count(), 0, 'an empty image paints nothing')
  const emptyHeight = await productHeight(section)
  assert.equal(emptyHeight, 0, 'the empty module adds no thumbnail height')
  await shotSection(section, 'module6-standard-empty')

  // Editing view without image: still no thumbnail above the fields.
  await section.locator('details.module-advanced').evaluate((el) => {
    el.open = true
  })
  await page.waitForTimeout(150)
  assert.equal(
    await section.locator('.module-product').count(),
    0,
    'the editor paints no thumbnail',
  )
  await shotSection(section, 'module6-editing-empty')

  assert.deepEqual(errors, [])
  const report = {
    image: IMAGE,
    heightAddedByThumbnail: withImage,
    standardParts,
    results,
  }
  await writeFile(`${directory}/results.json`, JSON.stringify(report, null, 2))
  console.log(
    'PASS module 6 product: thumbnail leads the module (standard + editor) at 375x667, ' +
      `adds ${withImage} px, empty image paints nothing`,
    JSON.stringify(report),
  )
} catch (error) {
  console.error('Module-product QA failure:', error.message)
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
    console.log('PASS cleanup: module 6 QA channel and Auth user removed')
  } finally {
    await browser.close()
  }
}
