import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

// Runs on the disposable account used by live.mjs, never on an owner's session.
export async function verifyDashboard(page) {
  const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-compact'
  await mkdir(directory, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.locator('main > [role="status"]').waitFor({ state: 'hidden' })
  const results = []
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [360, 640],
    [1440, 900],
    [1280, 578],
  ]) {
    await page.setViewportSize({ width, height })
    // Let the responsive drawer's visibility/transform transition finish.
    await page.waitForTimeout(250)
    await page.evaluate(() => scrollTo(0, 0))
    const layout = await page.evaluate(() => {
      const rect = (selector) => {
        const { top, bottom, width, height } = document
          .querySelector(selector)
          .getBoundingClientRect()
        return { top, bottom, width, height }
      }
      return {
        avatar: rect('.channel-logo'),
        channels: rect('#channels'),
        analytics: rect('#analytics'),
        analyticsHeading: rect('#analytics h2'),
        tasks: rect('#analytics + section'),
        tasksHeading: rect('#analytics + section h2'),
        toolbar: rect('.mobile-toolbar'),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    assert.equal(layout.overflow, false)
    if (width < 640) {
      assert.ok(layout.avatar.top < 150, 'First avatar starts before y=150')
      assert.ok(layout.analytics.top < 320, 'Analytics starts before y=320')
      assert.ok(layout.tasksHeading.bottom < height, 'Tasks heading visible without scrolling')
      const language = page.getByRole('combobox', { name: 'Language', exact: true })
      for (const locale of ['es', 'ja', 'en']) {
        await language.selectOption(locale)
        assert.equal(
          await page.evaluate(() => {
            const brand = document.querySelector('.mobile-toolbar .brand').getBoundingClientRect()
            const selector = document.querySelector('.app-header select').getBoundingClientRect()
            const menu = document.querySelector('.mobile-toolbar button').getBoundingClientRect()
            const badge = document
              .querySelector('.channel-card .platform-badge')
              .getBoundingClientRect()
            const card = document.querySelector('.channel-card').getBoundingClientRect()
            return (
              menu.right <= brand.left &&
              brand.right < selector.left &&
              selector.right <= innerWidth &&
              menu.height >= 44 &&
              selector.height >= 44 &&
              badge.left >= card.left &&
              badge.right <= card.right &&
              badge.bottom <= card.bottom &&
              document.documentElement.scrollWidth <= innerWidth
            )
          }),
          true,
          `${locale}: toolbar controls and platform badge fit without overlap`,
        )
      }
      assert.equal(await page.locator('.channel-initial').first().innerText(), 'Q')
      assert.equal(layout.avatar.width, 60)
      assert.equal(layout.avatar.height, 60)
      assert.ok(layout.channels.bottom < height, 'Complete channels section above fold')
      assert.ok(
        layout.analyticsHeading.bottom < height,
        'Analytics heading visible without scrolling',
      )
    }
    const screenshot = `${directory}/compact-${width}x${height}.png`
    await page.screenshot({ path: screenshot })
    results.push({ width, height, ...layout, screenshot })
    console.log(
      `PASS compact ${width}x${height}: avatar y=${layout.avatar.top}, analytics y=${layout.analytics.top}`,
    )
  }
  // DOM-only layout fixtures: no extra Firestore data, metrics, or production actions.
  // Include long names and enough cards to require horizontal scrolling.
  await page.setViewportSize({ width: 360, height: 640 })
  try {
    await page.locator('.channel-grid').evaluate((grid) => {
      for (let i = 0; i < 5; i++) {
        const card = grid.firstElementChild.cloneNode(true)
        card.dataset.layoutFixture = 'true'
        card.querySelector('.channel-name').textContent = 'QA very long channel name for wrapping'
        grid.append(card)
      }
    })
    const grid = page.locator('.channel-grid')
    assert.ok(await grid.evaluate((e) => e.scrollWidth > e.clientWidth))
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
    const tops = await page
      .locator('.channel-grid .channel-logo')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
    assert.ok(
      tops.every((top) => top === tops[0]),
      'All avatars stay in one row',
    )
    await page.locator('.channel-card').last().focus()
    assert.ok(await grid.evaluate((e) => e.scrollLeft > 0), 'Keyboard focus scrolls to last card')
    await page.screenshot({ path: `${directory}/compact-horizontal-360x640.png` })
    console.log(
      'PASS compact horizontal: six layout fixtures, long names, no page overflow, keyboard scroll',
    )
  } finally {
    await page.locator('[data-layout-fixture]').evaluateAll((els) => els.forEach((e) => e.remove()))
    await page.locator('.channel-grid').evaluate((e) => {
      e.scrollLeft = 0
    })
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  await writeFile(`${directory}/compact.json`, JSON.stringify(results, null, 2))
}
