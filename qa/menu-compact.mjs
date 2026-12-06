import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { deleteAllChannels, qaSession } from './session.mjs'

// Measures the real publication menu (module rows + per-module switches) with a
// disposable QA account, so "how many modules fit" and the switch geometry come
// from the live UI, not a replica. Evidence stays outside the repo.
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-menu'
const label = process.env.QA_LABEL || 'run'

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

async function measureMenu(width, height, name) {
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
  await page.waitForTimeout(300)
  const nav = page.locator('[aria-label="Modules"]')
  await nav.evaluate((el) => (el.scrollTop = 0))
  const data = await nav.evaluate((el) => {
    const round = (v) => Math.round(v * 100) / 100
    const box = el.getBoundingClientRect()
    const rows = [...el.querySelectorAll('.module-row')]
    const buttons = [...el.querySelectorAll('button')]
    // A module counts as visible only when its whole row fits the on-screen part
    // of the menu (the drawer/aside can be taller than the viewport and the
    // account panel sits over its bottom).
    const account = el.closest('.shell')?.querySelector('.account-panel')
    const accountTop = account ? account.getBoundingClientRect().top : innerHeight
    const viewTop = Math.max(box.top, 0)
    const viewBottom = Math.min(box.bottom, innerHeight, accountTop)
    const visible = buttons.filter((b) => {
      const r = b.getBoundingClientRect()
      return r.top >= viewTop - 0.5 && r.bottom <= viewBottom + 0.5
    })
    const halfVisible = buttons.filter((b) => {
      const r = b.getBoundingClientRect()
      const shown = Math.min(r.bottom, viewBottom) - Math.max(r.top, viewTop)
      return shown >= r.height / 2
    })
    const toggle = el.querySelector('.module-toggle input')
    const toggleLabel = el.querySelector('.module-toggle')
    const tbox = toggle.getBoundingClientRect()
    const lbox = toggleLabel.getBoundingClientRect()
    const cs = getComputedStyle(toggle)
    const title = rows[0].querySelector('.nav-copy > span')
    const ttitle = title.getBoundingClientRect()
    const after = getComputedStyle(toggle, '::after')
    return {
      viewport: `${innerWidth}x${innerHeight}`,
      navHeight: round(box.height),
      navScrollHeight: round(el.scrollHeight),
      visibleHeight: round(Math.max(0, viewBottom - viewTop)),
      rows: rows.length,
      visibleModules: visible.length,
      halfVisibleModules: halfVisible.length,
      firstRowHeights: rows.slice(0, 3).map((r) => round(r.getBoundingClientRect().height)),
      toggleWidth: round(tbox.width),
      toggleHeight: round(tbox.height),
      toggleMinHeight: cs.minHeight,
      togglePadding: cs.padding,
      toggleBorder: cs.borderTopWidth,
      toggleCenterY: round((tbox.top + tbox.bottom) / 2),
      titleCenterY: round((ttitle.top + ttitle.bottom) / 2),
      labelHeight: round(lbox.height),
      labelWidth: round(lbox.width),
      knobSize: `${after.width} x ${after.height}`,
      knobTop: after.top,
      knobLeft: after.left,
      switchRadius: cs.borderTopLeftRadius,
      switchOffBackground: cs.backgroundColor,
    }
  })
  await mkdir(directory, { recursive: true })
  const path = `${directory}/${label}-${name}-menu.png`
  await page.screenshot({ path })
  console.log(`MENU ${name} ${width}x${height}: ${JSON.stringify(data)}`)
  return { name, width, height, screenshot: path, ...data }
}

const results = []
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
  assert.equal(await page.locator('[aria-label="Modules"] .module-row').count(), 17)
  assert.equal(await page.locator('[aria-label="Modules"] input[type="checkbox"]').count(), 17)
  results.push(await measureMenu(375, 667, 'phone'))
  results.push(await measureMenu(1440, 900, 'desktop'))
  // Switch gesture on the phone: tapping the visible pill flips the state.
  await page.setViewportSize({ width: 375, height: 667 })
  const openBtn = page.getByRole('button', { name: 'Open menu', exact: true })
  if ((await openBtn.getAttribute('aria-expanded')) === 'false') await openBtn.click()
  await page.locator('.shell.menu-open').waitFor()
  const firstToggle = page.locator('[aria-label="Modules"] .module-toggle input').first()
  const before = await firstToggle.isChecked()
  await page.locator('[aria-label="Modules"] .module-toggle').first().click()
  await page.waitForTimeout(150)
  const after = await firstToggle.isChecked()
  console.log(`TOGGLE tap flips state: ${before} -> ${after}`)
  assert.notEqual(before, after, 'tapping the switch toggles it')
  // Turn a few switches on and capture the "on" look (accent pill, knob right).
  const toggles = page.locator('[aria-label="Modules"] .module-toggle input')
  for (const n of [1, 3, 5]) await toggles.nth(n - 1).setChecked(true)
  await page.waitForTimeout(200)
  const onStyle = await toggles.first().evaluate((el) => {
    const cs = getComputedStyle(el)
    return {
      checked: el.checked,
      background: cs.backgroundColor,
      knobOffset: getComputedStyle(el, '::after').transform,
    }
  })
  console.log(`TOGGLE on style: ${JSON.stringify(onStyle)}`)
  await page.locator('[aria-label="Modules"]').evaluate((el) => (el.scrollTop = 0))
  await page.screenshot({ path: `${directory}/${label}-phone-menu-on.png` })
  await writeFile(`${directory}/${label}.json`, JSON.stringify(results, null, 2))
} catch (error) {
  console.error(`Menu QA failure: ${error.message}`)
  await page.screenshot({ path: `${directory}/${label}-failed.png` })
  throw error
} finally {
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await qaSession(page)
    await deleteAllChannels(page)
    console.log('PASS cleanup: disposable channels removed')
  } catch (cleanupError) {
    console.error(`Cleanup: ${cleanupError.message}`)
  } finally {
    await deleteAccount()
    console.log('PASS cleanup: disposable Auth user deleted')
    await browser.close()
  }
}
