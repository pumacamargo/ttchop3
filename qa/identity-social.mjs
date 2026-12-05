import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { currentChannelId, openChannel } from './session.mjs'
const directory = process.env.QA_IDENTITY_DIR || '/root/.cache/ttchop3-identity-social'
const uploaded = []
async function request(page, method = 'GET', fields) {
  return page.evaluate(
    async ({ method, fields }) => {
      const user = Object.keys(localStorage)
        .filter((k) => k.startsWith('firebase:authUser:'))
        .map((k) => JSON.parse(localStorage.getItem(k)))
        .find((v) => v?.stsTokenManager)
      const channel = location.pathname.split('/').filter(Boolean)[1]
      const result = await fetch(
        `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}/channels/${channel}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${user.stsTokenManager.accessToken}`,
            'Content-Type': 'application/json',
          },
          ...(fields ? { body: JSON.stringify({ fields }) } : {}),
        },
      )
      if (!result.ok) throw new Error('Disposable channel request failed')
      return (await result.json()).fields
    },
    { method, fields },
  )
}
export async function cleanupIdentity(page) {
  for (const url of uploaded) {
    const result = await page.evaluate(async (url) => {
      let user = Object.keys(localStorage)
        .filter((k) => k.startsWith('firebase:authUser:'))
        .map((k) => JSON.parse(localStorage.getItem(k)))
        .find((v) => v?.stsTokenManager)
      if (!user) {
        const db = await new Promise((ok, no) => {
          const r = indexedDB.open('firebaseLocalStorageDb')
          r.onsuccess = () => ok(r.result)
          r.onerror = no
        })
        const records = await new Promise((ok, no) => {
          const r = db
            .transaction('firebaseLocalStorage', 'readonly')
            .objectStore('firebaseLocalStorage')
            .getAll()
          r.onsuccess = () => ok(r.result)
          r.onerror = no
        })
        user = records.find((r) => r.value?.stsTokenManager)?.value
        db.close()
      }
      const headers = { Authorization: `Bearer ${user.stsTokenManager.accessToken}` }
      const removed = await fetch(url, { method: 'DELETE', headers })
      return {
        deleted: removed.ok,
        status: removed.status,
        readBack: (await fetch(url, { headers })).status,
      }
    }, url)
    if (result.status === 403) {
      console.log(
        'PENDING cleanup: Storage rules deny deletion of a disposable QA image; infrastructure unchanged',
      )
      continue
    }
    assert.equal(result.deleted && result.readBack === 404, true, 'QA file deletion read-back')
  }
}
export async function verifyIdentity(page) {
  await mkdir(directory, { recursive: true })
  const open = async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page
      .getByRole('navigation', { name: 'Channel navigation', exact: true })
      .getByRole('button', { name: 'Visual identity', exact: true })
      .click()
    await page.locator('.identity-form').waitFor()
  }
  const save = async () => {
    await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
    await page.locator('.identity-form').waitFor({ state: 'detached' })
  }
  const channelId = currentChannelId(page)
  const legacy = await request(page)
  legacy.identity = {
    mapValue: {
      fields: {
        logo: { stringValue: 'NAS/old-logo' },
        colors: { stringValue: '#0d1017' },
        typography: { stringValue: 'Inter, system-ui' },
      },
    },
  }
  await request(page, 'PATCH', legacy)
  await open()
  const input = page.locator('[data-slot="logo"] input')
  await input.setInputFiles({
    name: 'bad.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  })
  assert.match(await page.locator('[data-slot="logo"] [role="alert"]').innerText(), /PNG/)
  await input.setInputFiles({
    name: 'large.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
  })
  assert.match(await page.locator('[data-slot="logo"] [role="alert"]').innerText(), /5 MB/)
  const fixture = await readFile(new URL('../public/logo-mark.png', import.meta.url))
  for (const slot of ['logo', 'colors', 'style', 'typography'])
    await page
      .locator(`[data-slot="${slot}"] input`)
      .setInputFiles({ name: `${slot}.png`, mimeType: 'image/png', buffer: fixture })
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.identity-preview')].filter((e) => e.naturalWidth > 0)
        .length === 4,
  )
  await page.locator('[data-slot="logo"] button').click()
  assert.equal(await page.locator('[data-slot="logo"] img').count(), 0)
  await input.setInputFiles({ name: 'logo-replaced.png', mimeType: 'image/png', buffer: fixture })
  await page.getByLabel('Platform', { exact: true }).selectOption('youtube')
  await save()
  let record = await request(page)
  const identity = record.identity
  assert.deepEqual(Object.keys(identity.mapValue.fields), ['assets'])
  assert.equal(record.platform.stringValue, 'youtube')
  for (const slot of ['logo', 'colors', 'style', 'typography']) {
    const asset = identity.mapValue.fields.assets.mapValue.fields[slot].mapValue.fields
    assert.equal(asset.status.stringValue, 'ready')
    assert.match(asset.downloadUrl.stringValue, /^https:\/\/firebasestorage.googleapis.com\//)
    uploaded.push(asset.downloadUrl.stringValue.split('?')[0])
  }
  const authEntries = await page.evaluate(() =>
    Object.entries(localStorage).filter(([key]) => key.startsWith('firebase:authUser:')),
  )
  await page.reload()
  await openChannel(page, channelId)
  // Firebase migrates persistence into IndexedDB on reload; retain this disposable
  // session in memory/localStorage for the REST read-back helpers used by live.mjs.
  await page.evaluate(
    (entries) => entries.forEach(([key, value]) => localStorage.setItem(key, value)),
    authEntries,
  )
  await page.waitForFunction(
    () => document.querySelector('.page-heading .channel-logo img')?.naturalWidth > 0,
  )
  assert.equal(await page.locator('.page-heading .identity-preview').count(), 0)
  await open()
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.identity-form .identity-preview')].filter(
        (e) => e.naturalWidth > 0,
      ).length === 4,
  )
  await save()
  const measurements = []
  for (const [platform, badge] of [
    ['youtube', 'YouTube'],
    ['instagram', 'Instagram'],
    ['tiktok', 'TikTok'],
  ]) {
    await open()
    for (const [locale, label] of [
      ['es', 'Plataforma'],
      ['ja', 'プラットフォーム'],
      ['en', 'Platform'],
    ]) {
      await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption(locale)
      await page.getByLabel(label, { exact: true }).selectOption(platform)
    }
    for (const [width, height] of [
      [375, 667],
      [390, 844],
      [1440, 900],
      [1280, 578],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(300) // Wait for the responsive drawer transition before evidence.
      await page.locator('.identity-form').evaluate((e) => e.scrollIntoView({ block: 'start' }))
      assert.equal(await page.locator('.identity-form input[name=name]').count(), 1)
      assert.equal(await page.locator('.identity-form input[type=file]').count(), 4)
      const metrics = await page.locator('.identity-form').evaluate((form) => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        controls: [...form.querySelectorAll('input, select')].map((e) => {
          const r = e.getBoundingClientRect()
          return {
            name: e.name || e.type,
            left: r.left,
            right: r.right,
            width: r.width,
            height: r.height,
          }
        }),
      }))
      assert.equal(metrics.overflow, false)
      assert.ok(metrics.controls.every((r) => r.left >= 0 && r.right <= width))
      measurements.push({ platform, width, height, ...metrics })
      await page.screenshot({
        path: `${directory}/form-${platform}-${width}x${height}.png`,
        fullPage: true,
      })
      await page.screenshot({ path: `${directory}/selector-${platform}-${width}x${height}.png` })
    }
    await save()
    record = await request(page)
    assert.equal(record.platform.stringValue, platform)
    assert.deepEqual(record.identity, identity)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.locator('.level-navigation button').first().click()
    await page.waitForFunction(
      (badge) => document.querySelector('.channel-card .platform-badge')?.textContent === badge,
      badge,
    )
    await page.waitForFunction(() => document.querySelector('.channel-card img')?.naturalWidth > 0)
    for (const [width, height] of [
      [375, 667],
      [390, 844],
      [1440, 900],
      [1280, 578],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(300) // Wait for the responsive drawer transition before evidence.
      await page.evaluate(() => scrollTo(0, 0))
      assert.equal(await page.locator('.channel-initial').innerText(), 'Q')
      assert.equal(await page.locator('.platform-badge').innerText(), badge)
      await page.screenshot({ path: `${directory}/badge-${platform}-${width}x${height}.png` })
    }
    await page.locator('.channel-card').click()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await writeFile(`${directory}/measurements.json`, JSON.stringify(measurements, null, 2))
  console.log(
    'PASS identity/social: legacy migration, 4 real uploads + reload persistence, validation/replace/remove, 3 localized selector labels, 3 platform saves + Firestore read-back + badges/logo, 4 viewport captures/measurements',
  )
}
