import assert from 'node:assert/strict'
import { mkdir, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'

const directory = process.env.QA_EXTENSION_DIR || '/root/.cache/ttchop3-extension'
const documents =
  'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'

// Live check of the Chrome extension in `extension/`: it is loaded unpacked in a
// real Chromium, signed in through its own popup, and used to save a product into
// a channel. The same run proves the REST write, the Firestore rules and the
// re-import behaviour (a second import refreshes the scraped fields and keeps the
// top mark and the ideas).
//
// It creates a disposable account and channel and deletes both at the end;
// credentials stay in memory. Run it with `node qa/extension.mjs`.
export async function verifyExtension() {
  await mkdir(directory, { recursive: true })
  const extensionPath = new URL('../extension', import.meta.url).pathname
  const apiKey = readFileSync(
    new URL('../extension/firebase-config.js', import.meta.url),
    'utf8',
  ).match(/apiKey: '([^']+)'/)?.[1]
  if (!apiKey) throw new Error('extension/firebase-config.js has no apiKey')
  const email = `ttchop3-qa-${randomUUID()}@example.com`
  const password = `Qa-${randomUUID()}!`
  const channelId = `qa-extension-${randomUUID().slice(0, 8)}`
  const profile = `${directory}/profile`
  const product = {
    url: 'https://www.tiktok.com/shop/pdp/1729000000000000001',
    name: 'Hamaca plegable',
    price: '¥3,200',
    image: 'https://example.com/hamaca.jpg',
  }
  await rm(profile, { recursive: true, force: true })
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
  const context = await chromium.launchPersistentContext(profile, {
    locale: 'en-US',
    channel: 'chromium',
    headless: true,
    args: [
      '--lang=en',
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--no-sandbox',
    ],
  })
  try {
    let [worker] = context.serviceWorkers()
    if (!worker) worker = await context.waitForEvent('serviceworker')
    const extensionId = new URL(worker.url()).host
    assert.ok(extensionId, 'the extension service worker is registered')

    // The popup is the only sign-in surface: email and password go in there.
    const popup = await context.newPage()
    await popup.goto(`chrome-extension://${extensionId}/popup.html`)
    await popup.locator('#loginView').waitFor()
    await popup.getByLabel('Email').fill(email)
    await popup.getByLabel('Password').fill(password)
    await popup.getByRole('button', { name: 'Sign in' }).click()
    await popup.locator('#loggedInView').waitFor({ timeout: 20000 })
    assert.equal(await popup.locator('#sessionEmail').innerText(), email)
    const stored = await popup.evaluate(async () =>
      JSON.stringify(await chrome.storage.local.get(null)),
    )
    assert.equal(stored.includes(password), false, 'the password is never stored')

    // No channel yet: the extension must not offer an empty picker.
    await popup.getByText("You don't have any channels in ttchop3 yet.").waitFor({ timeout: 20000 })

    const session = await popup.evaluate(async () => {
      const stored = await chrome.storage.local.get('ttchop3_auth')
      return stored.ttchop3_auth
    })
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.idToken}`,
    }
    const channelUrl = `${documents}/users/${session.uid}/channels/${channelId}`
    const created = await fetch(channelUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        fields: {
          name: { stringValue: 'QA extension channel' },
          platform: { stringValue: 'tiktok' },
          identity: { mapValue: { fields: {} } },
        },
      }),
    })
    assert.equal(created.ok, true, 'QA channel created')

    // The channel list is read from the signed-in user, not from a fixed list.
    await popup.getByRole('button', { name: 'Reload channels' }).click()
    await popup.locator('#channelList li').first().waitFor()
    assert.match(await popup.locator('#channelList li').first().innerText(), /QA extension channel/)

    // Save a product the way the content script does: one message to the worker.
    const saved = await popup.evaluate(
      async (input) => await chrome.runtime.sendMessage({ type: 'SAVE_PRODUCT', ...input }),
      { channelId, scraped: product },
    )
    assert.equal(saved.ok, true, JSON.stringify(saved))
    assert.equal(saved.replaced, false)
    const productsUrl = `${channelUrl}/products`
    const read = async () => {
      const response = await fetch(`${productsUrl}/${saved.product.id}`, { headers })
      return (await response.json()).fields
    }
    let fields = await read()
    assert.deepEqual(Object.keys(fields).sort(), [
      'ideas',
      'image',
      'name',
      'price',
      'productId',
      'savedAt',
      'savedBy',
      'top',
      'topOrder',
      'url',
    ])
    assert.equal(fields.name.stringValue, 'Hamaca plegable')
    assert.equal(fields.price.stringValue, '¥3,200')
    assert.equal(fields.url.stringValue, product.url)
    assert.equal(fields.productId.stringValue, '1729000000000000001')
    assert.equal(fields.savedBy.stringValue, email)
    assert.equal(fields.top.booleanValue, false)
    assert.equal(fields.topOrder.integerValue, '0')
    assert.deepEqual(fields.ideas.arrayValue.values || [], [])

    // The user marks it top and writes an idea in the app; a second import must
    // refresh what the page says and keep both.
    const marked = await fetch(
      `${productsUrl}/${saved.product.id}?updateMask.fieldPaths=top&updateMask.fieldPaths=topOrder&updateMask.fieldPaths=ideas`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          fields: {
            top: { booleanValue: true },
            topOrder: { integerValue: '0' },
            ideas: {
              arrayValue: {
                values: [
                  {
                    mapValue: {
                      fields: {
                        text: { stringValue: 'Tres tomas' },
                        at: { stringValue: '2026-12-06T00:00:00.000Z' },
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      },
    )
    assert.equal(marked.ok, true, 'top mark and idea stored')
    const again = await popup.evaluate(
      async (input) => await chrome.runtime.sendMessage({ type: 'SAVE_PRODUCT', ...input }),
      { channelId, scraped: { ...product, name: 'Hamaca plegable XL', price: '¥3,500' } },
    )
    assert.equal(again.ok, true, JSON.stringify(again))
    assert.equal(again.replaced, true, 'a second import updates instead of duplicating')
    assert.equal(again.product.id, saved.product.id, 'the document id is stable')
    fields = await read()
    assert.equal(fields.name.stringValue, 'Hamaca plegable XL')
    assert.equal(fields.price.stringValue, '¥3,500')
    assert.equal(fields.top.booleanValue, true, 're-import keeps the top mark')
    assert.equal(fields.ideas.arrayValue.values.length, 1, 're-import keeps the ideas')

    // The content script: on a product page it injects its button and its own
    // channel picker, and the save goes through the same worker path.
    const shop = await context.newPage()
    await shop.route('https://www.tiktok.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><head><link rel="canonical" href="https://www.tiktok.com/shop/pdp/1729000000000000009"></head>
          <body><h1>Hamaca de playa</h1><div><span>¥1,990</span></div>
          <img alt="Hamaca de playa" src="https://example.com/playa.jpg"></body></html>`,
      }),
    )
    await shop.goto('https://www.tiktok.com/shop/pdp/1729000000000000009')
    await shop.locator('#ttchop3-import-btn').waitFor({ timeout: 20000 })
    await shop.locator('#ttchop3-import-btn').click()
    const picker = shop.locator('#ttchop3-picker')
    await picker.waitFor()
    assert.match(await picker.innerText(), /QA extension channel/)
    // No channel is ever preselected and the last one is never remembered: the
    // confirm button stays disabled until the user picks one explicitly.
    assert.equal(await picker.locator('input[type="radio"]:checked').count(), 0)
    assert.equal(await picker.locator('.ttchop3-ok').isDisabled(), true)
    await picker.locator('input[type="radio"]').first().check()
    assert.equal(await picker.locator('.ttchop3-ok').isDisabled(), false)
    await picker.locator('.ttchop3-ok').click()
    await shop.locator('#ttchop3-toast.success').waitFor({ timeout: 20000 })
    assert.match(await shop.locator('#ttchop3-toast').innerText(), /QA extension channel/)
    const list = await fetch(`${productsUrl}?pageSize=10`, { headers })
    const storedProducts = (await list.json()).documents || []
    assert.equal(storedProducts.length, 2, 'the content script saved a second product')
    const fromPage = storedProducts.find(
      (item) => item.fields.productId.stringValue === '1729000000000000009',
    )
    assert.ok(fromPage, 'the product read from the page is stored')
    assert.equal(fromPage.fields.name.stringValue, 'Hamaca de playa')
    assert.equal(fromPage.fields.price.stringValue, '¥1,990')
    assert.equal(fromPage.fields.image.stringValue, 'https://example.com/playa.jpg')
    await shop.close()

    // Signing out clears the stored session.
    await popup.getByRole('button', { name: 'Sign out' }).click()
    await popup.locator('#loginView').waitFor()
    assert.equal(
      await popup.evaluate(async () =>
        Boolean((await chrome.storage.local.get('ttchop3_auth')).ttchop3_auth),
      ),
      false,
      'signing out removes the stored tokens',
    )
  } finally {
    try {
      // Cleanup always runs, from the account created at the start: a failure
      // before the popup signs in must not leave a disposable user behind.
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${account.idToken}`,
      }
      const channelUrl = `${documents}/users/${account.localId}/channels/${channelId}`
      const products = await fetch(`${channelUrl}/products`, { headers })
        .then((response) => response.json())
        .catch(() => ({}))
      for (const item of products.documents || [])
        await fetch(`https://firestore.googleapis.com/v1/${item.name}`, {
          method: 'DELETE',
          headers,
        })
      await fetch(channelUrl, { method: 'DELETE', headers })
      await fetch(`${documents}/users/${account.localId}`, { method: 'DELETE', headers })
      // The Identity Toolkit endpoints take the ID token in the body: sending it
      // as an Authorization header makes them treat the call as an admin one.
      const publicHeaders = { 'Content-Type': 'application/json' }
      const deleted = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${apiKey}`,
        {
          method: 'POST',
          headers: publicHeaders,
          body: JSON.stringify({ idToken: account.idToken }),
        },
      )
      const gone = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
        {
          method: 'POST',
          headers: publicHeaders,
          body: JSON.stringify({ idToken: account.idToken }),
        },
      ).then(async (response) => (response.ok ? !(await response.json()).users?.length : true))
      assert.equal(deleted.ok && gone, true, 'the disposable account is gone')
      console.log('PASS cleanup: disposable channel and Firebase Auth user deleted')
    } finally {
      await context.close()
      await rm(profile, { recursive: true, force: true })
    }
  }
  console.log(
    'PASS live extension: unpacked load, popup sign-in without storing the password, channel list, REST save with the ten fields, re-import keeping top and ideas, content-script button and explicit channel picker (nothing preselected), sign-out',
  )
}

if (import.meta.url === `file://${process.argv[1]}`) await verifyExtension()
