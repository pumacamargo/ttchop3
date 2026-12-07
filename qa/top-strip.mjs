import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { productDocument, toFirestoreFields, productDocId } from '../extension/product-doc.js'

// Live check + 375x667 evidence for the channel page's top products strip: a
// horizontal row of the top products thumbnails, its title, the random order, the
// horizontal scroll when they do not fit and its absence when nothing is marked.
//
// It runs on its own disposable account and channel, created and deleted here.
// Credentials stay in process memory; nothing touches a real channel.
const directory = process.env.QA_STRIP_DIR || '/root/.cache/ttchop3-top-strip'
const base = process.env.QA_URL || 'https://ttchop3.web.app'

if (import.meta.url === `file://${process.argv[1]}`) {
  const apiKey = readFileSync(
    new URL('../extension/firebase-config.js', import.meta.url),
    'utf8',
  ).match(/apiKey: *['"]([^'"]+)['"]/)?.[1]
  if (!apiKey) throw new Error('extension/firebase-config.js has no apiKey')
  const root = 'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'
  const email = `ttchop3-qa-${randomUUID()}@example.com`
  const password = `Qa-${randomUUID()}!`
  const channelId = `qa-strip-${randomUUID().slice(0, 8)}`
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
  const uid = account.localId
  const auth = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${account.idToken}`,
  }
  // Five marked as top so the row cannot fit in a 375px screen and must scroll;
  // one left out to prove only the marked products reach the strip.
  const inputs = [
    { name: 'QA top 1', top: true, topOrder: 0 },
    { name: 'QA top 2', top: true, topOrder: 1 },
    { name: 'QA top 3', top: true, topOrder: 2 },
    { name: 'QA top 4', top: true, topOrder: 3 },
    { name: 'QA top 5', top: true, topOrder: 4 },
    { name: 'QA hidden', top: false, topOrder: 0 },
  ].map((entry, index) => ({
    ...entry,
    url: `https://www.tiktok.com/shop/pdp/172900000000000010${index + 1}`,
    price: `¥${2980 + index}`,
    image: `https://picsum.photos/seed/ttchop3-strip-${index + 1}/240/240`,
  }))
  const productId = (input) => productDocId(productDocument(input, { savedBy: email }))
  const write = async (input) => {
    const document = {
      ...productDocument(input, { savedBy: email }),
      top: input.top === true,
      topOrder: input.topOrder || 0,
    }
    const response = await fetch(
      `${root}/users/${uid}/channels/${channelId}/products/${productId(input)}`,
      {
        method: 'PATCH',
        headers: auth,
        body: JSON.stringify({ fields: toFirestoreFields(document) }),
      },
    )
    if (!response.ok) throw new Error(`Could not write ${input.name} (${response.status})`)
  }

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext()
  const page = await context.newPage()
  await mkdir(directory, { recursive: true })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  const readStrip = () =>
    page.evaluate(() => {
      const strip = document.querySelector('.top-strip')
      const row = document.querySelector('.top-strip-row')
      const heading = document.querySelector('.page-heading')
      const form = document.querySelector('.publication-tools')
      return {
        present: Boolean(strip),
        title: document.querySelector('.top-strip-title')?.textContent?.trim() || '',
        items: [...document.querySelectorAll('.top-strip-item')].map(
          (item) => item.getAttribute('aria-label') || '',
        ),
        thumbs: document.querySelectorAll('.top-strip-thumb').length,
        loaded: [...document.querySelectorAll('img.top-strip-thumb')].filter(
          (image) => image.naturalWidth > 0,
        ).length,
        scrollable: Boolean(row) && row.scrollWidth > row.clientWidth + 1,
        stripTop: strip?.getBoundingClientRect().top ?? null,
        stripBottom: strip?.getBoundingClientRect().bottom ?? null,
        headingBottom: heading?.getBoundingClientRect().bottom ?? null,
        formTop: form?.getBoundingClientRect().top ?? null,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      }
    })

  try {
    await page.goto(base)
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()

    const created = await fetch(`${root}/users/${uid}/channels/${channelId}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({
        fields: {
          name: { stringValue: 'QA top strip channel' },
          platform: { stringValue: 'tiktok' },
          identity: { mapValue: { fields: {} } },
        },
      }),
    })
    if (!created.ok) throw new Error(`Could not create the QA channel (${created.status})`)
    for (const input of inputs) await write(input)

    // The channel page: the strip sits below the header and above the form. The
    // sign-in needs the desktop layout, so the 375x667 viewport starts here.
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto(`${base}/channel/${channelId}`)
    await page.locator('.top-strip').waitFor()
    await page.waitForFunction(
      () => [...document.querySelectorAll('img.top-strip-thumb')].some((i) => i.naturalWidth > 0),
      null,
      { timeout: 20000 },
    )
    const many = await readStrip()
    assert.equal(many.present, true, 'the strip renders when products are marked as top')
    assert.equal(many.title, 'Top products', 'the strip carries its title')
    assert.equal(many.thumbs, 5, 'only the top products reach the strip')
    assert.ok(many.loaded > 0, 'the thumbnails really load')
    assert.ok(
      many.stripTop >= many.headingBottom - 1 && many.stripBottom <= many.formTop + 1,
      `the strip is below the header and above the publication form (${JSON.stringify(many)})`,
    )
    assert.equal(many.scrollable, true, 'the row scrolls when the products do not fit')
    assert.equal(many.pageOverflow, false, 'the strip never overflows the page')
    await page.screenshot({ path: `${directory}/top-strip-many-375x667.png` })
    await page.locator('.top-strip-row').evaluate((row) => row.scrollTo({ left: row.scrollWidth }))
    await page.waitForTimeout(150)
    await page.screenshot({ path: `${directory}/top-strip-many-scrolled-375x667.png` })

    // The order is random: a handful of visits must not always match.
    const orders = new Set()
    for (let i = 0; i < 6; i += 1) {
      await page.reload()
      await page.locator('.top-strip').waitFor()
      orders.add((await readStrip()).items.join('|'))
    }
    assert.ok(orders.size >= 2, `the order is random across visits (${[...orders].join(' / ')})`)

    // One top product left: the row still shows, now without a scroll.
    for (const input of inputs.slice(0, 5))
      await write({ ...input, top: input.name === 'QA top 1' })
    await page.reload()
    await page.locator('.top-strip').waitFor()
    const single = await readStrip()
    assert.equal(single.thumbs, 1, 'a single top product shows a single thumbnail')
    assert.equal(single.scrollable, false, 'a single thumbnail does not scroll')
    assert.deepEqual(single.items, ['QA top 1'])
    await page.screenshot({ path: `${directory}/top-strip-single-375x667.png` })

    // Nothing marked: the strip disappears instead of showing an empty box. Wait
    // for the channel page to really paint (its form), not for a timeout, so a
    // still-loading page cannot fake the absence.
    for (const input of inputs) await write({ ...input, top: false })
    await page.reload()
    await page.locator('.publication-tools').first().waitFor()
    await page.waitForTimeout(300)
    const empty = await readStrip()
    assert.equal(empty.present, false, 'no top products means no strip')
    assert.ok(empty.formTop !== null, 'the channel page is painted when we check')
    await page.screenshot({ path: `${directory}/top-strip-empty-375x667.png` })

    assert.deepEqual(errors, [])
    console.log('PASS live top strip: title, thumbnails only, random order, horizontal scroll,')
    console.log('hidden when empty, below the header and above the publication form at 375x667')
    console.log(`Evidence: ${directory}`)
  } finally {
    try {
      try {
        const headers = { Authorization: `Bearer ${account.idToken}` }
        const list = await fetch(`${root}/users/${uid}/channels`, { headers }).then((response) =>
          response.ok ? response.json() : { documents: [] },
        )
        for (const document of list.documents || []) {
          const name = document.name.split('/documents/')[1]
          const products = await fetch(`${root}/${name}/products`, { headers }).then((response) =>
            response.ok ? response.json() : { documents: [] },
          )
          for (const product of products.documents || [])
            await fetch(`${root}/${product.name.split('/documents/')[1]}`, {
              method: 'DELETE',
              headers,
            })
          await fetch(`${root}/${name}`, { method: 'DELETE', headers })
        }
      } catch (error) {
        console.error('Channel cleanup skipped:', error.message)
      }
      await fetch(`${root}/users/${uid}`, {
        method: 'DELETE',
        headers: auth,
      })
      const identityToolkit = (path) =>
        `https://identitytoolkit.googleapis.com/v1/accounts:${path}?key=${apiKey}`
      const deleted = await fetch(identityToolkit('delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: account.idToken }),
      })
      const gone = await fetch(identityToolkit('lookup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: account.idToken }),
      }).then(async (response) => (response.ok ? !(await response.json()).users?.length : true))
      assert.equal(deleted.ok && gone, true, 'the disposable account is gone')
      console.log('PASS cleanup: disposable channel and Firebase Auth user deleted')
    } finally {
      await browser.close()
    }
  }
}
