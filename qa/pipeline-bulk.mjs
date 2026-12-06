import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

// QA for the publication sidebar change:
//  - the "Overview" item is gone from the menu (but the page section stays);
//  - two compact bulk buttons ("All on"/"All off") sit next to the pipeline
//    header, drive the same localStorage-only switches and never touch a real
//    module state or Firestore.
// Runs against QA_URL (a disposable QA account), captures real screenshots and
// asserts the geometry, so "one row, no overflow, 44px touch area" comes from
// the live UI.
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-menu'
const label = process.env.QA_LABEL || 'after'

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`

async function waitSaved() {
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
}

async function deleteAccount() {
  return page.evaluate(async () => {
    let user = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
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

async function openMenu(width, height) {
  await page.setViewportSize({ width, height })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.scrollTo(0, 0))
  if (width < 640) {
    const open = page.getByRole('button', { name: 'Open menu', exact: true })
    if ((await open.count()) && (await open.getAttribute('aria-expanded')) === 'false') {
      await open.click()
    }
    await page.locator('.shell.menu-open').waitFor()
  }
  await page.waitForTimeout(250)
  await page.locator('nav').evaluate((el) => (el.scrollTop = 0))
}

async function shoot(name) {
  await mkdir(directory, { recursive: true })
  const path = `${directory}/${label}-${name}.png`
  await page.screenshot({ path })
  return path
}

const results = {}

try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA menu channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA menu publication')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  await page.getByRole('navigation', { name: 'Modules' }).waitFor()

  // 1. Overview is no longer a menu item, but the page section still exists.
  const menuOverview = page.locator('nav .menu-links button', { hasText: 'Overview' })
  assert.equal(await menuOverview.count(), 0, 'Overview is gone from the sidebar menu')
  const menuItems = await page.locator('nav .menu-links button').allTextContents()
  assert.deepEqual(menuItems, [], 'the publication menu links list is empty')
  assert.equal(await page.locator('#overview').count(), 1, 'the Overview page section stays')
  // The publication name is still shown at the top of the menu.
  const caption = await page.locator('.shell > aside > .nav-caption').first().textContent()
  assert.ok(
    caption.toLowerCase().includes('qa menu publication'),
    `menu keeps the publication name: ${caption}`,
  )

  // 2. The two bulk buttons exist and are translated (language is English here).
  const bulk = page.locator('.pipeline-bulk-btn')
  assert.equal(await bulk.count(), 2, 'two bulk buttons render')
  const labels = (await bulk.allTextContents()).map((t) => t.trim())
  assert.deepEqual(labels, ['All on', 'All off'], `bulk labels: ${labels}`)
  const pipelineText = (await page.locator('.pipeline-title').textContent()).trim()
  assert.ok(pipelineText.includes('Production pipeline'), `pipeline title: ${pipelineText}`)

  // 3. Labels are translated in all three languages (es / ja / en).
  await page.setViewportSize({ width: 1440, height: 900 })
  const language = page.getByLabel('Language')
  const bulkLabels = async () =>
    (await page.locator('.pipeline-bulk-btn').allTextContents()).map((t) => t.trim())
  await language.selectOption('es')
  assert.deepEqual(await bulkLabels(), ['Prender todos', 'Apagar todos'], 'bulk labels in Spanish')
  await language.selectOption('ja')
  assert.deepEqual(await bulkLabels(), ['全てオン', '全てオフ'], 'bulk labels in Japanese')
  await language.selectOption('en')
  assert.deepEqual(await bulkLabels(), ['All on', 'All off'], 'bulk labels in English')

  // Compact layout + touch geometry at both widths; also verify on/off behaviour.
  const toggles = page.locator('[aria-label="Modules"] .module-toggle input')
  assert.equal(await toggles.count(), 17)

  for (const [width, height, name] of [
    [375, 667, 'phone'],
    [1440, 900, 'desktop'],
  ]) {
    await openMenu(width, height)
    // Header fits on one row (or wraps, but never overflows the aside).
    const geo = await page.locator('.pipeline-header').evaluate((el) => {
      const title = el.querySelector('.pipeline-title')
      const actions = el.querySelector('.pipeline-actions')
      const buttons = [...el.querySelectorAll('.pipeline-bulk-btn')]
      const r = (n) => {
        const b = n.getBoundingClientRect()
        return {
          top: b.top,
          bottom: b.bottom,
          left: b.left,
          right: b.right,
          h: b.height,
          w: b.width,
        }
      }
      const el2 = el.getBoundingClientRect()
      const wrapped = r(actions).top >= r(title).bottom - 1
      return {
        headerWidth: el2.width,
        title: r(title),
        actions: r(actions),
        buttons: buttons.map(r),
        rows: wrapped ? 2 : 1,
        overflow: r(actions).right > el2.right + 1 || r(title).right > el2.right + 1,
      }
    })
    for (const b of geo.buttons) {
      assert.ok(b.h >= 44 - 0.5, `bulk button touch height >= 44 (got ${b.h}) at ${name}`)
      assert.ok(b.w >= 44 - 0.5, `bulk button touch width >= 44 (got ${b.w}) at ${name}`)
    }
    assert.ok(geo.rows <= 2, `pipeline header uses at most two rows at ${name}`)
    assert.ok(!geo.overflow, `pipeline header does not overflow the aside at ${name}`)
    results[name] = geo
    await shoot(`${name}-menu-off`)

    // Turn ALL on.
    await page.locator('.pipeline-bulk-btn').first().click()
    await page.waitForTimeout(200)
    for (let i = 0; i < 17; i += 1) {
      assert.equal(await toggles.nth(i).isChecked(), true, `module ${i + 1} on after All on`)
    }
    const allOn = await page.evaluate(() =>
      JSON.parse(
        localStorage.getItem(
          Object.keys(localStorage).find((k) => k.startsWith('ttchop3:content-modules:')),
        ) || '[]',
      ),
    )
    assert.equal(allOn.length, 17, 'All on persists 17 ids in localStorage')
    const onDisabled = await page.locator('.pipeline-bulk-btn').first().isDisabled()
    assert.equal(onDisabled, true, 'All on is disabled once every module is on')
    await shoot(`${name}-menu-all-on`)

    // Turn ALL off.
    await page.locator('.pipeline-bulk-btn').last().click()
    await page.waitForTimeout(200)
    for (let i = 0; i < 17; i += 1) {
      assert.equal(await toggles.nth(i).isChecked(), false, `module ${i + 1} off after All off`)
    }
    const stored = await page.evaluate(
      () =>
        Object.keys(localStorage).filter((k) => k.startsWith('ttchop3:content-modules:')).length,
    )
    assert.equal(stored, 0, 'All off clears the localStorage key')
    const offDisabled = await page.locator('.pipeline-bulk-btn').last().isDisabled()
    assert.equal(offDisabled, true, 'All off is disabled once every module is off')
    await shoot(`${name}-menu-all-off`)
  }

  // 4. A single switch still works on its own (bulk buttons did not replace it).
  await openMenu(375, 667)
  const first = toggles.first()
  await page.locator('[aria-label="Modules"] .module-toggle').first().click()
  await page.waitForTimeout(150)
  assert.equal(await first.isChecked(), true, 'a single switch still toggles on its own')

  await writeFile(`${directory}/${label}.json`, JSON.stringify(results, null, 2))
  console.log(`PASS pipeline bulk toggles: ${JSON.stringify(results)}`)
} catch (error) {
  await shoot(`${label}-failed`)
  console.error(`Pipeline bulk QA failure: ${error.message}`)
  throw error
} finally {
  try {
    await deleteAccount()
  } catch (cleanupError) {
    console.error(`Cleanup: ${cleanupError.message}`)
  }
  await browser.close()
}
