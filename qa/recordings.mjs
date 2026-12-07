import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { deleteAllChannels, focusModule } from './session.mjs'

// Live check for module 5 (Grabar / registrar media) and module 7 (Relacionar grabaciones):
//   - module 5: upload 2-3 recorded videos at once. Size, resolution, duration and date
//     are read from each file; the name 01A.mp4 proposes shot 1, variant A. Replace/remove
//     exist in the widget.
//   - module 7: the recordings uploaded in module 5 show up as rows to relate to a shot,
//     with no path typed by hand.
// Runs on a disposable QA account against the deployed Hosting, at 375x667. Cleanup
// deletes the account + its Firestore doc (Storage orphans are removed afterwards by
// scripts/cleanup-qa-storage.mjs).

const directory = process.env.QA_RECORDINGS_DIR || '/root/.cache/ttchop3-recordings'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await mkdir(directory, { recursive: true })

// Browser-only fixtures (not production media): three small test patterns whose names
// follow Arturo's convention and whose lengths differ, so the auto-filled duration is
// verifiable.
const fixtures = [
  { file: '01A.mp4', shot: 1, variant: 'A', seconds: 2 },
  { file: '01B.mp4', shot: 1, variant: 'B', seconds: 5 },
  { file: '02A.mp4', shot: 2, variant: 'A', seconds: 8 },
]
for (const fixture of fixtures) {
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=24',
    '-t',
    String(fixture.seconds),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-y',
    `${directory}/${fixture.file}`,
  ])
}

async function waitSaved() {
  // The module 4/5/7 widgets own buttons that stay disabled on purpose (e.g. module 4's
  // "Use link" with an empty field); ignore them so they do not hide the save result.
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')]
        .filter(
          (b) => !b.closest('.module-html-field, .module-recordings-field, .module-mapping-field'),
        )
        .some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await page.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
  await page.waitForTimeout(150)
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
let created = false

async function shot(name, selector) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate((sel) => {
    const section = document.querySelector(sel)
    if (section) window.scrollBy(0, section.getBoundingClientRect().top - 8)
  }, selector)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  assert.equal(overflow, false, `${name}: no horizontal overflow at 375px`)
  const path = `${directory}/${name}-375x667.png`
  await page.screenshot({ path })
  results.push({ name, path, overflow })
}

