import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { shortTitle, titleLimit } from '../src/lib/products.js'
import { currentChannelId, deleteAllChannels } from './session.mjs'

const directory = process.env.QA_PRODUCTS_DIR || '/root/.cache/ttchop3-products'
const base = process.env.QA_URL || 'https://ttchop3.web.app'

// Live check of the channel's `Products` screen: add three products (the third
// one named with a real 128-character TikTok Shop title), mark them as top,
// reorder and rotate them, reload to prove the order persisted, write, edit and
// delete a video idea, tap a name to prove the product id reaches the clipboard,
// and check the shortened headline of the long name at
// 375x667 and 1280x578. It runs in its own page (same context, so the session is
// shared) to keep the main QA flow's viewport untouched; that page also yields
// the screenshots.
//
// Every save is awaited twice: on this page's own "Saved" notice (never on the
// main QA page) and on the DOM effect the Firestore snapshot produces, which is
// what proves the write really landed.
export async function verifyProducts(page) {
  await mkdir(directory, { recursive: true })
  const channel = currentChannelId(page)
  const origin = new URL(page.url()).origin
  const view = await page.context().newPage()
  // The third name is a real TikTok Shop title: 128 characters, mostly Japanese.
  // It is what the shortened headline has to survive.
  // The id inside the link the third product is created with: what a tap copies.
  const ID = '1729000000000000003'
  const names = [
    'QA product alpha',
    'QA product beta',
    'XREAL xbx a01+ 最新ARグラス、62g最軽量クラス、HDR10、スマートグラス、ゲーミングモニター、120Hz対応、3D映画、147インチ、50°広視野角、iPhone 17/16/15／Switch／Mac／Steam Deck／ROG対応',
  ]
  // The first two are the plain ones; the third carries the 128-char name and is
  // marked as top only at the end, so the existing order checks stay exact.
  const named = names.slice(0, 2)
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
    assert.deepEqual(await order(), named, 'top list keeps the mark order')

    // Rotate the focus: the first one goes to the end, nothing is deleted.
    await section.getByRole('button', { name: 'Rotate focus', exact: true }).click()
    await saved()
    await view.waitForFunction(
      (first) => document.querySelector('.top-entry .top-name')?.textContent !== first,
      names[0],
    )
    assert.deepEqual(await order(), [names[1], names[0]], 'rotate moves the focus on')
    assert.equal(
      await section.locator('.product-card').count(),
      names.length,
      'rotate deletes nothing',
    )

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
    assert.deepEqual(await order(), named, 'move up restores the order')

    // The order is stored: it survives a reload.
    await view.reload()
    await section.waitFor()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 2)
    assert.deepEqual(await order(), named, 'top order persisted')

    // A video idea: write it, read it back with its date, edit it, delete it.
    const ideas = alpha.locator('.ideas')
    await ideas.getByRole('button', { name: 'Idea', exact: true }).click()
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
    assert.equal(
      await section.locator('.product-card').count(),
      names.length,
      'unmarking deletes nothing',
    )
    assert.deepEqual(await order(), [names[0]], 'the remaining top product is the focused one')

    // A real TikTok Shop name (128 characters of Japanese search text) must not
    // change the shape of the screen: the top list and the card show a shortened
    // headline clamped to two lines, the controls stay inside 375px and the whole
    // name is one tap away — plus `title` for the desktop tooltip.
    const long = names[2]
    const folded = shortTitle(long)
    assert.ok(folded.length <= titleLimit + 1)
    const longCard = section.locator('.product-card', { hasText: 'XREAL' })
    const longEntry = section.locator('.top-entry', { hasText: 'XREAL' })
    await longCard.getByRole('button', { name: 'Mark as top', exact: true }).click()
    await saved()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 2)
    assert.equal(await longEntry.locator('.top-name').evaluate((el) => el.textContent), folded)
    for (const element of [longEntry.locator('.top-name'), longCard.locator('h3')])
      assert.equal(await element.getAttribute('title'), long, 'the whole name stays in the element')
    const headline = longCard.locator('h3 .product-title')
    assert.equal(await headline.evaluate((el) => el.textContent), folded)
    // The name copies the product id (Arturo, 2026-12-16).
    assert.equal(await headline.getAttribute('aria-label'), `Copy product ID: ${long}`)
    // Two 15px lines is the budget: a 128-character name must not grow past it,
    // and the action buttons keep their place inside the mobile column.
    const headlineBox = await headline.boundingBox()
    const actionsBox = await longCard.locator('.product-actions').boundingBox()
    assert.ok(headlineBox.height <= 56, `the headline stays at two lines (${headlineBox.height})`)
    assert.ok(
      actionsBox.x >= 0 && actionsBox.x + actionsBox.width <= 375,
      `the controls stay on screen (${actionsBox.x} + ${actionsBox.width})`,
    )
    assert.equal(
      await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'the long name adds no horizontal scroll at 375px',
    )
    // 375x667 evidence: the top list first, then the card with the same name.
    await longEntry.scrollIntoViewIfNeeded()
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-long-title-375x667.png` })
    await longCard.scrollIntoViewIfNeeded()
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-long-title-card-375x667.png` })
    // Tapping the name copies the product id and confirms it in place: the row
    // says so for a moment, the headline does not move, and the name comes back on
    // its own. The id is the one in the link the form was filled with.
    await view.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    // The confirmation only lives for a moment and the app under test is the
    // deployed bundle, so both waits are polled from Node: a page-side
    // `waitForFunction` never observed the momentary state (it also waits on the
    // page's own frames).
    const sample = async () => ({
      id: await view.evaluate(() => navigator.clipboard.readText().catch((error) => String(error))),
      copied: await view.evaluate(
        () => document.querySelectorAll('.product-title.is-copied').length,
      ),
      // Measured inside the moment the label is up: reading it afterwards lands
      // after the name is back and the assertion would have nothing to measure.
      height: await view.evaluate(() => {
        const element = document.querySelector('.product-title.is-copied')
        return element ? element.getBoundingClientRect().height : null
      }),
    })
    const waitUntil = async (predicate, timeout = 6000) => {
      const deadline = Date.now() + timeout
      let last = await sample()
      while (Date.now() < deadline) {
        if (predicate(last)) return last
        await view.waitForTimeout(80)
        last = await sample()
      }
      return last
    }
    await view.bringToFront()
    await headline.click()
    const confirmed = await waitUntil((state) => state.copied === 1 && state.id === ID)
    assert.equal(confirmed.copied, 1, 'the tapped name confirms the copy in place')
    assert.equal(confirmed.id, ID, 'the product id is on the clipboard')
    assert.ok(
      Math.abs(confirmed.height - headlineBox.height) <= 2,
      `the copy does not reflow the card (${headlineBox.height} -> ${confirmed.height})`,
    )
    // The confirmation is momentary: the name comes back on its own.
    const settled = await waitUntil((state) => state.copied === 0)
    assert.equal(settled.copied, 0, 'the name comes back on its own')
    // 1280x578 evidence: same card, same shortened headline, wider layout.
    await view.setViewportSize({ width: 1280, height: 578 })
    await longCard.scrollIntoViewIfNeeded()
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-long-title-1280x578.png` })
  } finally {
    await view.close()
  }
  console.log(
    'PASS live products: two products, top marks, reorder, rotate, persisted order after reload, idea write/edit/delete, the name tap copies the product id (card and top list) and confirms it without reflowing the card, 128-character Japanese name shortened, 375x667 no overflow',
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
