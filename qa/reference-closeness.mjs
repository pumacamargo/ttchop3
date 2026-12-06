import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { qaSession, currentChannelId, focusModule } from './session.mjs'
import { executeAction, decode } from '../scripts/project-action.mjs'
import { referenceClosenessMessages } from '../src/lib/reference-closeness.js'

// Only the freshly created disposable live.mjs account; never an existing session.
export async function verifyReferenceCloseness(page, waitSaved) {
  const directory = '/root/.cache/ttchop3-reference-closeness'
  await mkdir(directory, { recursive: true })
  const session = await qaSession(page)
  const authEntries = await page.evaluate(() =>
    Object.entries(localStorage).filter(([key]) => key.startsWith('firebase:authUser:')),
  )
  assert.match(session.email, /^ttchop3-qa-.*@example.com$/)
  const cid = currentChannelId(page)
  const channelURL = new URL(`/channel/${cid}`, page.url()).href
  const root = `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${session.uid}/channels/${cid}`
  async function read(suffix = '') {
    const result = await fetch(root + suffix, {
      headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
    })
    assert.equal(result.ok, true)
    return decode({ mapValue: { fields: (await result.json()).fields } })
  }
  const input = () => page.locator('input[name=referenceClosenessPercent]')
  async function identity() {
    await page.goto(`${channelURL}/identity`)
    await page.locator('.identity-form').waitFor()
  }
  async function save() {
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
  }
  const captures = []
  async function capture(scope) {
    for (const [width, height] of [
      [375, 667],
      [1440, 900],
      [1280, 578],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(300)
      await page.locator('.reference-closeness-field').evaluate((e) => {
        scrollBy(0, e.getBoundingClientRect().top - 100)
      })
      const metrics = await input().evaluate((e) => {
        const r = e.getBoundingClientRect()
        return {
          left: r.left,
          right: r.right,
          height: r.height,
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
      assert.equal(metrics.overflow, false)
      assert.ok(metrics.left >= 0 && metrics.right <= width && metrics.height >= 40)
      const path = `${directory}/${scope}-${width}x${height}.png`
      await page.screenshot({ path })
      captures.push({ scope, width, height, path, ...metrics })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  await identity()
  assert.equal(await input().inputValue(), '')
  await capture('channel-unset')
  for (const lang of ['es', 'ja', 'en']) {
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption(lang)
    await page.getByLabel(referenceClosenessMessages[lang].label, { exact: true }).waitFor()
    assert.ok(
      (await page.locator('.reference-closeness-field').innerText()).includes(
        referenceClosenessMessages[lang].help,
      ),
    )
  }
  await input().fill('101')
  assert.equal(await input().evaluate((e) => e.checkValidity()), false)
  await input().fill('95')
  await save()
  assert.equal((await read()).referenceClosenessPercent, 95)
  await identity()
  await page.reload()
  assert.equal(await input().inputValue(), '95')
  await capture('channel-95')
  await page.goto(channelURL)
  await page
    .getByRole('textbox', { name: 'New publication', exact: true })
    .fill('QA reference closeness')
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  const contentURL = page.url()
  const pid = new URL(contentURL).pathname.split('/').at(-1)
  await focusModule(page, 3)
  assert.equal(await input().inputValue(), '95')
  assert.equal((await read(`/publications/${pid}`)).modules[3].data.referenceClosenessPercent, 95)
  await capture('content-inherited-95')
  await input().fill('70')
  await save()
  assert.equal((await read()).referenceClosenessPercent, 95)
  assert.equal((await read(`/publications/${pid}`)).modules[3].data.referenceClosenessPercent, 70)
  await page.reload()
  assert.equal(page.url(), contentURL)
  await focusModule(page, 3)
  assert.equal(await input().inputValue(), '70')
  await capture('content-override-70')
  await identity()
  await input().fill('80')
  await save()
  await page.goto(contentURL)
  await focusModule(page, 3)
  assert.equal(await input().inputValue(), '70')
  const agent = await executeAction(
    { action: 'createPublication', channelId: cid, name: 'QA inherited agent value' },
    { TTCHOP3_UID: session.uid, TTCHOP3_ID_TOKEN: session.stsTokenManager.accessToken },
  )
  assert.equal(
    (await read(`/publications/${agent.id}`)).modules[3].data.referenceClosenessPercent,
    80,
  )
  await identity()
  await input().fill('0')
  await save()
  await identity()
  await page.reload()
  assert.equal(await input().inputValue(), '0')
  await input().fill('')
  await save()
  assert.equal((await read()).referenceClosenessPercent, null)
  await identity()
  await input().fill('95')
  await save()
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        channelStart: 95,
        contentInherited: 95,
        contentOverride: 70,
        channelAfterOverride: 95,
        contentAfterChannelChange: 70,
        agentInherited: 80,
        refresh: true,
        zeroAndUnset: true,
        captures,
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS reference closeness: Firestore read-back 95 inherited, content 70/channel 95 independent, channel change preserves 70, agent inherits 80, refresh restores route/value, explicit zero vs unset, 3 languages, screenshots in',
    directory,
  )
  await page.evaluate(
    (entries) => entries.forEach(([key, value]) => localStorage.setItem(key, value)),
    authEntries,
  )
}
