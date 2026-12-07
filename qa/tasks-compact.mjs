import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'

// Measures the dashboard `Tasks` block at 375x667 with twelve tasks spread over
// three channels and grouped into the three moments (morning, afternoon, evening),
// then leaves screenshots behind. The twelve tasks match Arturo's real load — three
// in the morning, six in the afternoon and three at night. It is version agnostic:
// it reads the same `#tasks` block that both the old and the compact layout paint,
// so the same run measures the "before" and the "after" of any density change, and
// it reports how much the moment headings cost.
//
// Nothing here is generated or published: a disposable account, three disposable
// channels and their twelve tasks, all deleted at the end of the CLI entry below.

const directory = process.env.QA_TASKS_COMPACT_DIR || '/root/.cache/ttchop3-tasks-compact'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const label = process.env.QA_LABEL || 'after'
const documents =
  'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'

// Three channels, twelve tasks total: three in the morning, six in the afternoon
// and three at night, so the measured block always shows all three groups with
// Arturo's real load. A few tasks are already ticked today, so the block always
// shows done and pending.
export const channelPlan = [
  {
    name: 'Totocha',
    tasks: [
      { title: 'Carrusel de la mañana', slot: 'morning', done: true },
      { title: 'Responder comentarios en la mañana', slot: 'morning', done: false },
      { title: 'Carrusel de la tarde', slot: 'afternoon', done: false },
      { title: 'Responder comentarios de la tarde', slot: 'afternoon', done: true },
    ],
  },
  {
    name: 'Hamaca Azul',
    tasks: [
      { title: 'Guion del reel', slot: 'morning', done: false },
      { title: 'Editar el carrusel', slot: 'afternoon', done: true },
      { title: 'Publicar la historia', slot: 'afternoon', done: false },
      { title: 'Revisar el alcance', slot: 'afternoon', done: false },
    ],
  },
  {
    name: 'Cacho Studio',
    tasks: [
      { title: 'Subir el borrador', slot: 'afternoon', done: false },
      { title: 'Revisar métricas', slot: 'evening', done: true },
      { title: 'Responder la comunidad', slot: 'evening', done: false },
      { title: 'Programar la historia', slot: 'evening', done: false },
    ],
  },
]

