import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { focusModule } from './session.mjs'

// Live check for the module 4 (Desmenuzar) default view on a carousel publication.
//
// Regression under test: moduleSummary only read data.shots/data.transcription for
// n === 4, so a carousel breakdown stored in data.carousel left the default view
// empty and ModuleSection painted "No data yet." while the breakdown sat hidden in
// Advanced. This script reproduces the exact stored shape reported for two real
// publications (Frases de Kakuei Tanaka: 10 slides; Rutina de energía femenina:
// 6 slides) inside a disposable QA account, opens module 4 and asserts the visible
// breakdown, then checks the video shape is untouched.
//
// The real publications live in owner-only accounts (Firestore rules: read is
// proprietor-only), so this harness reproduces their stored shape instead of writing
// to or reading the real channels. Disposable account, cleaned up at the end.

const directory = process.env.QA_MODULE4_DIR || '/root/.cache/ttchop3-module4-carousel'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext()
const page = await context.newPage()
const email = `ttchop3-qa-${randomUUID()}@example.com`
const password = `Qa-${randomUUID()}!`
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await mkdir(directory, { recursive: true })

async function waitSaved() {
  await page.waitForFunction(
    () =>
      ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled) &&
      (document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        document.querySelector('main > [role="alert"]')),
  )
  const alert = await page.locator('main > [role="alert"]').allTextContents()
  if (alert.length) throw new Error(`Save failed: ${alert.join('; ')}`)
  await page.waitForFunction(
    () => ![...document.querySelectorAll('button:not(nav button)')].some((b) => b.disabled),
  )
}

async function deleteAccount() {
  return page.evaluate(async () => {
    const local = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
    let user = local
    if (!user) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('firebaseLocalStorageDb')
        request.onsuccess = () => resolve(request.result)
        request.onerror = reject
      })
      const records = await new Promise((resolve, reject) => {
        const request = db
          .transaction('firebaseLocalStorage', 'readonly')
          .objectStore('firebaseLocalStorage')
          .getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = reject
      })
      db.close()
      user = records.find((record) => record.value?.stsTokenManager)?.value
    }
    if (!user) throw new Error('Disposable session not found')
    await fetch(
      `https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents/users/${user.uid}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` },
      },
    )
    const removed = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(user.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: user.stsTokenManager.accessToken }),
      },
    )
    return removed.ok
  })
}

const roles = [
  'hook',
  'definicion',
  'mecanismo',
  'tesis',
  'juicio',
  'consecuencia',
  'consejo',
  'mandato',
  'reencuadre',
  'cierre-CTA',
]
// Exact stored shape: format + slides[{number,narrativeRole,background,text,style,details}]
// + narrativeArc. Text is a synthetic QA fixture, not a claim about the real reference.
function carouselFixture(count) {
  const commonTextStyle = {
    typography: 'QA sans',
    size: '48 px (fixture)',
    lineSpacing: '1.2',
    color: '#ffffff',
    box: 'sin caja',
    shadow: 'suave',
    alignment: 'centrada',
    blockPosition: 'centro',
  }
  return {
    format: {
      contentSlideCount: count,
      width: 1080,
      height: 1350,
      backgroundRepetition: `QA: mismo fondo sintético en los ${count} slides`,
      commonTextStyle,
      extras: '',
      ignoredSlides: 'QA: el slide 11 repetía el cierre y no aporta',
    },
    slides: Array.from({ length: count }, (_, index) => ({
      number: index + 1,
      narrativeRole: roles[index % roles.length],
      background: { description: `QA: fondo sintético ${index + 1}`, repetition: 'Se repite' },
      text: {
        original: `QA: texto original del slide ${index + 1}\n(segunda línea de la fixture)`,
        translation: `QA: traducción de revisión del slide ${index + 1}`,
      },
      style: { ...commonTextStyle },
      details: '',
    })),
    narrativeArc: {
      sequence: 'QA: gancho → desarrollo → cierre',
      hook: 'Slide 1',
      closing: `Slide ${count}`,
    },
  }
}

const results = []
let channelId = ''
async function newPublicationWith(name, mediaType, module4Data) {
  const origin = new URL(page.url()).origin
  await page.goto(`${origin}/channel/${encodeURIComponent(channelId)}`)
  await page.getByRole('textbox', { name: 'New publication', exact: true }).waitFor()
  await page.getByRole('textbox', { name: 'New publication', exact: true }).fill(name)
  await page.getByRole('button', { name: 'New publication', exact: true }).click()
  await waitSaved()
  const id = new URL(page.url()).pathname.split('/').at(-1)
  assert.ok(id, 'publication id')
  // Module 3 declares the media type (and a reference so the publication is complete).
  await focusModule(page, 3)
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Media type', { exact: true }).selectOption(mediaType)
  await page
    .getByLabel('Reference URL / NAS path', { exact: true })
    .fill('https://www.tiktok.com/@qa/reference/1')
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await focusModule(page, 4)
  if (mediaType === 'carousel') {
    const editor = page.getByLabel('Carousel breakdown', { exact: true })
    await editor.fill(JSON.stringify(module4Data, null, 2))
  } else {
    await page.getByLabel('Transcription', { exact: true }).fill('QA: transcripción de video')
    await page.getByLabel('Shots', { exact: true }).fill(
      JSON.stringify(
        [
          {
            number: 1,
            timeRange: '0-3s',
            framing: 'medium',
            angle: '',
            movement: '',
            depthOfField: '',
            description: 'QA toma 1',
            frames: ['https://storage.example.com/qa-frame-01.png'],
          },
        ],
        null,
        2,
      ),
    )
  }
  await page.getByRole('combobox', { name: 'Module status', exact: true }).selectOption('complete')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  await page.reload()
  await page.getByRole('navigation', { name: 'Content navigation', exact: true }).waitFor()
  return id
}

