import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-redesign'
export async function captureGallery(page) {
  await mkdir(directory, { recursive: true })
  await page.locator('.reference-details').evaluate((e) => (e.open = false))
  await page.locator('[role="status"]').waitFor({ state: 'hidden' })
  const design = await page.evaluate(() => {
    const tokens = getComputedStyle(document.documentElement)
    return Object.fromEntries(
      ['--bg-space', '--bg-base', '--primary', '--accent', '--text-primary'].map((name) => [
        name,
        tokens.getPropertyValue(name).trim(),
      ]),
    )
  })
  assert.deepEqual(design, {
    '--bg-space': '#0e0e0e',
    '--bg-base': '#131313',
    '--primary': '#6d3bd7',
    '--accent': '#a855f7',
    '--text-primary': '#e5e2e1',
  })
  assert.equal(await page.locator('nav button > svg').count(), 16)
  assert.equal(await page.locator('nav .side-panel-badge').count(), 8)
  assert.equal(await page.locator('nav [aria-current="page"]').count(), 1)
  assert.equal(
    await page
      .locator('.brand img')
      .first()
      .evaluate((img) => img.complete && img.naturalWidth > 0),
    true,
  )
  await page.getByRole('navigation').getByRole('button').nth(2).click()
  for (const [name, width, height] of [
    ['desktop', 1440, 1000],
    ['mobile', 390, 844],
    ['landscape', 844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(async () => {
      await Promise.all(
        [...document.querySelectorAll('.publication-cover img')].map((img) => img.decode()),
      )
    })
    assert.equal(await page.locator('.publication-card').count(), 3)
    await page.locator('.publication-card').first().click()
    await page.evaluate(() => {
      scrollTo(0, 0)
      document.querySelector('nav').scrollTop = 0
    })
    await page.waitForTimeout(350)
    await page.screenshot({ path: `${directory}/ttchop3-${name}-content.png`, fullPage: false })
    if (width < 640) {
      await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await page.waitForTimeout(350)
      await page.locator('nav').evaluate((e) => (e.scrollTop = 0))
      await page.screenshot({ path: `${directory}/ttchop3-${name}-menu.png` })
      await page.keyboard.press('Shift+Tab')
      assert.equal(
        await page.evaluate(() =>
          document.getElementById('workspace-sidebar').contains(document.activeElement),
        ),
        true,
      )
      await page.keyboard.press('Escape')
      assert.equal(
        await page
          .getByRole('button', { name: 'Open menu', exact: true })
          .getAttribute('aria-expanded'),
        'false',
      )
    }
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
    console.log(`PASS visual gallery: ${name}, three loaded covers, real persisted QA publications`)
  }
  await page.locator('.reference-details').evaluate((e) => (e.open = true))
  await page.setViewportSize({ width: 1440, height: 900 })
}
