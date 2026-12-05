import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { executeAction } from '../scripts/project-action.mjs'
import { verifyResponsive } from './responsive.mjs'
import { verifyHierarchy } from './hierarchy.mjs'
import { verifyIdentity, cleanupIdentity } from './identity-social.mjs'

// Disposable accounts only. Passwords/tokens stay in process memory, never logs/files.
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const base = process.env.QA_URL || 'https://ttchop3.web.app'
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
  await page.waitForFunction(
    () => ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled),
  )
}
async function deleteAccount(targetPage = page) {
  return targetPage.evaluate(async (withProfile) => {
    let user = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
    // getAuth may migrate the persisted local session to IndexedDB on reload.
    if (!user) {
      const db = await new Promise((ok, no) => {
        const request = indexedDB.open('firebaseLocalStorageDb')
        request.onsuccess = () => ok(request.result)
        request.onerror = no
      })
      const records = await new Promise((ok, no) => {
        const request = db
          .transaction('firebaseLocalStorage', 'readonly')
          .objectStore('firebaseLocalStorage')
          .getAll()
        request.onsuccess = () => ok(request.result)
        request.onerror = no
      })
      user = records.find((record) => record.value?.stsTokenManager)?.value
      db.close()
    }
    if (!user) throw new Error('Disposable session was not found for cleanup')
    if (withProfile) {
      const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}`
      const headers = { Authorization: `Bearer ${user.stsTokenManager.accessToken}` }
      const removed = await fetch(url, { method: 'DELETE', headers })
      if (!removed.ok || (await fetch(url, { headers })).status !== 404) return false
    }
    const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(user.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: user.stsTokenManager.accessToken }),
      },
    )
    const check = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(user.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: user.stsTokenManager.accessToken }),
      },
    )
    return r.ok && (!check.ok || !(await check.json()).users?.length)
  }, process.env.QA_PHASE !== '1')
}
try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('aside').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA disposable channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await verifyIdentity(page)
  const { mkdir, writeFile } = await import('node:fs/promises')
  const directory = process.env.QA_CONTENT_DIR || '/root/.cache/ttchop3-content-after'
  await mkdir(directory, { recursive: true })
  const results = []
  for (const state of ['empty', 'populated']) {
    if (state === 'populated') {
      await page
        .getByRole('textbox', { name: 'New publication', exact: true })
        .fill('QA compact publication')
      await page.getByRole('button', { name: 'New publication', exact: true }).click()
      await waitSaved()
      await page.locator('.module-editor').waitFor()
      assert.equal(
        await page
          .getByRole('navigation', { name: 'Modules', exact: true })
          .getByRole('button')
          .count(),
        16,
      )
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.locator('.level-navigation button').last().click()
    }
    for (const [width, height] of [
      [375, 667],
      [360, 640],
      [390, 844],
      [1440, 900],
      [1280, 578],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300)
      await page.evaluate(() => scrollTo(0, 0))
      await page.mouse.move(0, 0)
      await page.waitForTimeout(250)
      const layout = await page.evaluate(() => {
        const rect = (selector) => {
          const e = document.querySelector(selector)
          if (!e) return null
          const { top, bottom, width, height } = e.getBoundingClientRect()
          return { top, bottom, width, height }
        }
        return {
          tools: rect('#publications'),
          first: rect('.publication-card'),
          empty: rect('.channel-empty'),
          identity: rect('.channel-overview'),
          logo: rect('.channel-overview .channel-logo'),
          logoLoaded:
            document.querySelector('.channel-overview .channel-logo img')?.naturalWidth > 0,
          duplicatePreviews: document.querySelectorAll('.channel-overview .identity-preview')
            .length,
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
      assert.equal(layout.overflow, false)
      assert.equal(layout.logoLoaded, true)
      if (process.env.QA_CONTENT_COMPACT === '1') {
        assert.equal(layout.duplicatePreviews, 0)
        assert.ok(layout.logo.height <= 60)
        if (width < 640) {
          assert.ok((layout.first || layout.empty).top < 220, JSON.stringify(layout))
          assert.ok(layout.tools.bottom < height)
        }
      }
      const screenshot = `${directory}/${state}-${width}x${height}.png`
      await page.screenshot({ path: screenshot })
      results.push({ state, width, height, ...layout, screenshot })
      console.log(JSON.stringify(results.at(-1)))
    }
  }
  await writeFile(`${directory}/measurements.json`, JSON.stringify(results, null, 2))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('.publication-card').first().click()
  await page.locator('.module-editor').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS content: create from channel, saved publication read back in list, open pipeline (16 modules), uploaded logo persists',
  )
} catch (error) {
  console.error('QA browser errors:', JSON.stringify(errors))
  console.error('QA visible headings:', await page.locator('main h2').allTextContents())
  await page.screenshot({ path: '/root/.cache/ttchop3-failed-qa.png', fullPage: true })
  throw error
} finally {
  try {
    if (channelCreated) {
      await cleanupIdentity(page)
      await page.setViewportSize({ width: 1440, height: 900 })
      page.on('dialog', (d) => d.accept())
      if (await page.locator('.content-context').count())
        await page.locator('.level-navigation button').last().click()
      await page.locator('aside').getByRole('button', { name: 'Delete', exact: true }).click()
      await waitSaved()
      assert.equal(
        await page
          .getByRole('combobox', { name: 'Channel', exact: true })
          .locator('option')
          .count(),
        1,
      )
      console.log('PASS cleanup: deleted disposable channel, references and publications')
    }
    assert.equal(await deleteAccount(), true, 'Disposable Auth user must be deleted')
    console.log('PASS cleanup: disposable Firebase Auth user deleted')
  } finally {
    await browser.close()
  }
}
