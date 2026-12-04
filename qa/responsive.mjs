import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

const sizes = [
  ['phone-small', 360, 800],
  ['phone-portrait', 390, 844],
  ['phone-landscape-small', 667, 375],
  ['phone-landscape', 844, 390],
  ['tablet-portrait', 768, 1024],
  ['tablet-landscape', 1024, 768],
  ['desktop', 1440, 900],
  ['desktop-wide', 1920, 1080],
]
const directory = process.env.QA_EVIDENCE_DIR || '/root/.cache/ttchop3-responsive'

// Exercise the real UI. No session, password, token or network trace is written.
export async function verifyResponsive(page, state) {
  await mkdir(directory, { recursive: true })
  const results = []
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    if (state === 'workspace' && width < 640)
      await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await page.waitForTimeout(300)
    const layout = await page.evaluate(() => {
      const rect = (selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect()
        return box ? { x: box.x, y: box.y, right: box.right, bottom: box.bottom } : null
      }
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        aside: rect('aside'),
        main: rect('.shell > main'),
        background: getComputedStyle(document.documentElement).backgroundColor,
        controls: [...document.querySelectorAll('input, select, textarea, button')]
          .filter(
            (element) =>
              !element.closest('nav') &&
              getComputedStyle(element).visibility !== 'hidden' &&
              element.getClientRects().length > 0,
          )
          .every((element) => {
            const box = element.getBoundingClientRect()
            return box.x >= 0 && box.right <= innerWidth + 1 && box.height >= 44
          }),
      }
    })
    assert.equal(layout.overflow, false, `${state}/${name}: page overflow`)
    assert.equal(layout.controls, true, `${state}/${name}: clipped or undersized control`)
    assert.equal(layout.background, 'rgb(14, 14, 14)')
    if (state === 'workspace') {
      const { aside, main } = layout
      if (width >= 640) {
        assert.ok(aside.right <= main.x + 1, `${name}: sidebar left of content`)
        assert.ok(Math.abs(aside.y - main.y) < 1, `${name}: columns aligned`)
      } else {
        assert.ok(aside.x === 0 && aside.right <= width, `${name}: mobile drawer on screen`)
      }
      const nav = page.getByRole('navigation', { name: 'Modules' })
      await nav.getByRole('button').last().click()
      await page.locator('.module-editor h2').filter({ hasText: '16.' }).waitFor()
      if (width < 640) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await nav.getByRole('button').nth(2).click()
      await page.getByLabel('Supplied script', { exact: true }).waitFor()
      await page.getByLabel('Supplied script', { exact: true }).fill('Responsive QA draft')
      assert.equal(
        await page.getByLabel('Supplied script', { exact: true }).inputValue(),
        'Responsive QA draft',
      )
      await page.evaluate(() => window.scrollTo(0, 0))
      if (width < 640) await page.getByRole('button', { name: 'Open menu', exact: true }).click()
      await page.locator('aside').evaluate((element) => {
        element.scrollTop = 0
      })
    }
    const path = `${directory}/${state}-${name}.png`
    await page.screenshot({ path })
    if (state === 'workspace') {
      if (width < 640) {
        await page.getByRole('button', { name: 'Close menu', exact: true }).last().click()
      } else await page.locator('nav [aria-current="page"]').scrollIntoViewIfNeeded()
      await page.locator('.module-editor').evaluate((element) => {
        window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 16)
      })
      await page.screenshot({ path: `${directory}/${state}-${name}-editor.png` })
    }
    results.push({ name, width, height, ...layout, screenshot: path })
    console.log(`PASS responsive ${state}: ${name} ${width}x${height}`)
  }
  await writeFile(`${directory}/${state}.json`, JSON.stringify(results, null, 2))
  await page.setViewportSize({ width: 1440, height: 900 })
}
