import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fields } from '../src/lib/fields.js'

// Called only inside live.mjs's disposable QA account/channel/publication.
export async function verifyCarousel(page, waitSaved) {
  const directory = process.env.QA_CAROUSEL_DIR || '/root/.cache/ttchop3-carousel'
  await mkdir(directory, { recursive: true })
  const moduleButton = (n) =>
    page
      .getByRole('navigation', { name: 'Modules', exact: true })
      .getByRole('button')
      .filter({ hasText: new RegExp(`^${n}\\.`) })
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await waitSaved()
  }
  const videoFields = ['Shots', 'Script lines', 'Transcription', 'Edit intervals']
  const originalVideo = {}
  for (const label of videoFields)
    originalVideo[label] = await page.getByLabel(label, { exact: true }).inputValue()
  const results = []
  async function screenshots(type) {
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('es')
    for (const [width, height] of [
      [375, 667],
      [1440, 900],
      [1280, 578],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => {
        window.scrollBy(
          0,
          document.querySelector('.module-editor').getBoundingClientRect().top - 70,
        )
      })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      const path = `${directory}/${type}-${width}x${height}.png`
      await page.screenshot({ path })
      await page.screenshot({
        path: `${directory}/${type}-${width}x${height}-full.png`,
        fullPage: true,
      })
      results.push({ type, width, height, path, overflow: false })
    }
    await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('en')
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  await screenshots('video')
  await moduleButton(3).click()
  await page.getByLabel('Media type', { exact: true }).selectOption('carousel')
  await save()
  await moduleButton(4).click()
  assert.equal(await page.getByLabel('Shots', { exact: true }).count(), 0)
  const editor = page.getByLabel('Carousel breakdown', { exact: true })
  const carousel = structuredClone(fields[4].find(([key]) => key === 'carousel')[5])
  // Synthetic analysis fixture; not a claim about a real reference or its measurements.
  Object.assign(carousel.format, {
    contentSlideCount: 2,
    width: 960,
    height: 1280,
    backgroundRepetition: 'QA: mismo fondo sintético en ambos slides',
  })
  Object.assign(carousel.format.commonTextStyle, {
    typography: 'QA sans',
    size: '48 px (fixture)',
    color: '#ffffff',
    box: 'sin caja',
    shadow: 'suave',
    alignment: 'centrada',
  })
  Object.assign(carousel.slides[0], {
    narrativeRole: 'hook',
    background: { description: 'QA: fondo sintético oscuro', repetition: 'Se repite en slide 2' },
    text: { original: 'QA: 原文', translation: 'QA: traducción de revisión' },
    style: { ...carousel.format.commonTextStyle },
    details: 'Fixture de prueba, sin media real',
  })
  carousel.slides.push({
    ...structuredClone(carousel.slides[0]),
    number: 2,
    narrativeRole: 'cierre-CTA',
    text: { original: 'QA: cierre original', translation: 'QA: cierre traducido' },
  })
  carousel.narrativeArc = { sequence: 'QA: gancho → cierre', hook: 'Slide 1', closing: 'Slide 2' }
  await editor.fill('{bad JSON')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'JSON:' }).waitFor()
  await editor.fill(JSON.stringify(carousel, null, 2))
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await save()
  const contentURL = page.url()
  await page.reload()
  await moduleButton(4).click()
  assert.equal(page.url(), contentURL)
  assert.equal(
    await page.getByRole('combobox', { name: 'Module status', exact: true }).inputValue(),
    'complete',
  )
  assert.deepEqual(JSON.parse(await editor.inputValue()), carousel)
  await screenshots('carousel')
  carousel.slides[0].text.original = 'QA: texto corregido a mano'
  await editor.fill(JSON.stringify(carousel, null, 2))
  await save()
  await page.reload()
  await moduleButton(4).click()
  assert.equal(
    JSON.parse(await editor.inputValue()).slides[0].text.original,
    'QA: texto corregido a mano',
  )
  assert.equal(
    await page.getByRole('combobox', { name: 'Module status', exact: true }).inputValue(),
    'complete',
  )
  await page.screenshot({ path: `${directory}/carousel-manual-correction.png`, fullPage: true })
  await moduleButton(3).click()
  await page.getByLabel('Media type', { exact: true }).selectOption('video')
  await save()
  await moduleButton(4).click()
  assert.equal(await editor.count(), 0)
  for (const label of videoFields) {
    const actual = await page.getByLabel(label, { exact: true }).inputValue()
    if (label === 'Transcription') assert.equal(actual, originalVideo[label])
    else assert.deepEqual(JSON.parse(actual), JSON.parse(originalVideo[label]))
  }
  await save()
  await page.reload()
  await moduleButton(4).click()
  assert.equal(
    await page.getByRole('combobox', { name: 'Module status', exact: true }).inputValue(),
    'complete',
  )
  // Read back carousel after a video save: hidden fields must survive switching type.
  await moduleButton(3).click()
  await page.getByLabel('Media type', { exact: true }).selectOption('carousel')
  await save()
  await moduleButton(4).click()
  assert.deepEqual(JSON.parse(await editor.inputValue()), carousel)
  await moduleButton(3).click()
  await page.getByLabel('Media type', { exact: true }).selectOption('video')
  await save()
  await moduleButton(4).click()
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        fixture: 'Disposable account only; no Totocha writes',
        results,
        carouselCompleteAfterReload: true,
        videoCompleteAfterReload: true,
        manualCorrectionAfterReload: carousel.slides[0].text.original,
        bothFormsPreserved: true,
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS carousel: both forms complete after reload; manual text correction persisted; JSON errors; type switching preserves hidden data; mobile/desktop/low-window screenshots',
    JSON.stringify(results),
  )
}
