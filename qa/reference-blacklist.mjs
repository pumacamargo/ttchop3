import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { currentChannelId } from './session.mjs'

const directory = process.env.QA_BLACKLIST_DIR || '/root/.cache/ttchop3-blacklist'

// Live check of the per-account blacklist inside the channel's Reference accounts
// section: add two posts by pasting full URLs, remove one, and confirm the
// account keeps its url/platform/tags. It runs in its own 375x667 page (same
// context, so the session is shared) to keep the main QA flow's viewport and
// state untouched; that page also yields the 375x667 screenshot.
export async function verifyReferenceBlacklist(page) {
  await mkdir(directory, { recursive: true })
  const channel = currentChannelId(page)
  const origin = new URL(page.url()).origin
  const view = await page.context().newPage()
  try {
    await view.setViewportSize({ width: 375, height: 667 })
    await view.goto(`${origin}/channel/${channel}/references`)
    await view.getByRole('heading', { name: 'Reference accounts', exact: true }).waitFor()
    const section = view
      .locator('section')
      .filter({ has: view.getByRole('heading', { name: 'Reference accounts', exact: true }) })
    const account = section.locator('.reference-account').first()
    await account.waitFor()
    const accountText = await account.locator('p').first().innerText()
    const [url, platform, tags] = accountText.split(' · ')
    assert.ok(url.startsWith('https://'), 'reference account keeps its url')
    assert.ok(platform.trim(), 'reference account keeps its platform')
    assert.ok(tags.includes('edited-reference'), 'reference account keeps its tags')

    await account.getByRole('button', { name: /^Blacklist/ }).click()
    const panel = account.locator('.blacklist-panel')
    await panel.waitFor()

    const posts = [
      {
        url: 'https://www.tiktok.com/@qa-reference-0/video/7000000000000000001',
        reason: 'already made',
      },
      {
        url: 'https://www.instagram.com/p/QAblacklist02/',
        reason: 'no me gusta',
      },
    ]
    for (const post of posts) {
      await panel.getByLabel('Post URL', { exact: true }).fill(post.url)
      await panel.getByLabel('Reason', { exact: true }).fill(post.reason)
      await panel.getByRole('button', { name: 'Add to blacklist', exact: true }).click()
      await view.getByText(post.reason, { exact: false }).first().waitFor()
    }
    assert.equal(await panel.locator('.blacklist-entry').count(), 2, 'two posts blacklisted')

    // 375x667 evidence with the blacklist open and both URLs visible, no overflow.
    assert.equal(
      await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'blacklist must not overflow at 375px',
    )
    await account.evaluate((element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 12)
    })
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/reference-blacklist-375x667.png` })

    // Remove one entry and confirm it is gone while the account survives.
    await panel
      .locator('.blacklist-entry')
      .first()
      .getByRole('button', { name: 'Remove', exact: true })
      .click()
    await view.waitForFunction(() => document.querySelectorAll('.blacklist-entry').length === 1)
    assert.equal(await panel.locator('.blacklist-entry').count(), 1, 'one post removed')
    const afterText = await account.locator('p').first().innerText()
    assert.equal(afterText, accountText, 'blacklist edits never drop url/platform/tags')
  } finally {
    await view.close()
  }
  console.log(
    'PASS live blacklist: add two posts, remove one, account url/platform/tags preserved, 375x667 no overflow',
  )
}
