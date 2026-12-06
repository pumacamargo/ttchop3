import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { currentChannelId, deleteAllChannels } from './session.mjs'

const directory = process.env.QA_PRODUCTS_DIR || '/root/.cache/ttchop3-products'
const base = process.env.QA_URL || 'https://ttchop3.web.app'

// Live check of the channel's `Products` screen: add two products, mark both as
// top, reorder and rotate them, reload to prove the order persisted, then write,
// edit and delete a video idea. It runs in its own 375x667 page (same context, so
// the session is shared) to keep the main QA flow's viewport untouched; that page
// also yields the 375x667 screenshot.
//
// Every save is awaited twice: on this page's own "Saved" notice (never on the
// main QA page) and on the DOM effect the Firestore snapshot produces, which is
// what proves the write really landed.
export async function verifyProducts(page) {
  await mkdir(directory, { recursive: true })
  const channel = currentChannelId(page)
  const origin = new URL(page.url()).origin
  const view = await page.context().newPage()
  const names = ['QA product alpha', 'QA product beta']
  async function saved() {
    await view.waitForFunction(
      () =>
        document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        Boolean(document.querySelector('main > [role="alert"]')),
      null,
      { timeout: 20000 },
    )
    const alerts = await view.locator('main > [role="alert"]').allTextContents()
    if (alerts.length) throw new Error(`Products save failed: ${alerts.join('; ')}`)
  }
  try {
    await view.setViewportSize({ width: 375, height: 667 })
    await view.goto(`${origin}/channel/${channel}/products`)
    // The heading carries the product count, so the section (not the heading
    // text) is the stable anchor for this screen.
    const section = view.locator('section#products')
    await section.waitFor()

    // The section starts empty: the products come from the extension or this form.
    assert.equal(await section.locator('.product-card').count(), 0, 'products start empty')
    await section.getByRole('button', { name: 'Add product', exact: true }).click()
    const form = section.locator('.product-form')
    await form.waitFor()
    for (const [index, name] of names.entries()) {
      await form
        .getByLabel('Product URL', { exact: true })
        .fill(`https://www.tiktok.com/shop/pdp/172900000000000000${index + 1}`)
      await form.getByLabel('Product name', { exact: true }).fill(name)
      await form.getByLabel('Price', { exact: true }).fill(`¥${2980 + index}`)
      await form.getByRole('button', { name: 'Save product', exact: true }).click()
      await saved()
      await view.waitForFunction(
        (count) => document.querySelectorAll('.product-card').length === count,
        index + 1,
      )
    }
    const alpha = section.locator('.product-card', { hasText: names[0] })
    const beta = section.locator('.product-card', { hasText: names[1] })
    assert.equal(await alpha.locator('.product-price').innerText(), '¥2980')

    // Mark both as top; the top list follows the order they were marked in.
    for (const [index, card] of [alpha, beta].entries()) {
      await card.getByRole('button', { name: 'Mark as top', exact: true }).click()
      await saved()
      await view.waitForFunction(
        (count) => document.querySelectorAll('.top-entry').length === count,
        index + 1,
      )
    }
    const order = () => section.locator('.top-entry .top-name').allInnerTexts()
    assert.deepEqual(await order(), names, 'top list keeps the mark order')

    // Rotate the focus: the first one goes to the end, nothing is deleted.
    await section.getByRole('button', { name: 'Rotate focus', exact: true }).click()
    await saved()
    await view.waitForFunction(
      (first) => document.querySelector('.top-entry .top-name')?.textContent !== first,
      names[0],
    )
    assert.deepEqual(await order(), [names[1], names[0]], 'rotate moves the focus on')
    assert.equal(await section.locator('.product-card').count(), 2, 'rotate deletes nothing')

    // Move it back up with the explicit order control.
    await section
      .locator('.top-entry')
      .nth(1)
      .getByRole('button', { name: `Move up: ${names[0]}` })
      .click()
    await saved()
    await view.waitForFunction(
      (first) => document.querySelector('.top-entry .top-name')?.textContent === first,
      names[0],
    )
    assert.deepEqual(await order(), names, 'move up restores the order')

    // The order is stored: it survives a reload.
    await view.reload()
    await section.waitFor()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 2)
    assert.deepEqual(await order(), names, 'top order persisted')

    // A video idea: write it, read it back with its date, edit it, delete it.
    const ideas = alpha.locator('.ideas')
    await ideas.getByRole('button', { name: 'Video ideas' }).click()
    const panel = ideas.locator('.ideas-panel')
    await panel.waitFor()
    assert.equal(await panel.locator('.idea-entry').count(), 0)
    const addForm = panel.locator(':scope > form.idea-form')
    await addForm.getByLabel('New idea', { exact: true }).fill('Tres tomas, hook con el precio')
    await addForm.getByRole('button', { name: 'Save idea', exact: true }).click()
    await saved()
    await panel.locator('.idea-entry').waitFor()
    assert.equal(await panel.locator('.idea-text').innerText(), 'Tres tomas, hook con el precio')
    assert.ok((await panel.locator('.idea-at').innerText()).length > 0, 'idea keeps its date')

    // 375x667 evidence with the top list and the open idea, no horizontal overflow.
    assert.equal(
      await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'products must not overflow at 375px',
    )
    await section.evaluate((element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 12)
    })
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-375x667.png` })
    // Second evidence: the product card with its ideas panel open.
    await alpha.scrollIntoViewIfNeeded()
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-ideas-375x667.png` })

    const entry = panel.locator('.idea-entry').first()
    await entry.getByRole('button', { name: /^Edit:/ }).click()
    const editForm = entry.locator('form.idea-form')
    await editForm.getByLabel('New idea', { exact: true }).fill('Cinco tomas, hook con el precio')
    await editForm.getByRole('button', { name: 'Save change', exact: true }).click()
    await saved()
    await view.waitForFunction(
      () => document.querySelector('.idea-text')?.textContent === 'Cinco tomas, hook con el precio',
    )
    assert.equal(await panel.locator('.idea-entry').count(), 1, 'editing keeps one idea')

    await entry.getByRole('button', { name: /^Delete:/ }).click()
    await saved()
    await view.waitForFunction(() => document.querySelectorAll('.idea-entry').length === 0)
    assert.equal(await panel.locator('.idea-entry').count(), 0, 'the idea is gone')
    // Editing and deleting an idea never touched the product itself.
    assert.equal(await alpha.locator('h3').innerText(), names[0])
    assert.equal(await alpha.locator('.product-price').innerText(), '¥2980')

    // And a product can be taken out of the top list without being deleted.
    await beta.getByRole('button', { name: 'Remove from top', exact: true }).click()
    await saved()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 1)
    assert.equal(await section.locator('.product-card').count(), 2, 'unmarking deletes nothing')
    assert.deepEqual(await order(), [names[0]], 'the remaining top product is the focused one')
  } finally {
    await view.close()
  }
  console.log(
    'PASS live products: two products, top marks, reorder, rotate, persisted order after reload, idea write/edit/delete, 375x667 no overflow',
  )
}

