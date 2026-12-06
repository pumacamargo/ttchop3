import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

import { verifyDashboard } from './dashboard.mjs'
import { currentChannelId, focusModule, waitForModules } from './session.mjs'

const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-hierarchy'
export async function verifyHierarchy(page) {
  await mkdir(directory, { recursive: true })
  const results = []
  const channel = currentChannelId(page)
  await page.locator('.level-navigation button').first().click()
  for (const level of ['dashboard', 'channel', 'content']) {
    if (level === 'channel') await page.locator('.channel-card').first().click()
    if (level === 'content') await page.locator('.publication-card').first().click()
    await page
      .locator(
        `nav[aria-label="${level === 'dashboard' ? 'Dashboard' : level === 'channel' ? 'Channel' : 'Content'} navigation"]`,
      )
      .waitFor()
    for (const [width, height] of [
      [1440, 900],
      [1280, 578],
      [390, 844],
      [375, 667],
      [360, 640],
      [360, 800],
      [667, 375],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => {
        scrollTo(0, 0)
        document.querySelector('aside > nav').scrollTop = 0
      })
      if (width < 640) {
        await page.getByRole('button', { name: 'Open menu', exact: true }).click()
        await page.locator('.shell.menu-open').waitFor()
        // The drawer slides in over 200ms and its visibility flips to visible at
        // once, so a half-open menu keeps its controls off-screen. Wait for the
        // real end state (translateX(0)) instead of trusting a fixed delay.
        await page.waitForFunction(() => {
          const aside = document.querySelector('#workspace-sidebar')?.getBoundingClientRect()
          return aside && aside.x >= -1
        })
      }
      await page.evaluate(() => document.fonts.ready)
      const layout = await page.evaluate(() => {
        const nav = document.querySelector('aside > nav').getBoundingClientRect()
        const account = document.querySelector('.account-panel').getBoundingClientRect()
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          navHeight: nav.height,
          navBottom: nav.bottom,
          accountTop: account.top,
          accountBottom: account.bottom,
          clippedControls: [...document.querySelectorAll('button, input, select, textarea')]
            .filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length)
            .filter((e) => {
              const r = e.getBoundingClientRect()
              return r.left < -1 || r.right > innerWidth + 1
            })
            .map((e) => ({
              text: e.textContent?.slice(0, 40),
              left: e.getBoundingClientRect().left,
              right: e.getBoundingClientRect().right,
            })),
        }
      })
      assert.equal(layout.overflow, false, `${level}/${width}: horizontal overflow`)
      assert.deepEqual(layout.clippedControls, [], `${level}/${width}: clipped controls`)
      assert.ok(layout.navHeight > 90, 'Usable scrollable menu')
      assert.ok(layout.navBottom <= layout.accountTop + 1, 'Menu never overlaps account')
      assert.ok(layout.accountBottom <= height + 1, 'Account inside viewport')
      const modules = page.getByRole('navigation', { name: 'Modules', exact: true })
      if (level !== 'content') {
        assert.equal(await modules.count(), 0)
        assert.equal(await page.getByText('Production pipeline', { exact: true }).count(), 0)
        assert.equal(await page.locator('.module-editor').count(), 0)
      } else {
        // The 17 rows are data driven: after the route change the project arrives
        // from Firestore in a later commit than the shell. Wait for the rows to
        // exist (never a fixed delay) before counting them.
        await waitForModules(page)
        assert.equal(await modules.getByRole('button').count(), 17)
        assert.equal(await modules.getByText('Required', { exact: false }).count(), 4)
        assert.ok((await modules.locator('.missing-input').count()) > 0)
        if (width >= 1280) {
          const firstModuleVisible = await modules
            .getByRole('button')
            .first()
            .evaluate((e) => {
              const r = e.getBoundingClientRect()
              const nav = e.closest('nav').getBoundingClientRect()
              return r.top >= nav.top && r.bottom <= nav.bottom
            })
          assert.ok(firstModuleVisible, 'Pipeline states visible without first scrolling the menu')
        }
      }
      // Only the sections that do not exist yet may be disabled in the menu. The
      // pipeline bulk chips are excluded on purpose: "All off" is legitimately
      // disabled while no module toggle is on, which depends on the publication
      // the QA lands on (the first card), so counting it made this check flaky.
      assert.equal(
        await page.locator('nav button:disabled:not(:has(.badge)):not(.pipeline-bulk-btn)').count(),
        0,
        'Future screens carry SOON badges',
      )
      const path = `${directory}/${level}-${width}x${height}.png`
      await page.screenshot({ path })
      if (level === 'content') {
        const nav = page.locator('aside > nav')
        await nav.hover()
        await page.mouse.wheel(0, 5000)
        await page.waitForTimeout(250)
        assert.ok(await nav.evaluate((e) => e.scrollTop > 0), 'Menu wheel scroll works')
        await focusModule(page, 17)
        await page.locator('.module-section h2').filter({ hasText: '17.' }).waitFor()
        await focusModule(page, 3)
        await page.getByLabel('Supplied script', { exact: true }).waitFor()
        // Finish drawer close before the next viewport and open action.
        await page.waitForTimeout(250)
      } else if (width < 640) {
        await page.keyboard.press('Escape')
      }
      if (width < 640) {
        await page.evaluate(() => scrollTo(0, 0))
        await page.screenshot({ path: `${directory}/${level}-${width}x${height}-page.png` })
      }
      results.push({ level, width, height, ...layout, screenshot: path })
      console.log(
        `PASS hierarchy ${level} ${width}x${height}: menu, no overflow, correct pipeline scope`,
      )
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    if (level === 'dashboard') {
      await verifyDashboard(page)
      assert.match(await page.locator('#analytics').innerText(), /not defined yet/)
      assert.equal(await page.locator('.channel-name').count(), 1)
      assert.equal(await page.locator('.platform-badge').innerText(), 'TikTok')
      assert.equal(await page.locator('#analytics strong, #analytics canvas').count(), 0)
      await page
        .getByRole('navigation', { name: 'Dashboard navigation' })
        .getByRole('button', { name: 'Analytics', exact: true })
        .click()
      await page.locator('.channel-card').first().click()
      await page
        .getByRole('navigation', { name: 'Channel navigation' })
        .getByRole('button', { name: 'Visual identity', exact: true })
        .click()
      assert.equal(await page.getByLabel('Platform', { exact: true }).inputValue(), 'tiktok')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.locator('.identity-form').waitFor({ state: 'detached' })
      await page.locator('.level-navigation button').first().click()
      await page.waitForFunction(
        () => document.querySelector('.channel-logo img')?.naturalWidth > 0,
      )
      await page.screenshot({ path: `${directory}/dashboard-logo-1440x900.png` })
    }
  }
  await writeFile(`${directory}/hierarchy.json`, JSON.stringify(results, null, 2))
  assert.equal(currentChannelId(page), channel)
}