try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA recordings channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  created = true
  channelId = new URL(page.url()).pathname.split('/').filter(Boolean)[1]
  assert.ok(channelId, 'channel id')

  // New publication, video type + reference, and three shots in module 4 so modules 5
  // and 7 have their inputs (the mapping offers the shot numbers declared here).
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('textbox', { name: 'New publication', exact: true }).waitFor()
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill('QA recordings')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  await focusModule(page, 3)
  await page.getByLabel('Name', { exact: true }).fill('QA recordings')
  await page.getByLabel('Media type', { exact: true }).selectOption('video')
  await page
    .getByLabel('Reference URL / NAS path', { exact: true })
    .fill('https://www.tiktok.com/@qa/reference/1')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await focusModule(page, 4)
  await page.getByLabel('Shots', { exact: true }).fill(
    JSON.stringify(
      [1, 2, 3].map((number) => ({
        number,
        timeRange: `0-${number}s`,
        framing: 'medium',
        angle: '',
        movement: '',
        depthOfField: '',
        description: `QA toma ${number}`,
        frames: [`${base}/logo-mark.png`],
      })),
      null,
      2,
    ),
  )
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()

  // ---- Module 5: upload the three recordings at once ----
  await focusModule(page, 5)
  const section5 = page.locator('.module-section[data-module="5"]')
  await section5
    .getByLabel('Add recordings', { exact: true })
    .setInputFiles(fixtures.map((fixture) => `${directory}/${fixture.file}`))
  const rows5 = section5.locator('.module-recordings-row')
  await rows5.nth(fixtures.length - 1).waitFor({ timeout: 60000 })
  assert.equal(await rows5.count(), fixtures.length, 'one row per uploaded video')

  for (let i = 0; i < fixtures.length; i += 1) {
    const row = rows5.nth(i)
    const meta = await row.locator('.module-recordings-meta').innerText()
    assert.ok(meta.includes('320x240'), `${fixtures[i].file}: resolution read from the file`)
    assert.ok(
      meta.includes(`${fixtures[i].seconds}s`),
      `${fixtures[i].file}: duration read from the file (${meta})`,
    )
    assert.ok(/(KB|MB|B)/.test(meta), `${fixtures[i].file}: size read from the file`)
    assert.match(meta, /\d{4}-\d{2}-\d{2}/, `${fixtures[i].file}: date read from the file`)
    assert.equal(
      await row.getByLabel(`Shot ${i + 1}`, { exact: true }).inputValue(),
      String(fixtures[i].shot),
    )
    assert.equal(
      await row.getByLabel(`Variant ${i + 1}`, { exact: true }).inputValue(),
      fixtures[i].variant,
    )
  }
  await page.setViewportSize({ width: 375, height: 667 })
  await section5.scrollIntoViewIfNeeded()
  await shot('editor-module5', '.module-section[data-module="5"]')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  await page.locator('[aria-label="Modules"]').waitFor({ state: 'attached' })
  await page.setViewportSize({ width: 375, height: 667 })
  await focusModule(page, 5)
  await page.evaluate(() =>
    document.querySelector('details.module-advanced')?.removeAttribute('open'),
  )
  await page.locator('.module-section[data-module="5"]').scrollIntoViewIfNeeded()
  await shot('view-module5', '.module-section[data-module="5"]')
  assert.ok(
    (await page.locator('.module-section[data-module="5"] .module-media-thumb').count()) >=
      fixtures.length,
    'module 5 standard view shows the uploaded recordings',
  )

  // ---- Module 7: relate each recording to a shot, no paths typed ----
  await focusModule(page, 7)
  const section7 = page.locator('.module-section[data-module="7"]')
  const rows7 = section7.locator('.module-mapping-row')
  await rows7.nth(fixtures.length - 1).waitFor()
  assert.equal(await rows7.count(), fixtures.length, 'one mapping row per recording from module 5')
  assert.equal(
    await rows7.nth(0).locator('.module-mapping-name').innerText(),
    '01A.mp4',
    'the mapping row names the recording file',
  )
  // Shot selects are seeded from module 5, and the options come from module 4's shots.
  assert.equal(await rows7.nth(0).getByLabel('Shot 1', { exact: true }).inputValue(), '1')
  assert.equal(await rows7.nth(2).getByLabel('Shot 3', { exact: true }).inputValue(), '2')
  const options = await rows7
    .nth(2)
    .getByLabel('Shot 3', { exact: true })
    .locator('option')
    .allTextContents()
  for (const number of ['1', '2', '3']) assert.ok(options.includes(number), `shot option ${number}`)
  // The producer picks/edits by hand where needed.
  await rows7.nth(1).getByLabel('Shot 2', { exact: true }).selectOption('2')
  await rows7.nth(0).getByLabel('Approved by 1', { exact: true }).fill('QA')
  await rows7.nth(1).getByLabel('Final name 2', { exact: true }).fill('toma-02-final.mp4')
  await page.setViewportSize({ width: 375, height: 667 })
  await section7.scrollIntoViewIfNeeded()
  await shot('editor-module7', '.module-section[data-module="7"]')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  await page.locator('[aria-label="Modules"]').waitFor({ state: 'attached' })

  // The mapping persisted and stays related: re-open module 7 after a reload.
  await focusModule(page, 7)
  const saved7 = section7.locator('.module-mapping-row')
  await saved7.nth(fixtures.length - 1).waitFor()
  assert.equal(await saved7.nth(1).getByLabel('Shot 2', { exact: true }).inputValue(), '2')
  assert.equal(await saved7.nth(0).getByLabel('Approved by 1', { exact: true }).inputValue(), 'QA')
  assert.equal(
    await saved7.nth(1).getByLabel('Final name 2', { exact: true }).inputValue(),
    'toma-02-final.mp4',
  )
  await page.setViewportSize({ width: 375, height: 667 })
  await page.evaluate(() =>
    document.querySelector('details.module-advanced')?.removeAttribute('open'),
  )
  await section7.scrollIntoViewIfNeeded()
  await shot('view-module7', '.module-section[data-module="7"]')
  assert.ok(
    (await section7.locator('.module-media-thumb').count()) >= fixtures.length,
    'module 7 standard view shows the related recordings',
  )

  assert.deepEqual(errors, [])
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        fixture: 'Disposable QA account only; recordings are ffmpeg test patterns.',
        results,
        uploaded: fixtures,
        mapping: { shot1: 2, approvedBy: 'QA', finalName: 'toma-02-final.mp4' },
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS recordings: module 5 uploads several videos at once with size/resolution/duration/date read from the file and shot/variant proposed from the name; module 7 relates each one to a shot without typing paths; 375x667 captures written',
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