async function inspectModule4(label) {
  const section = await focusModule(page, 4)
  const empty = await section.locator('.module-empty').count()
  const rowLabels = await section.locator('.module-rows dt').allTextContents()
  const rowValues = await section.locator('.module-rows dd').allTextContents()
  const paragraphs = await section.locator('.module-text').allTextContents()
  const media = await section.locator('.module-media-thumb').count()
  return { label, empty, rowLabels, rowValues, paragraphs, media, section }
}

async function shot(name) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate(() => {
    const section = document.querySelector('.module-section[data-module="4"]')
    if (section) window.scrollBy(0, section.getBoundingClientRect().top - 8)
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  assert.equal(overflow, false, `${name}: no horizontal overflow at 375px`)
  const path = `${directory}/${name}-375x667.png`
  await page.screenshot({ path })
  await page.screenshot({ path: `${directory}/${name}-375x667-full.png`, fullPage: true })
  results.push({ name, path, overflow })
}

let created = false
try {
  await page.goto(base)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await page.locator('#channels').getByRole('button', { name: 'New channel', exact: true }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA module 4 carousel channel')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await waitSaved()
  created = true
  channelId = new URL(page.url()).pathname.split('/').filter(Boolean)[1]
  assert.ok(channelId, 'channel id')
  await page.setViewportSize({ width: 1440, height: 900 })

  // Publication A: Frases de Kakuei Tanaka — 10 slides.
  await newPublicationWith('QA Frases de Kakuei Tanaka', 'carousel', carouselFixture(10))
  await page.setViewportSize({ width: 375, height: 667 })
  const a = await inspectModule4('kakuei-tanaka')
  assert.equal(a.empty, 0, '10-slide carousel must not show the empty notice')
  assert.equal(a.paragraphs.length, 10, 'one line per slide')
  assert.ok(a.paragraphs[0].includes('hook'))
  assert.ok(a.paragraphs[0].includes('QA: texto original del slide 1'))
  assert.ok(a.paragraphs[9].includes('QA: traducción de revisión del slide 10'))
  assert.ok(
    a.rowValues.some((value) => value === '10'),
    'contentSlideCount row',
  )
  assert.ok(
    a.rowValues.some((value) => value === '1080×1350'),
    'size row',
  )
  await shot('kakuei-tanaka')

  // Publication B: Rutina de energía femenina — 6 slides.
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPublicationWith('QA Rutina de energía femenina', 'carousel', carouselFixture(6))
  await page.setViewportSize({ width: 375, height: 667 })
  const b = await inspectModule4('rutina-energia')
  assert.equal(b.empty, 0, '6-slide carousel must not show the empty notice')
  assert.equal(b.paragraphs.length, 6, 'one line per slide')
  assert.ok(
    b.rowValues.some((value) => value === '6'),
    'contentSlideCount row',
  )
  await shot('rutina-energia')

  // Publication C: video shape must be untouched (shots -> media strip, no carousel lines).
  await page.setViewportSize({ width: 1440, height: 900 })
  await newPublicationWith('QA video control', 'video', null)
  await page.setViewportSize({ width: 375, height: 667 })
  const c = await inspectModule4('video-control')
  assert.equal(c.empty, 0, 'video with shots must not show the empty notice')
  assert.equal(c.media, 1, 'video keeps the shot thumbnail')
  assert.ok(c.paragraphs.some((p) => p.includes('QA: transcripción de video')))
  await shot('video-control')

  assert.deepEqual(errors, [])
  await writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        fixture:
          'Disposable QA account only; reproduces the stored shape of the two real carousels.',
        results,
        kakueiTanaka: { slides: 10, empty: a.empty, rows: a.rowValues, lines: a.paragraphs.length },
        rutinaEnergia: { slides: 6, empty: b.empty, rows: b.rowValues, lines: b.paragraphs.length },
        videoControl: { media: c.media, empty: c.empty },
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS module 4 carousel: 10- and 6-slide breakdowns are visible (no empty notice); video shots unchanged; 375x667 captures written',
    JSON.stringify(results),
  )
} finally {
  if (created) {
    const report = await deleteAccount().catch((error) => ({ error: String(error) }))
    console.log('cleanup:', JSON.stringify(report))
  }
  await browser.close()
}
