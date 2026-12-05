import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

import { verifyDashboard } from './dashboard.mjs'

const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-hierarchy'
export async function verifyHierarchy(page) {
  await mkdir(directory, { recursive: true })
  const results = []
  const channel = await page.getByRole('combobox', { name: 'Channel', exact: true }).inputValue()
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
      [360, 640],
      [360, 800],
      [667, 375],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => {
        scrollTo(0, 0)
        document.querySelector('aside > nav').scrollTop = 0
      })
      if (width < 640) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await page.waitForTimeout(300)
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
        assert.equal(await modules.getByRole('button').count(), 16)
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
      assert.equal(
        await page.locator('nav button:disabled:not(:has(.badge))').count(),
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
        await modules.getByRole('button').last().click()
        await page.locator('.module-editor h2').filter({ hasText: '16.' }).waitFor()
        if (width < 640) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
        await modules.getByRole('button').nth(2).click()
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
      await page
        .getByRole('navigation', { name: 'Dashboard navigation' })
        .getByRole('button', { name: 'Channels', exact: true })
        .click()
      await page.locator('.channel-card').first().click()
      await page
        .getByRole('navigation', { name: 'Channel navigation' })
        .getByRole('button', { name: 'Identity', exact: true })
        .click()
      await page.getByLabel('Logo URL / NAS path', { exact: true }).fill('/logo-mark.png')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByLabel('Logo URL / NAS path', { exact: true }).waitFor({ state: 'detached' })
      await page.locator('.level-navigation button').first().click()
      await page.waitForFunction(
        () => document.querySelector('.channel-logo img')?.naturalWidth > 0,
      )
      await page.screenshot({ path: `${directory}/dashboard-logo-1440x900.png` })
    }
  }
  await writeFile(`${directory}/hierarchy.json`, JSON.stringify(results, null, 2))
  assert.equal(
    await page.getByRole('combobox', { name: 'Channel', exact: true }).inputValue(),
    channel,
  )
}
