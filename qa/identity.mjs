import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'

const directory = process.env.QA_IDENTITY_DIR || '/root/.cache/ttchop3-identity'
export async function verifyIdentity(page) {
  await mkdir(directory, { recursive: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  const open = async () => {
    await page.locator('aside').getByRole('button', { name: 'Edit', exact: true }).click()
    await page.locator('.identity-form').waitFor()
  }
  const save = async () => {
    await page.locator('.identity-form').getByRole('button', { name: 'Save', exact: true }).click()
    await page.locator('.identity-form').waitFor({ state: 'detached' })
  }
  const readChannel = () =>
    page.evaluate(async () => {
      const user = Object.keys(localStorage)
        .filter((key) => key.startsWith('firebase:authUser:'))
        .map((key) => JSON.parse(localStorage.getItem(key)))
        .find((value) => value?.stsTokenManager)
      const channel = document.querySelector('.channel-panel select').value
      const result = await fetch(
        `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}/channels/${channel}`,
        { headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` } },
      )
      if (!result.ok) throw new Error('Channel read-back failed')
      return (await result.json()).fields.identity.mapValue.fields
    })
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
  for (const slot of ['logo', 'colors', 'style', 'typography']) {
    await page
      .locator(`[data-slot="${slot}"] input`)
      .setInputFiles({ name: `${slot}-reference.png`, mimeType: 'image/png', buffer: fixture })
  }
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.identity-preview')].filter((e) => e.naturalWidth > 0)
        .length === 4,
  )
  // Replacement and remove are independent from channel/text state.
  await page.locator('[data-slot="logo"] button').click()
  assert.equal(await page.locator('[data-slot="logo"] img').count(), 0)
  await input.setInputFiles({ name: 'logo-replaced.png', mimeType: 'image/png', buffer: fixture })
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.locator('.identity-form').scrollIntoViewIfNeeded()
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
    assert.match(await page.locator('.identity-warning').innerText(), /NOT uploaded/)
    assert.equal(await page.locator('.identity-upload input[type=file]').count(), 4)
    await page.locator('.identity-form').evaluate((form) => form.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: `${directory}/form-top-${width}x${height}.png` })
    await page.screenshot({ path: `${directory}/identity-${width}x${height}.png`, fullPage: true })
    await page.locator('[data-slot="logo"]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${directory}/preview-${width}x${height}.png` })
  }
  await save()
  let record = await readChannel()
  for (const slot of ['logo', 'colors', 'style', 'typography']) {
    const asset = record.assets.mapValue.fields[slot].mapValue.fields
    assert.equal(asset.status.stringValue, 'storage-unavailable')
    assert.equal(asset.downloadUrl.stringValue, '')
    assert.match(asset.storagePath.stringValue, /\/identity\//)
    assert.doesNotMatch(JSON.stringify(asset), /blob:|data:image/)
  }
  assert.equal(record.typography.stringValue, 'Noto Sans')
  await page.setViewportSize({ width: 1440, height: 900 })
  await open()
  assert.equal(await page.locator('.identity-upload img').count(), 0)
  assert.match(await page.locator('[data-slot="logo"]').innerText(), /File not stored/)
  await page.locator('[data-slot="style"] button').click()
  await save()
  record = await readChannel()
  assert.equal(record.assets.mapValue.fields.style, undefined)
  await open()
  for (const slot of ['logo', 'colors', 'typography'])
    await page.locator(`[data-slot="${slot}"] button`).click()
  await save()
  record = await readChannel()
  assert.equal(Object.keys(record.assets.mapValue.fields || {}).length, 0)
  console.log(
    'PASS identity: 4 selectors, type/size validation, decoded previews, replace/remove, 3 viewport captures, unavailable warning, exact Firestore reference/status read-back, persisted removal, legacy text preserved',
  )
}