export async function measureDashboardTasks(page, { channels }) {
  await mkdir(directory, { recursive: true })
  const view = await page.context().newPage()
  const errors = []
  view.on('pageerror', (error) => errors.push(error.message))
  await view.setViewportSize({ width: 375, height: 667 })
  try {
    await view.goto(base)
    await view.locator('#tasks').waitFor({ timeout: 30000 })
    await view.waitForFunction(
      (expected) =>
        document.querySelectorAll('#tasks .task-entry, #tasks .task-compact-entry').length ===
        expected,
      12,
      { timeout: 30000 },
    )
    await view.evaluate(() => window.scrollTo(0, 0))
    const measure = await view.evaluate(() => {
      const block = document.querySelector('#tasks')
      const box = block.getBoundingClientRect()
      const rows = [...block.querySelectorAll('.task-entry, .task-compact-entry')].map((row) => {
        const rect = row.getBoundingClientRect()
        return { height: Math.round(rect.height * 100) / 100 }
      })
      return {
        height: Math.round(box.height * 100) / 100,
        width: Math.round(box.width * 100) / 100,
        rows: rows.length,
        rowHeights: rows.map((row) => row.height),
        done: block.querySelectorAll('.is-done').length,
        groups: block.querySelectorAll('.task-group-head').length,
        groupHeights: [...block.querySelectorAll('.task-group-head')].map(
          (group) => Math.round(group.getBoundingClientRect().height * 100) / 100,
        ),
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      }
    })
    const clipped = `${directory}/${label}-375x667.png`
    await view.locator('#tasks').screenshot({ path: clipped })
    const viewport = `${directory}/${label}-viewport-375x667.png`
    await view.screenshot({ path: viewport })
    console.log(
      `MEASURE ${label}: #tasks height=${measure.height}px (12 tasks, ${measure.done} done, ` +
        `rows=${measure.rows}, groups=${measure.groups}, ` +
        `groupHeights=${JSON.stringify(measure.groupHeights)}, ` +
        `rowHeights=${JSON.stringify(measure.rowHeights)}, overflow=${measure.overflow})`,
    )
    console.log(`SHOT ${label}: ${clipped}`)
    console.log(`SHOT ${label}: ${viewport}`)
    assert.equal(measure.rows, 12, 'twelve task rows are on screen')
    assert.equal(measure.groups, 3, 'the twelve tasks are grouped into the three moments')
    assert.equal(measure.overflow, false, 'no horizontal overflow at 375px')
    // The compact floor: a task row stays a 24-28px single line, the channel label
    // at the end does not change the row's height.
    assert.ok(
      measure.rowHeights.every((height) => height >= 24 && height <= 28),
      `every compact row stays 24-28px tall: ${JSON.stringify(measure.rowHeights)}`,
    )
    assert.deepEqual(errors, [], 'no page error while measuring the dashboard Tasks block')
    return measure
  } finally {
    await view.close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const apiKey = readFileSync(
    new URL('../extension/firebase-config.js', import.meta.url),
    'utf8',
  ).match(/apiKey:\s*['"]([^'"]+)['"]/)[1]
  if (!apiKey) throw new Error('extension/firebase-config.js has no apiKey')
  const identityToolkit = (path) =>
    `https://identitytoolkit.googleapis.com/v1/accounts:${path}?key=${apiKey}`
  const email = `ttchop3-qa-${randomUUID()}@example.com`
  const password = `Qa-${randomUUID()}!`
  const account = await fetch(identityToolkit('signUp'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  }).then(async (response) => {
    if (!response.ok) throw new Error(`Could not create the QA account (${response.status})`)
    return await response.json()
  })
  const channels = channelPlan.map((channel) => ({
    ...channel,
    id: `qa-compact-${randomUUID().slice(0, 8)}`,
  }))
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${account.idToken}`,
  }
  const today = new Date().toISOString()
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await page.goto(base)
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('navigation', { name: 'Dashboard navigation' }).waitFor()
    for (const channel of channels) {
      const created = await fetch(`${documents}/users/${account.localId}/channels/${channel.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          fields: {
            name: { stringValue: channel.name },
            platform: { stringValue: 'tiktok' },
            identity: { mapValue: { fields: {} } },
          },
        }),
      })
      if (!created.ok) throw new Error(`Could not create the QA channel (${created.status})`)
      for (const task of channel.tasks) {
        const written = await fetch(
          `${documents}/users/${account.localId}/channels/${channel.id}/tasks/${randomUUID()}`,
          {
            method: 'PATCH',
            headers: authHeaders,
            body: JSON.stringify({
              fields: {
                title: { stringValue: task.title },
                slot: { stringValue: task.slot },
                lastDoneAt: { stringValue: task.done ? today : '' },
                createdAt: { stringValue: today },
                updatedAt: { stringValue: today },
              },
            }),
          },
        )
        if (!written.ok) throw new Error(`Could not create the QA task (${written.status})`)
      }
    }
    await measureDashboardTasks(page, { channels })
    assert.deepEqual(errors, [])
  } finally {
    try {
      for (const channel of channels) {
        // Firestore has no cascade delete: clear the channel's sub-collections
        // (the tasks this run wrote) before removing the channel document itself.
        const base = `${documents}/users/${account.localId}/channels/${channel.id}`
        for (const sub of ['publications', 'references', 'products', 'tasks']) {
          const listed = await fetch(`${base}/${sub}`, { headers: authHeaders })
          if (!listed.ok) continue
          for (const document of (await listed.json()).documents || []) {
            await fetch(`https://firestore.googleapis.com/v1/${document.name}`, {
              method: 'DELETE',
              headers: authHeaders,
            })
          }
        }
        await fetch(base, { method: 'DELETE', headers: authHeaders })
      }
      await fetch(`${documents}/users/${account.localId}`, {
        method: 'DELETE',
        headers: authHeaders,
      })
      const publicHeaders = { 'Content-Type': 'application/json' }
      const deleted = await fetch(identityToolkit('delete'), {
        method: 'POST',
        headers: publicHeaders,
        body: JSON.stringify({ idToken: account.idToken }),
      })
      const gone = await fetch(identityToolkit('lookup'), {
        method: 'POST',
        headers: publicHeaders,
        body: JSON.stringify({ idToken: account.idToken }),
      }).then(async (response) => (response.ok ? !(await response.json()).users?.length : true))
      assert.equal(deleted.ok && gone, true, 'the disposable account is gone')
      console.log('PASS cleanup: disposable channels, tasks and Firebase Auth user deleted')
    } finally {
      await browser.close()
    }
  }
}
