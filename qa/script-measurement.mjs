import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { qaSession, currentChannelId } from './session.mjs'
import { executeAction, decode } from '../scripts/project-action.mjs'
import { scriptClosenessMessages } from '../src/lib/script-closeness.js'

export async function verifyScriptMeasurement(page) {
  const session = await qaSession(page)
  const authEntries = await page.evaluate(() =>
    Object.entries(localStorage).filter(([key]) => key.startsWith('firebase:authUser:')),
  )
  assert.match(session.email, /^ttchop3-qa-.*@example.com$/)
  const cid = currentChannelId(page)
  const env = { TTCHOP3_UID: session.uid, TTCHOP3_ID_TOKEN: session.stsTokenManager.accessToken }
  const back = page.url()
  const created = await executeAction(
    { action: 'createPublication', channelId: cid, name: 'QA · ordered word retention' },
    env,
  )
  const reference =
    'Tu energía cambia cuando decides escuchar tu voz interior y dejar atrás el miedo para vivir con libertad cada día'
  const tokens = reference.split(' ')
  assert.equal(tokens.length, 20)
  const script = tokens.slice(0, 19).join(' ')
  const versions = [
    { id: 'v1', script: tokens.slice(0, 18).join(' ') },
    { id: 'v2', script },
    { id: 'v2-CTA', script: script + '\nSíguenos y guarda esta publicación.' },
  ]
  async function update(module, data) {
    await executeAction(
      {
        action: 'updateModule',
        channelId: cid,
        publicationId: created.id,
        module,
        data,
        status: 'pending',
      },
      env,
    )
  }
  await update(3, {
    name: 'QA · ordered word retention',
    type: 'carousel',
    referenceClosenessPercent: 95,
  })
  await update(4, {
    carousel: {
      slides: [{ number: 1, text: { original: reference, translation: 'NOT MEASURED' } }],
    },
  })
  await update(8, {
    theme: 'Synthetic QA fixture, not Arturo’s content',
    versions,
    approvedVersion: '',
  })
  const url = new URL(`/channel/${cid}/publication/${created.id}`, back).href
  const root = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${session.uid}/channels/${cid}/publications/${created.id}`
  async function read() {
    const response = await fetch(root, {
      headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
    })
    assert.equal(response.ok, true)
    return decode({ mapValue: { fields: (await response.json()).fields } })
  }
  const before = await read()
  async function module8() {
    await page.goto(url)
    await page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: '8. Create script' })
      .click()
    await page.locator('.script-comparison').waitFor()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await module8()
  const directory = '/root/.cache/ttchop3-script-measurement'
  await mkdir(directory, { recursive: true })
  const captures = []
  async function capture(name) {
    await page
      .locator('.script-comparison')
      .evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 20))
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    assert.equal(overflow, false)
    const path = `${directory}/${name}.png`
    await page.screenshot({ path })
    await page.screenshot({ path: `${directory}/${name}-full.png`, fullPage: true })
    captures.push(path)
  }
  const select = () => page.locator('.script-preview select')
  const measurement = () => page.locator('.script-measurement')
  const results = []
  for (const [width, height] of [
    [1440, 900],
    [375, 667],
    [1280, 578],
  ]) {
    await page.setViewportSize({ width, height })
    // Reload on mobile to verify it starts collapsed.
    if (width === 375) {
      await page.reload()
      await page.locator('.mobile-toolbar button').click()
      await page
        .getByRole('navigation', { name: 'Modules', exact: true })
        .getByRole('button')
        .filter({ hasText: '8. Create script' })
        .click()
      assert.equal(await page.locator('.script-reference').getAttribute('open'), null)
      await capture(`mobile-collapsed-${width}x${height}`)
      await page.locator('.script-reference summary').click()
    }
    await select().selectOption('1')
    assert.match(await measurement().innerText(), /95%/)
    assert.equal(await page.locator('[data-below]').getAttribute('data-below'), 'false')
    assert.equal(await page.locator('.script-reference pre').innerText(), reference)
    await capture(`reference-and-v2-${width}x${height}`)
    const baseline = await measurement().innerText()
    await select().selectOption('2')
    assert.equal(await measurement().innerText(), baseline)
    await capture(`cta-unchanged-${width}x${height}`)
    await select().selectOption('0')
    assert.match(await measurement().innerText(), /90%/)
    assert.equal(await page.locator('[data-below]').getAttribute('data-below'), 'true')
    await capture(`below-target-${width}x${height}`)
    results.push({
      width,
      height,
      v2: '19/20 = 95%',
      cta: '19/20 = 95%',
      v1: '18/20 = 90%',
      target: 95,
    })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const lang of ['es', 'ja', 'en']) {
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption(lang)
    assert.ok((await measurement().innerText()).includes(scriptClosenessMessages[lang].help))
    if (lang === 'es') await capture('below-target-es-1440x900')
  }
  const editor = page.getByLabel('Script versions', { exact: true })
  await editor.fill('{ invalid')
  await page.locator('.script-comparison [role=alert]').waitFor()
  assert.match(await measurement().innerText(), /Measured —/)
  await editor.fill(JSON.stringify([{ id: 'edited', script: reference }]))
  assert.match(await measurement().innerText(), /100%/)
  assert.equal(await page.getByLabel('Approved version ID', { exact: true }).inputValue(), '')
  assert.deepEqual(
    await read(),
    before,
    'Preview, version selection and edits without Save must never write',
  )
  await update(3, { name: 'QA video reference', type: 'video', referenceClosenessPercent: null })
  await update(4, { lines: [{ text: reference }], transcription: 'fallback not used' })
  await module8()
  assert.equal(await page.locator('.script-reference pre').innerText(), reference)
  assert.match(await measurement().innerText(), /target 95%/)
  await update(4, { lines: [], transcription: reference })
  await module8()
  assert.equal(await page.locator('.script-reference pre').innerText(), reference)
  await update(4, { lines: [], transcription: '' })
  await module8()
  assert.match(await page.locator('.script-reference').innerText(), /No reference text yet/)
  assert.match(await measurement().innerText(), /Measured —/)
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        results,
        captures,
        ctaInvariant: true,
        approvalUnchanged: true,
        noPreviewWrites: true,
        videoLinesAndTranscription: true,
        missingReference: true,
        invalidJson: true,
        locales: ['en', 'es', 'ja'],
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS module 8: v2 19/20=95%, CTA unchanged, v1 18/20=90% flagged; reference beside script; 3 viewports/locales; live JSON, missing reference, video lines/transcription, channel fallback, no writes/approval. Evidence:',
    directory,
  )
  await page.goto(back)
  await page.getByRole('navigation', { name: 'Channel navigation', exact: true }).waitFor()
  await page.evaluate(
    (entries) => entries.forEach(([key, value]) => localStorage.setItem(key, value)),
    authEntries,
  )
}
