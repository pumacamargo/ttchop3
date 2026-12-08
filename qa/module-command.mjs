import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { qaSession, deleteAllChannels, focusModule } from './session.mjs'

// Disposable account only. Verifies that module 13 (Crear media) stores the exact
// ffmpeg command used to render the video and shows it in the standard view at
// 375x667, wrapped and complete, with no horizontal scroll or truncation.
const directory = process.env.QA_MODULE_COMMAND_DIR || '/root/.cache/ttchop3-module-command'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
let channelCreated = false
await mkdir(directory, { recursive: true })

// A real ffmpeg command with the characters a naive cleanup would strip: `$`,
// `{`, `}`, `;`, `'`, `|`, `:`, `=` and backslash line continuations.
const COMMAND = [
  "ffmpeg -i 'shot1.mov' \\",
  '  -vf "scale=1080:1920,drawtext=text=\'${title}\':fontsize=64:x=20:y=40,scale=iw*2:ih*2" \\',
  '  -c:v libx264 -crf 18 -c:a aac -movflags +faststart -y out.mp4 | tee render.log',
].join('\n')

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

const results = []
async function shot(name) {
  const { width, height } = page.viewportSize()
  const path = `${directory}/${name}-${width}x${height}.png`
  await page.screenshot({ path })
  results.push({ name, width, height, path })
  return path
}

try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA module 13 channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  await page.setViewportSize({ width: 1440, height: 900 })
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA module 13 publication')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()

  // Mobile-first: the module 13 view is verified at 375x667.
  await page.setViewportSize({ width: 375, height: 667 })
  await focusModule(page, 13)
  const command = page.getByLabel('ffmpeg command', { exact: true })
  await command.waitFor()
  await command.fill(COMMAND)
  assert.equal(await command.inputValue(), COMMAND, 'the command is typed/pasted verbatim')
  // No horizontal scroll in the editor textarea: the command wraps.
  const editOverflow = await command.evaluate((el) => el.scrollWidth - el.clientWidth)
  assert.ok(editOverflow <= 1, `textarea must not scroll horizontally (overflow ${editOverflow})`)
  await page.locator('.module-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()

  const section = page.locator('.module-section[data-module="13"]')
  // Frame the editing shot on the command field itself, label included.
  await command.scrollIntoViewIfNeeded()
  await page.evaluate(() => scrollBy(0, -140))
  await page.waitForTimeout(200)
  await shot('module13-editing')

  // Standard view: collapse the advanced editor; the command must remain readable.
  await section.locator('details.module-advanced').evaluate((el) => {
    el.open = false
  })
  await page.waitForTimeout(200)
  const shown = await section.locator('.module-text').innerText()
  assert.equal(shown, COMMAND, 'the standard view shows the command byte-for-byte')
  const textOverflow = await section
    .locator('.module-text')
    .evaluate((el) => el.scrollWidth - el.clientWidth)
  assert.ok(textOverflow <= 1, `the command paragraph must wrap (overflow ${textOverflow})`)
  const noPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= innerWidth,
  )
  assert.ok(noPageOverflow, 'no horizontal page overflow at 375x667')
  await page.evaluate(() => scrollTo(0, 0))
  await page.waitForTimeout(150)
  await shot('module13-standard')

  // Measured height of module 13 with the command set (standard view, advanced closed).
  const height = await section.evaluate((el) => el.getBoundingClientRect().height)
  const parts = await section.evaluate((el) => {
    const rect = (selector) => {
      const node = el.querySelector(selector)
      return node ? Math.round(node.getBoundingClientRect().height * 10) / 10 : null
    }
    return {
      full: Math.round(el.getBoundingClientRect().height * 10) / 10,
      header: rect('h2'),
      defaultView: rect('.module-default'),
      command: rect('.module-text'),
      advanced: rect('details.module-advanced'),
    }
  })

  assert.deepEqual(errors, [])
  const report = { height, parts, command: COMMAND, results }
  await writeFile(`${directory}/results.json`, JSON.stringify(report, null, 2))
  console.log(
    'PASS module 13 command: stored verbatim, shown in the standard view, wrapped, no overflow at 375x667',
    JSON.stringify(report),
  )
} catch (error) {
  console.error('Module-command QA failure:', error.message)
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
    console.log('PASS cleanup: module 13 QA channel and Auth user removed')
  } finally {
    await browser.close()
  }
}