// `node qa/products.mjs` runs the same check on its own: it creates a disposable
// account and channel, then deletes both. Credentials stay in memory only.
if (import.meta.url === `file://${process.argv[1]}`) {
  const apiKey = readFileSync(
    new URL('../extension/firebase-config.js', import.meta.url),
    'utf8',
  ).match(/apiKey: '([^']+)'/)?.[1]
  if (!apiKey) throw new Error('extension/firebase-config.js has no apiKey')
  const documents =
    'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'
  const email = `ttchop3-qa-${randomUUID()}@example.com`
  const password = `Qa-${randomUUID()}!`
  const channelId = `qa-products-${randomUUID().slice(0, 8)}`
  const account = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  ).then(async (response) => {
    if (!response.ok) throw new Error(`Could not create the QA account (${response.status})`)
    return await response.json()
  })
  const identityToolkit = (path) =>
    `https://identitytoolkit.googleapis.com/v1/accounts:${path}?key=${apiKey}`
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto(base)
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
    const session = { uid: account.localId, idToken: account.idToken }
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.idToken}`,
    }
    const created = await fetch(`${documents}/users/${session.uid}/channels/${channelId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        fields: {
          name: { stringValue: 'QA products channel' },
          platform: { stringValue: 'tiktok' },
          identity: { mapValue: { fields: {} } },
        },
      }),
    })
    if (!created.ok) throw new Error(`Could not create the QA channel (${created.status})`)
    await page.goto(`${base}/channel/${channelId}/products`)
    await verifyProducts(page)
    assert.deepEqual(errors, [])
  } finally {
    try {
      try {
        await deleteAllChannels(page)
      } catch (error) {
        console.error('Channel cleanup skipped:', error.message)
      }
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${account.idToken}`,
      }
      // The Identity Toolkit endpoints take the ID token in the body: sending it
      // as an Authorization header makes them treat the call as an admin one.
      const publicHeaders = { 'Content-Type': 'application/json' }
      await fetch(`${documents}/users/${account.localId}`, { method: 'DELETE', headers })
      const deleted = await fetch(identityToolkit('delete'), {
        method: 'POST',
        headers: publicHeaders,
        body: JSON.stringify({ idToken: account.idToken }),
      })
      const gone = await fetch(identityToolkit('lookup'), {
        method: 'POST',
        headers: publicHeaders,
        body: JSON.stringify({ idToken: account.idToken }),
      }).then(async (response) => (response.ok ? !(await response.json()).users?.length : true))
      assert.equal(deleted.ok && gone, true, 'the disposable account is gone')
      console.log('PASS cleanup: disposable channel and Firebase Auth user deleted')
    } finally {
      await browser.close()
    }
  }
}
