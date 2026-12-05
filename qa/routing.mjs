import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Disposable accounts only. Passwords/tokens stay in process memory, never logs/files.
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const { mkdir, writeFile } = await import('node:fs/promises')
const directory = process.env.QA_ROUTING_DIR || '/root/.cache/ttchop3-routing'
await mkdir(directory, { recursive: true })
const results = []
let cid = '',
  pid = ''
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

async function verifyPlace(targetPage, path) {
  await targetPage.locator('.shell').waitFor()
  await targetPage.waitForFunction((path) => location.pathname === path, path)
  const channel = path.startsWith('/channel/')
  const content = path.includes('/publication/')
  assert.equal(
    await targetPage
      .getByRole('navigation', { name: 'Modules', exact: true, includeHidden: true })
      .count(),
    content ? 1 : 0,
  )
  if (content) {
    await targetPage.locator('.module-editor').waitFor()
    assert.equal(
      await targetPage
        .getByRole('navigation', { name: 'Modules', exact: true, includeHidden: true })
        .getByRole('button', { includeHidden: true })
        .count(),
      17,
    )
    assert.equal(await targetPage.locator('main h1').innerText(), 'QA routing publication')
  } else {
    const navigation = targetPage.getByRole('navigation', {
      name: channel ? 'Channel navigation' : 'Dashboard navigation',
      exact: true,
      includeHidden: true,
    })
    const section = channel ? path.split('/')[3] || 'overview' : path.slice(1) || 'dashboard'
    const labels = {
      overview: 'Overview',
      dashboard: 'Dashboard',
      channels: 'Channels',
      publications: 'Publications',
      references: 'Reference accounts',
      identity: 'Identity',
      analytics: 'Analytics',
      products: 'Products',
      tasks: 'Tasks',
      settings: 'Settings',
    }
    const active = navigation.locator('button.active')
    assert.match(await active.textContent(), new RegExp(labels[section]))
    const soon = ['products', 'tasks', 'settings'].includes(section)
    if (soon) {
      assert.equal(await active.isDisabled(), true)
      await targetPage
        .getByRole('status')
        .filter({ hasText: 'This section is not available yet.' })
        .waitFor()
    }
    if (section === 'identity')
      assert.equal(await targetPage.locator('.identity-form input[type=file]').count(), 4)
    if (section === 'references')
      await targetPage.waitForFunction(() => document.querySelector('.reference-details')?.open)
  }
  await targetPage.evaluate(() => document.fonts.ready)
  await targetPage.waitForTimeout(100)
  assert.equal(
    await targetPage.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
  )
  assert.equal(new URL(targetPage.url()).pathname, path)
}
async function evidence(targetPage, label, expected) {
  await verifyPlace(targetPage, expected)
  const { width, height } = targetPage.viewportSize()
  const screenshot = `${directory}/${label}-${width}x${height}.png`
  await targetPage.screenshot({ path: screenshot })
  const entry = {
    label,
    width,
    height,
    url: targetPage.url(),
    screenshot,
    active: await targetPage.locator('nav button[aria-current=page]').allTextContents(),
    headings: await targetPage.locator('main h1, main h2').allTextContents(),
  }
  results.push(entry)
  await writeFile(`${directory}/urls.json`, JSON.stringify(results, null, 2))
  console.log(JSON.stringify({ label, width, height, url: targetPage.url(), screenshot }))
}
try {
  // Anonymous deep route survives registration (Auth never rewrites the URL).
  await page.goto(`${base}/channels`)
  await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  assert.equal(new URL(page.url()).pathname, '/channels')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await verifyPlace(page, '/channels')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('aside').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA routing channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  channelCreated = true
  cid = await page.getByRole('combobox', { name: 'Channel', exact: true }).inputValue()
  assert.ok(cid)
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA routing publication')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  await page.locator('.module-editor').waitFor()
  pid = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(pid)
  const channel = `/channel/${cid}`
  const content = `${channel}/publication/${pid}`
  const paths = [
    '/',
    '/channels',
    '/tasks',
    '/analytics',
    '/settings',
    channel,
    ...['publications', 'references', 'products', 'tasks', 'identity', 'settings'].map(
      (section) => `${channel}/${section}`,
    ),
    content,
  ]
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [1440, 900],
    [1280, 578],
  ]) {
    await page.setViewportSize({ width, height })
    for (const [index, path] of paths.entries()) {
      await page.goto(`${base}${path}`)
      await evidence(page, `route-${index}-before`, path)
      await page.reload()
      await evidence(page, `route-${index}-refresh`, path)
    }
  }
  // UI navigation must push history; Back/Forward must restore URL and view.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}${channel}`)
  await verifyPlace(page, channel)
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Reference accounts', exact: true })
    .click()
  await verifyPlace(page, `${channel}/references`)
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Identity', exact: true })
    .click()
  await verifyPlace(page, `${channel}/identity`)
  await page.goBack()
  await evidence(page, 'history-back', `${channel}/references`)
  await page.goForward()
  await evidence(page, 'history-forward', `${channel}/identity`)
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Overview', exact: true })
    .click()
  await page.locator('.publication-card').click()
  await verifyPlace(page, content)
  await page.goBack()
  await evidence(page, 'history-content-back', channel)
  await page.goForward()
  await evidence(page, 'history-content-forward', content)
  // Mobile drawer navigation closes cleanly and restores history too.
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(`${base}${channel}`)
  await verifyPlace(page, channel)
  await page.locator('.mobile-toolbar button').click()
  await page
    .getByRole('navigation', { name: 'Channel navigation', exact: true })
    .getByRole('button', { name: 'Reference accounts', exact: true })
    .click()
  assert.equal(await page.locator('.shell.menu-open').count(), 0)
  await page.goBack()
  await evidence(page, 'mobile-history-back', channel)
  await page.goForward()
  await evidence(page, 'mobile-history-forward', `${channel}/references`)
  const tab = await context.newPage()
  await tab.setViewportSize({ width: 390, height: 844 })
  await tab.goto(`${base}${content}`)
  await evidence(tab, 'new-tab-deep-link', content)
  await tab.close()
  const anonymous = await browser.newContext({ viewport: { width: 375, height: 667 } })
  const login = await anonymous.newPage()
  await login.goto(`${base}${content}`)
  await login.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  assert.equal(new URL(login.url()).pathname, content)
  await login.screenshot({ path: `${directory}/deep-link-login-375x667.png` })
  await login.getByLabel('Email', { exact: true }).fill(email)
  await login.getByLabel('Password', { exact: true }).fill(password)
  await login.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
  await evidence(login, 'deep-link-after-login', content)
  await anonymous.close()
  for (const path of [
    '/channel/qa-missing-channel',
    `${channel}/publication/qa-missing-publication`,
    '/unknown',
  ]) {
    await page.goto(`${base}${path}`)
    await page
      .getByRole('alert')
      .filter({ hasText: 'You have returned to the dashboard.' })
      .waitFor()
    await evidence(
      page,
      `invalid-${results.filter((r) => r.label.startsWith('invalid-')).length}`,
      '/',
    )
  }
  // Locale remains localStorage state even on a deep-link refresh.
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('es')
  await page.goto(`${base}${channel}/references`)
  await page.reload()
  await page.getByRole('heading', { name: 'Cuentas de referencia', exact: true }).waitFor()
  assert.equal(
    await page.getByRole('combobox', { name: 'Language', exact: true }).inputValue(),
    'es',
  )
  assert.equal(new URL(page.url()).pathname, `${channel}/references`)
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('en')
  // Delete an existing publication, then reopen its stale link.
  await page.goto(`${base}${content}`)
  await verifyPlace(page, content)
  page.on('dialog', (d) => d.accept())
  await page
    .locator('.content-overview')
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await waitSaved()
  await page.goto(`${base}${content}`)
  await page.getByRole('alert').filter({ hasText: 'no longer exists' }).waitFor()
  await evidence(page, 'deleted-publication', '/')
  await page.goto(`${base}${channel}`)
  await verifyPlace(page, channel)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.locator('aside').getByRole('button', { name: 'Delete', exact: true }).click()
  await waitSaved()
  channelCreated = false
  await page.goto(`${base}${channel}`)
  await page.getByRole('alert').filter({ hasText: 'no longer exists' }).waitFor()
  await evidence(page, 'deleted-channel', '/')
  assert.deepEqual(errors, [])
  console.log(
    `PASS routing: ${paths.length} routes refreshed at 4 viewports; UI/mobile history, new tab, login destination, invalid/deleted IDs, locale; ${results.length} URL/screenshot records`,
  )
} catch (error) {
  console.error('Routing QA failure:', error.message)
  await page.screenshot({ path: `${directory}/failure.png`, fullPage: true })
  throw error
} finally {
  try {
    if (channelCreated && cid) {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(`${base}/channel/${cid}`)
      await page.locator('.shell').waitFor()
      page.on('dialog', (d) => d.accept())
      await page.locator('aside').getByRole('button', { name: 'Delete', exact: true }).click()
      await waitSaved()
    }
    await page.goto(base)
    await page.locator('.shell').waitFor()
    assert.equal(await deleteAccount(), true, 'Disposable Auth user must be deleted')
    console.log(
      'PASS cleanup: routing QA channel/publication/profile/Auth user removed and verified',
    )
  } finally {
    await browser.close()
  }
}
