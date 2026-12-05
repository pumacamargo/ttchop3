import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
// Explicit browser-only QA fixtures, not production media or Totocha data.
export async function verifyMedia(page, waitSaved) {
  const directory = process.env.QA_MEDIA_DIR || '/root/.cache/ttchop3-media'
  await mkdir(directory, { recursive: true })
  const image = await readFile(new URL('../public/logo-mark.png', import.meta.url))
  const fixture = `${directory}/test-pattern.mp4`
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x240:rate=24',
    '-t',
    '15',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-y',
    fixture,
  ])
  const video = await readFile(fixture)
  await page.route('https://ttchop3-qa.invalid/**', async (route) => {
    const clip = route.request().url().endsWith('.mp4')
    await route.fulfill({
      contentType: clip ? 'video/mp4' : 'image/png',
      body: clip ? video : image,
    })
  })
  await page
    .getByRole('navigation', { name: 'Modules', exact: true })
    .getByRole('button')
    .filter({ hasText: '2. Download media' })
    .click()
  const files = [
    ...Array.from({ length: 5 }, (_, i) => ({
      url: `https://ttchop3-qa.invalid/logo-${i}.png`,
      name: `QA logo ${i + 1}`,
      kind: 'image',
      width: 256,
      height: 256,
      bytes: image.length,
    })),
    {
      url: 'https://ttchop3-qa.invalid/clip.mp4',
      name: 'QA test pattern',
      kind: 'video',
      width: 320,
      height: 240,
      bytes: video.length,
    },
  ]
  await page.setViewportSize({ width: 375, height: 667 })
  await page.waitForTimeout(400)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.locator('.media-empty').waitFor()
  assert.equal(await page.locator('.media-thumbnail').count(), 0)
  await page.screenshot({ path: `${directory}/empty-375x667.png` })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByLabel('Media files', { exact: true }).fill(JSON.stringify(files))
  await page.getByLabel('Source URL', { exact: true }).fill('https://example.com/qa-reference')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.locator('.media-thumbnail').nth(5).waitFor()
  const contentURL = page.url()
  await page.reload()
  await page.locator('.media-thumbnail').nth(5).waitFor()
  assert.equal(page.url(), contentURL)
  await page
    .getByRole('navigation', { name: 'Modules', exact: true })
    .getByRole('button')
    .filter({ hasText: '2. Download media' })
    .click()
  assert.deepEqual(
    JSON.parse(await page.getByLabel('Media files', { exact: true }).inputValue()),
    files,
  )
  const results = []
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [1440, 900],
    [1280, 578],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      document.querySelector('.media-strip').scrollLeft = 0
    })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.media-thumbnail img')].every(
        (i) => i.complete && i.naturalWidth > 0,
      ),
    )
    const geometry = await page.evaluate(() => {
      const rect = (selector) => {
        const r = document.querySelector(selector).getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, width: r.width }
      }
      return {
        gallery: rect('.media-gallery'),
        editor: rect('.module-editor'),
        stripScrollable:
          document.querySelector('.media-strip').scrollWidth >
          document.querySelector('.media-strip').clientWidth,
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    assert.equal(geometry.overflow, false)
    assert.ok(geometry.gallery.bottom <= geometry.editor.top, 'Technical form follows gallery')
    assert.ok(geometry.gallery.bottom < height, 'Thumbnails immediately visible')
    if (width < 640) assert.equal(geometry.stripScrollable, true)
    const path = `${directory}/content-${width}x${height}.png`
    await page.screenshot({ path })
    results.push({ width, height, ...geometry, screenshot: path })
    console.log('PASS media layout', JSON.stringify(results.at(-1)))
  }
  await page.setViewportSize({ width: 375, height: 667 })
  await page.waitForTimeout(400)
  await page.locator('.media-thumbnail').first().click()
  await page.locator('.media-viewer[open] img').waitFor()
  await page.screenshot({ path: `${directory}/viewer-image-375x667.png` })
  await page.getByRole('button', { name: 'Close viewer', exact: true }).click()
  await page.locator('.media-thumbnail').first().click()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.media-viewer').count(), 0)
  await page.locator('.media-thumbnail').first().click()
  await page.locator('.media-viewer').click({ position: { x: 4, y: 4 } })
  assert.equal(await page.locator('.media-viewer').count(), 0)
  await page.locator('.media-thumbnail').last().click()
  await page.waitForFunction(() => {
    const v = document.querySelector('.media-viewer video')
    return v && !v.paused && v.currentTime > 0.2 && v.readyState >= 2 && v.controls
  })
  const start = await page.locator('.media-viewer video').evaluate((v) => v.currentTime)
  await page.waitForTimeout(500)
  const end = await page.locator('.media-viewer video').evaluate((v) => v.currentTime)
  assert.ok(end > start, 'Video is actually playing')
  await page.locator('.media-viewer video').hover()
  await page.screenshot({ path: `${directory}/viewer-video-playing-375x667.png` })
  await page.getByRole('button', { name: 'Close viewer', exact: true }).click()
  assert.equal(await page.locator('.media-viewer video').count(), 0)
  // Clean the disposable metadata so existing live-suite module fixtures remain independent.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByLabel('Media files', { exact: true }).fill('[]')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('pending')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.locator('.media-empty').waitFor()
  await writeFile(
    `${directory}/measurements.json`,
    JSON.stringify(
      {
        fixtures: 'Browser-only logo and ffmpeg test pattern; no production data',
        results,
        video: { start, end, controls: true },
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS media: saved files/reload, empty, scroll strip, image modal, close/button/backdrop/Escape, video time advances with controls',
    JSON.stringify({ start, end }),
  )
}
