import { qaSession } from './session.mjs'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { executeAction } from '../scripts/project-action.mjs'
import { verifyResponsive } from './responsive.mjs'
import { verifyMedia } from './media.mjs'
import { verifyCarousel } from './carousel.mjs'
import { verifyReferenceCloseness } from './reference-closeness.mjs'
import { verifyScriptMeasurement } from './script-measurement.mjs'
import { verifyHierarchy } from './hierarchy.mjs'
import { verifyIdentity, cleanupIdentity } from './identity-social.mjs'

// Disposable accounts only. Passwords/tokens stay in process memory, never logs/files.
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const base = process.env.QA_URL || 'https://ttchop3.web.app'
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
try {
  await page.goto(`${base}/workspace/private`)
  await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  assert.equal(
    await page.getByRole('navigation', { name: 'Modules', exact: true }).count(),
    0,
    'Anonymous routes must not expose modules',
  )
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('es')
  await page.getByRole('heading', { name: 'Iniciar sesión', exact: true }).waitFor()
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('ja')
  await page.getByRole('heading', { name: 'ログイン', exact: true }).waitFor()
  await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('en')
  await verifyResponsive(page, 'auth')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  assert.equal(await page.getByRole('navigation', { name: 'Modules' }).count(), 0)
  await page.reload()
  await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
  console.log(
    'PASS live auth: protected deep route, 3 languages, registration, dashboard without modules, reload persistence, sign-out and sign-in',
  )
  if (process.env.QA_PHASE === '1') {
    assert.deepEqual(errors, [])
  } else {
    await page.locator('aside').getByRole('button', { name: 'New channel', exact: true }).click()
    await page.getByLabel('Name', { exact: true }).fill('QA disposable channel')
    assert.equal(await page.getByLabel('Platform', { exact: true }).inputValue(), 'tiktok')
    await page.getByLabel('Platform', { exact: true }).selectOption('instagram')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    channelCreated = true
    await verifyReferenceCloseness(page, waitSaved)
    await verifyScriptMeasurement(page)
    await verifyIdentity(page)
    const firstUser = await page.evaluate(
      () =>
        Object.keys(localStorage)
          .filter((key) => key.startsWith('firebase:authUser:'))
          .map((key) => JSON.parse(localStorage.getItem(key)))
          .find((value) => value?.uid)?.uid,
    )
    const firstChannel = await page
      .getByRole('combobox', { name: 'Channel', exact: true })
      .inputValue()
    const otherContext = await browser.newContext()
    const otherPage = await otherContext.newPage()
    try {
      await otherPage.goto(base)
      await otherPage.getByRole('button', { name: 'Create account', exact: true }).click()
      await otherPage
        .getByLabel('Email', { exact: true })
        .fill(`ttchop3-qa-${randomUUID()}@example.com`)
      await otherPage.getByLabel('Password', { exact: true }).fill(`Qa-${randomUUID()}!`)
      await otherPage
        .locator('form')
        .getByRole('button', { name: 'Create account', exact: true })
        .click()
      await otherPage.getByRole('combobox', { name: 'Channel', exact: true }).waitFor()
      assert.equal(
        await otherPage
          .getByRole('combobox', { name: 'Channel', exact: true })
          .locator('option')
          .count(),
        1,
      )
      const statuses = await otherPage.evaluate(
        async ({ uid, cid }) => {
          const user = Object.keys(localStorage)
            .filter((key) => key.startsWith('firebase:authUser:'))
            .map((key) => JSON.parse(localStorage.getItem(key)))
            .find((value) => value?.stsTokenManager)
          const url = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${uid}/channels/${cid}`
          const headers = { Authorization: `Bearer ${user.stsTokenManager.accessToken}` }
          return [
            (await fetch(url, { headers })).status,
            (
              await fetch(url, {
                method: 'PATCH',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ fields: { name: { stringValue: 'Intrusion' } } }),
              })
            ).status,
            (await fetch(url, { method: 'DELETE', headers })).status,
            (await fetch(url)).status,
          ]
        },
        { uid: firstUser, cid: firstChannel },
      )
      assert.deepEqual(statuses, [403, 403, 403, 403])
      console.log(
        'PASS live isolation: second user cannot read, update or delete first user channel; anonymous read denied',
      )
    } catch (error) {
      console.error('Isolation QA failed before cleanup:', error.message)
      throw error
    } finally {
      assert.equal(await deleteAccount(otherPage), true)
      await otherContext.close()
    }
    await page.locator('.reference-details > summary').click()
    for (const [i, platform] of ['tiktok', 'youtube', 'instagram'].entries()) {
      await page.getByRole('button', { name: 'New reference', exact: true }).click()
      await page
        .getByLabel('URL', { exact: true })
        .fill(`https://${platform}.com/@qa-reference-${i}`)
      await page.getByLabel('Platform', { exact: true }).selectOption(platform)
      await page.getByLabel('Tags (comma separated)', { exact: true }).fill(`qa, reference-${i}`)
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await waitSaved()
    }
    const referenceSection = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Reference accounts', exact: true }) })
    await referenceSection.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await page.getByLabel('Tags (comma separated)', { exact: true }).fill('qa, edited-reference')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page.getByText('edited-reference', { exact: false }).first().waitFor()
    await page.locator('aside').getByRole('button', { name: 'Edit', exact: true }).click()
    assert.equal(await page.getByLabel('Platform', { exact: true }).inputValue(), 'tiktok')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    const coverPhotos = [
      'photo-1495474472287-4d71bcdd2085',
      'photo-1608571423902-eed4a5ad8108',
      'photo-1523275335684-37898b6baf30',
    ]
    for (let i = 1; i <= 3; i++) {
      if (i > 1) await page.locator('.level-navigation button').last().click()
      await page
        .getByRole('textbox', { name: 'New publication', exact: true })
        .fill(`QA publication ${i}`)
      await page.getByRole('button', { name: 'New publication', exact: true }).click()
      await waitSaved()
      if (i === 1) {
        await page
          .getByRole('combobox', { name: 'Module status', exact: true })
          .selectOption('complete')
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        await page.getByRole('alert').waitFor()
      }
      await page.getByLabel('Supplied script', { exact: true }).fill(`Disposable QA script ${i}`)
      await page
        .getByRole('combobox', { name: 'Module status', exact: true })
        .selectOption('complete')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await waitSaved()
      await page
        .getByRole('navigation', { name: 'Modules', exact: true })
        .getByRole('button')
        .filter({ hasText: '8. Create script' })
        .click()
      await page.getByLabel('Theme / concept', { exact: true }).fill(`QA concept ${i}`)
      await page
        .getByLabel('Script versions', { exact: true })
        .fill(
          JSON.stringify([{ id: 'v1', script: 'Disposable QA script', createdAt: '2026-12-04' }]),
        )
      await page.getByLabel('Approved version ID', { exact: true }).fill('v1')
      await page
        .getByLabel('Cover image URL (upload pending Storage)', { exact: true })
        .fill(`https://images.unsplash.com/${coverPhotos[i - 1]}?auto=format&fit=crop&w=800&q=80`)
      await page
        .getByRole('combobox', { name: 'Module status', exact: true })
        .selectOption('complete')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await waitSaved()
    }
    await verifyHierarchy(page)
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '1. Find media' })
      .click()
    await page.getByLabel('Candidates', { exact: true }).fill(
      JSON.stringify([
        {
          url: 'https://www.tiktok.com/@qa/video/1',
          account: 'qa',
          platform: 'tiktok',
          description: 'Disposable reference',
          views: 1,
          likes: 0,
          tags: ['qa'],
          foundAt: '2026-12-04',
          notes: '',
        },
      ]),
    )
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '2. Download media' })
      .click()
    await verifyMedia(page, waitSaved)
    await page.getByLabel('NAS path / file URL', { exact: true }).fill('NAS/qa/reference.mp4')
    await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('skipped')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '4. Break down media' })
      .click()
    await page.getByLabel('Shots', { exact: true }).fill('{bad JSON')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: 'JSON:' }).waitFor()
    await page
      .getByLabel('Shots', { exact: true })
      .fill(
        JSON.stringify([{ number: 1, timeRange: '0-3', framing: 'close', description: 'QA shot' }]),
      )
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await verifyCarousel(page, waitSaved)
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '5. Record' })
      .click()
    await page
      .getByLabel('Recordings', { exact: true })
      .fill(JSON.stringify([{ shot: 1, path: 'NAS/qa/shot.mp4', variant: 'A' }]))
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '6. Define product' })
      .click()
    await page.getByLabel('Product URL', { exact: true }).fill('https://www.tiktok.com/shop/qa')
    await page.getByLabel('Product name', { exact: true }).fill('QA product')
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '7. Map recordings' })
      .click()
    await page.getByLabel('Shot → file map', { exact: true }).fill(
      JSON.stringify([
        {
          shot: 1,
          path: 'NAS/qa/shot.mp4',
          finalName: 'shot-1.mp4',
          approvedBy: 'QA',
          corrections: [],
        },
      ]),
    )
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '13. Create media' })
      .click()
    await page
      .getByLabel('Supplied input paths / notes', { exact: true })
      .fill('NAS/qa/shot.mp4; supplied script; other optional media not required')
    await page.getByLabel('Final media path', { exact: true }).fill('NAS/qa/final.mp4')
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '15. Publication status' })
      .click()
    await page
      .getByLabel('Published URL', { exact: true })
      .fill('https://www.tiktok.com/@qa/video/123')
    await page.getByLabel('Post ID', { exact: true }).fill('123')
    await page
      .getByRole('combobox', { name: 'Module status', exact: true })
      .selectOption('complete')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
    await waitSaved()
    await page.getByLabel('Published URL', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Published URL', { exact: true }).inputValue(), '')
    assert.equal(await page.getByLabel('Post ID', { exact: true }).inputValue(), '')
    assert.equal(
      await page.getByRole('combobox', { name: 'Module status', exact: true }).inputValue(),
      'pending',
    )
    assert.match(await page.locator('main h1').innerText(), /copy/i)
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '7. Map recordings' })
      .click()
    assert.match(
      await page.getByLabel('Shot → file map', { exact: true }).inputValue(),
      /NAS\/qa\/shot.mp4/,
    )
    const qaUser = await qaSession(page)
    const agentEnv = {
      TTCHOP3_UID: qaUser.uid,
      TTCHOP3_ID_TOKEN: qaUser.stsTokenManager.accessToken,
    }
    const agentProject = await executeAction(
      { action: 'createPublication', channelId: firstChannel, name: 'QA authenticated agent' },
      agentEnv,
    )
    await executeAction(
      {
        action: 'updateModule',
        channelId: firstChannel,
        publicationId: agentProject.id,
        module: 3,
        data: { name: 'QA authenticated agent', script: 'Agent-supplied script' },
        status: 'complete',
      },
      agentEnv,
    )
    const agentCopy = await executeAction(
      { action: 'duplicatePublication', channelId: firstChannel, publicationId: agentProject.id },
      agentEnv,
    )
    await page.locator('.level-navigation button').last().click()
    await page
      .getByRole('combobox', { name: 'Publications', exact: true })
      .selectOption(agentCopy.id)
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '3. Organize media' })
      .click()
    assert.equal(
      await page.getByLabel('Supplied script', { exact: true }).inputValue(),
      'Agent-supplied script',
    )
    console.log(
      'PASS live agent: authenticated external create/update/duplicate actions, atomic revisions and read-back verification',
    )
    await page.getByLabel('Supplied script', { exact: true }).fill('Unsaved local draft')
    await executeAction(
      {
        action: 'updateModule',
        channelId: firstChannel,
        publicationId: agentCopy.id,
        module: 8,
        data: { theme: 'Remote change' },
        status: 'pending',
      },
      agentEnv,
    )
    await page.getByRole('alert').filter({ hasText: 'changed in another session' }).waitFor()
    assert.equal(
      await page.getByLabel('Supplied script', { exact: true }).inputValue(),
      'Unsaved local draft',
    )
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: 'Conflicting edit.' }).waitFor()
    const conflictRead = await fetch(
      `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${agentEnv.TTCHOP3_UID}/channels/${firstChannel}/publications/${agentCopy.id}`,
      { headers: { Authorization: `Bearer ${agentEnv.TTCHOP3_ID_TOKEN}` } },
    )
    assert.equal(
      (await conflictRead.json()).fields.modules.mapValue.fields['3'].mapValue.fields.data.mapValue
        .fields.script.stringValue,
      'Agent-supplied script',
    )
    await page.reload()
    await page.getByRole('combobox', { name: 'Channel', exact: true }).selectOption(firstChannel)
    await page
      .getByRole('combobox', { name: 'Publications', exact: true })
      .selectOption(agentCopy.id)
    console.log(
      'PASS live conflict: remote update preserves unsaved input; stale save is rejected without overwriting server data',
    )
    await page.locator('.level-navigation button').last().click()
    await page.locator('.reference-details > summary').click()
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('es')
    await page.getByRole('heading', { name: 'Cuentas de referencia', exact: true }).waitFor()
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('ja')
    await page.getByRole('heading', { name: '参考アカウント', exact: true }).waitFor()
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('en')
    await page
      .getByRole('combobox', { name: 'Publications', exact: true })
      .selectOption(agentCopy.id)
    await verifyResponsive(page, 'workspace')
    assert.deepEqual(errors, [])
    await page.screenshot({ path: '/root/.cache/ttchop3-desktop-qa.png', fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'Mobile layout must not overflow',
    )
    await page.screenshot({ path: '/root/.cache/ttchop3-mobile-qa.png', fullPage: true })
    console.log(
      'PASS live data: visual identity, 3 cross-platform references, 3 disposable projects, modules 1–8/13/15, missing-input and JSON validation, skip with supplied output, duplication reset + preserved work, translations',
    )
  }
} catch (error) {
  console.error('QA original failure:', error.message)
  console.error('QA browser errors:', JSON.stringify(errors))
  console.error('QA visible headings:', await page.locator('main h2').allTextContents())
  await page.screenshot({ path: '/root/.cache/ttchop3-failed-qa.png', fullPage: true })
  throw error
} finally {
  try {
    if (channelCreated) {
      await cleanupIdentity(page)
      await page.setViewportSize({ width: 1440, height: 900 })
      page.on('dialog', (d) => d.accept())
      if (await page.locator('.content-context').count())
        await page.locator('.level-navigation button').last().click()
      await page.locator('aside').getByRole('button', { name: 'Delete', exact: true }).click()
      await waitSaved()
      assert.equal(
        await page
          .getByRole('combobox', { name: 'Channel', exact: true })
          .locator('option')
          .count(),
        1,
      )
      console.log('PASS cleanup: deleted disposable channel, references and publications')
    }
    assert.equal(await deleteAccount(), true, 'Disposable Auth user must be deleted')
    console.log('PASS cleanup: disposable Firebase Auth user deleted')
  } finally {
    await browser.close()
  }
}
