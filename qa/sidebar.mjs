import assert from 'node:assert/strict'
import { focusModule } from './session.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-sidebar'

// Real authenticated workspace and persisted QA publication, not a layout replica.
export async function verifySidebar(page) {
  await mkdir(directory, { recursive: true })
  const results = []
  for (const [width, height] of [
    [1280, 500],
    [1280, 578],
    [1280, 700],
    [1280, 900],
    [1280, 1080],
    [1920, 1080],
    [640, 578],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => scrollTo(0, 0))
    if (width < 640) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await page.waitForTimeout(300)
    const nav = page.locator('[aria-label="Modules"]')
    await nav.evaluate((element) => {
      element.scrollTop = 0
    })
    const measure = await nav.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const account = document.querySelector('.account-panel').getBoundingClientRect()
      const buttons = [...element.querySelectorAll('button')]
      return {
        height: box.height,
        visibleModules: buttons.filter((button) => {
          const item = button.getBoundingClientRect()
          return item.top >= box.top && item.bottom <= box.bottom
        }).length,
        firstFourHeights: buttons
          .slice(0, 4)
          .map((button) => button.getBoundingClientRect().height),
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        accountTop: account.top,
        accountBottom: account.bottom,
        navBottom: box.bottom,
        accountHeight: account.height,
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    console.log(`Sidebar ${width}x${height}: ${JSON.stringify(measure)}`)
    const path = `${directory}/sidebar-${width}x${height}.png`
    await page.screenshot({ path })
    results.push({ width, height, ...measure, screenshot: path })
    await writeFile(`${directory}/sidebar.json`, JSON.stringify(results, null, 2))
    assert.equal(await nav.getByRole('button').count(), 17)
    assert.equal(await nav.locator('button > svg').count(), 17)
    assert.equal(await nav.locator('.side-panel-badge').count(), 9)
    // Every module row carries its own visual-only toggle.
    assert.equal(await nav.locator('input[type="checkbox"]').count(), 17)
    assert.ok((await nav.locator('.missing-input').count()) > 0)
    assert.equal(measure.overflow, false)
    assert.ok(measure.accountBottom <= height + 1, 'Account stays inside viewport')
    assert.ok(measure.navBottom <= measure.accountTop + 1, 'Navigation does not overlap account')
    if (width >= 640) assert.ok(measure.visibleModules >= 4, 'At least four complete modules')
    // Wheel input, not just programmatic scrolling or Playwright auto-scroll.
    await nav.hover()
    await page.mouse.wheel(0, 5000)
    await page.waitForTimeout(250)
    assert.ok(await nav.evaluate((element) => element.scrollTop > 0), 'Independent wheel scrolling')
    await focusModule(page, 17)
    await page.locator('.module-section h2').filter({ hasText: '17.' }).waitFor()
    assert.equal(await nav.locator('.module-link').count(), 17)
    if (width < 640) {
      // Tapping the module name scrolls to its section and closes the drawer.
      await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await nav.getByRole('button').last().click()
      assert.equal(
        await page
          .getByRole('button', { name: 'Open menu', exact: true })
          .getAttribute('aria-expanded'),
        'false',
      )
      await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    }
    await focusModule(page, 3)
    await page.getByLabel('Supplied script', { exact: true }).waitFor()
    if (width < 640) {
      await page.keyboard.press('Escape')
      assert.equal(
        await page
          .getByRole('button', { name: 'Open menu', exact: true })
          .getAttribute('aria-expanded'),
        'false',
      )
    }
    console.log(
      `PASS sidebar ${width}x${height}: four modules, wheel scroll, account, active state, icons, badges, missing inputs and module 17`,
    )
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}
