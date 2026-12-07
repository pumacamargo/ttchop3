import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { deleteAllChannels, qaSession } from './session.mjs'

const directory = process.env.QA_DASHBOARD_TASKS_DIR || '/root/.cache/ttchop3-dashboard-tasks'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const documents =
  'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'

// The dashboard `Tasks`: the top level, so it must gather the checklist of EVERY
// channel, grouped by moment, and tick them from there against the same document
// the channel screen writes. This runs in a real browser at 375x667: it creates the
// two carousel tasks of Totocha and of Hamaca Azul through the channel screen,
// opens the dashboard, proves Tasks sits above Analytics, ticks a task from the
// dashboard and confirms it stayed ticked on the channel screen, then reads the
// copy in the three languages. The dashboard never moves a task between moments —
// that stays in the channel — so the run also proves the compact rows carry no
// moment selector and that a move made in the channel shows up on the dashboard.
// The screenshots it leaves behind are the evidence.
//
// Nothing here is generated, published or automated: only a disposable account
// (deleted at the end of the CLI entry below) and its two disposable channels.

// The two channels of the run, each with a morning and an afternoon carousel
// task. Same names as Arturo's real channels so the evidence reads like the real
// thing.
export const channelPlan = [
  {
    name: 'Totocha',
    tasks: [
      ['Carrusel de la mañana', 'morning'],
      ['Carrusel de la tarde', 'afternoon'],
    ],
  },
  {
    name: 'Hamaca Azul',
    tasks: [
      ['Carrusel de la mañana', 'morning'],
      ['Carrusel de la tarde', 'afternoon'],
    ],
  },
]

export async function verifyDashboardTasks(page, channels) {
  await mkdir(directory, { recursive: true })
  const origin = new URL(page.url()).origin
  const view = await page.context().newPage()
  const errors = []
  view.on('pageerror', (error) => errors.push(error.message))
  view.on('dialog', (dialog) => dialog.accept())
  await view.setViewportSize({ width: 375, height: 667 })
  // The dashboard is a flat compact list: each row carries its channel as a small
  // prefix, so a row is found by its channel text and then by its title.
  const row = (name, title) =>
    view.locator('#tasks .task-compact-entry').filter({ hasText: name }).filter({ hasText: title })
  const toggle = (name, title) => row(name, title).locator('.task-compact-toggle')
  const heading = async () =>
    (await view.locator('#tasks .task-compact-head').textContent()).replace(/\s+/g, ' ').trim()
  // How many of a channel's tasks the server already holds. The channel's own
  // listener paints a write the moment it is made locally; a full navigation right
  // after can tear the page down before Firestore flushes, so every seed confirms
  // the document on the server before the run moves on.
  async function serverTaskCount(channelId) {
    const session = await qaSession(view)
    const response = await fetch(`${documents}/users/${session.uid}/channels/${channelId}/tasks`, {
      headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
    })
    return ((await response.json()).documents || []).length
  }
  // The stored `lastDoneAt` of one task on the server, or null if it is unknown.
  async function serverTaskState(channelId, title) {
    const session = await qaSession(view)
    const response = await fetch(`${documents}/users/${session.uid}/channels/${channelId}/tasks`, {
      headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
    })
    const documents_ = (await response.json()).documents || []
    const found = documents_.find((d) => d.fields?.title?.stringValue === title)
    return found?.fields?.lastDoneAt?.stringValue ?? null
  }
  // A tick/un-tick must reach the server before the run navigates, or the other
  // screen would read the old document. Poll until the stored stamp matches.
  async function waitServerState(channelId, title, ok) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const value = await serverTaskState(channelId, title)
      if (value !== null && ok(value)) return
      await view.waitForTimeout(300)
    }
    throw new Error(`the tick did not reach the server: ${title}`)
  }
  // The stored `slot` of one task on the server, or null if it is unknown. Moving a
  // task between moments from the dashboard writes that same field on the server.
  async function serverTaskSlot(channelId, title) {
    const session = await qaSession(view)
    const response = await fetch(`${documents}/users/${session.uid}/channels/${channelId}/tasks`, {
      headers: { Authorization: `Bearer ${session.stsTokenManager.accessToken}` },
    })
    const rows = (await response.json()).documents || []
    const found = rows.find((d) => d.fields?.title?.stringValue === title)
    return found?.fields?.slot?.stringValue ?? null
  }
  async function waitServerSlot(channelId, title, ok) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const value = await serverTaskSlot(channelId, title)
      if (value !== null && ok(value)) return
      await view.waitForTimeout(300)
    }
    throw new Error(`the moment move did not reach the server: ${title}`)
  }
  async function addTask(channel, title, slot) {
    await view.goto(`${origin}/channel/${channel.id}/tasks`)
    await view.locator('section#tasks').waitFor()
    if (!(await view.locator('.task-form:not(.task-edit)').count()))
      await view.getByRole('button', { name: 'New task', exact: true }).click()
    const form = view.locator('.task-form:not(.task-edit)')
    await form.getByLabel('Task', { exact: true }).fill(title)
    await form.getByLabel('When', { exact: true }).selectOption(slot)
    const before = await view.locator('.task-entry').count()
    await form.getByRole('button', { name: 'Save task', exact: true }).click()
    await view.waitForFunction(
      (expected) => document.querySelectorAll('.task-entry').length === expected,
      before + 1,
      { timeout: 20000 },
    )
    const alerts = await view.locator('main > [role="alert"]').allTextContents()
    if (alerts.length) throw new Error(`Tasks save failed: ${alerts.join('; ')}`)
    const expected = before + 1
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if ((await serverTaskCount(channel.id)) >= expected) return
      await view.waitForTimeout(300)
    }
    throw new Error(`the task write did not reach the server: ${channel.id}`)
  }
  async function ticked(name, title, expected) {
    await view.waitForFunction(
      ([channelName, taskTitle, want]) => {
        const matches = [...document.querySelectorAll('#tasks .task-compact-entry')].find(
          (element) =>
            element.textContent.includes(channelName) && element.textContent.includes(taskTitle),
        )
        return (
          matches?.querySelector('.task-compact-toggle')?.getAttribute('aria-pressed') ===
          String(want)
        )
      },
      [name, title, expected],
      { timeout: 20000 },
    )
  }
  async function checkLayout(where) {
    const layout = await view.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      wide: [...document.querySelectorAll('#tasks button, #tasks input, #tasks select')].every(
        (element) => {
          const box = element.getBoundingClientRect()
          return box.x >= 0 && box.right <= innerWidth + 1
        },
      ),
      dense: [...document.querySelectorAll('#tasks .task-compact-entry')].every(
        (element) => element.getBoundingClientRect().height <= 30,
      ),
      order:
        document
          .querySelector('#tasks')
          .compareDocumentPosition(document.querySelector('#analytics')) & 4, // DOCUMENT_POSITION_FOLLOWING: analytics comes after tasks
    }))
    assert.equal(layout.overflow, false, `${where}: no horizontal overflow at 375px`)
    assert.equal(layout.wide, true, `${where}: no task control is clipped`)
    assert.equal(layout.dense, true, `${where}: every compact row is one tight line (<=30px)`)
    assert.ok(layout.order, `${where}: the Tasks card is rendered above Analytics`)
  }
  try {
    // Seed the two channels through their own Tasks screen (the app writes them).
    for (const channel of channels)
      for (const [title, slot] of channel.tasks) await addTask(channel, title, slot)

    // The dashboard brings them together as one compact flat list: four tight
    // rows, each carrying its channel as a prefix, and no per-channel headings.
    await view.goto(`${origin}/`)
    await view.locator('#tasks').waitFor()
    // The per-channel task listeners paint a commit after the channels themselves,
    // so wait for every row before asserting the list.
    await view.waitForFunction(
      (expected) => document.querySelectorAll('#tasks .task-compact-entry').length === expected,
      channels.length * 2,
      { timeout: 20000 },
    )
    assert.equal(
      await view.locator('#tasks .task-compact-entry').count(),
      4,
      'four tasks across two channels',
    )
    assert.equal(await view.locator('.task-group').count(), 0, 'no per-channel headings')
    for (const channel of channels) {
      const rows = view.locator('#tasks .task-compact-entry').filter({ hasText: channel.name })
      assert.equal(await rows.count(), 2, `${channel.name} shows its two tasks`)
      assert.ok(
        (await rows.first().locator('.task-compact-channel').textContent()).includes(channel.name),
        `${channel.name} rides on the row as a prefix`,
      )
    }
    // The rows are grouped by moment — morning, then afternoon — under the tiny
    // heading that carries each group's count.
    assert.deepEqual(await view.locator('#tasks .task-compact-group').allInnerTexts(), [
      'Morning · 2',
      'Afternoon · 2',
    ])
    // The one-line heading carries the count of what is still pending, of the total.
    assert.match(await heading(), /^Tasks · 4 of 4$/)
    await view.evaluate(() => window.scrollTo(0, 0))
    await checkLayout('dashboard')
    await view.screenshot({ path: `${directory}/dashboard-tasks-375x667.png` })
    // A second frame with the Analytics card in view, so the position shows in the
    // pixels too, not only in the DOM-order assertion above.
    await view.locator('#analytics').scrollIntoViewIfNeeded()
    await view.screenshot({ path: `${directory}/dashboard-tasks-above-analytics-375x667.png` })

    // Tick Totocha's morning carousel from the dashboard; it must read done there.
    await toggle('Totocha', 'Carrusel de la mañana').click()
    await ticked('Totocha', 'Carrusel de la mañana', true)
    assert.ok(
      await row('Totocha', 'Carrusel de la mañana').evaluate((el) =>
        el.classList.contains('is-done'),
      ),
      'the dashboard row is marked done',
    )
    // Done and pending are both counted: three of the four are still pending.
    assert.match(await heading(), /^Tasks · 3 of 4$/)
    // The tick must be on the server before the channel screen is opened.
    await waitServerState(channels[0].id, 'Carrusel de la mañana', (value) => value !== '')
    await view.evaluate(() => window.scrollTo(0, 0))
    await view.screenshot({ path: `${directory}/dashboard-tasks-done-375x667.png` })

    // The same document, seen from the channel screen: the tick carried over.
    await view.goto(`${origin}/channel/${channels[0].id}/tasks`)
    await view.locator('section#tasks').waitFor()
    await view.waitForFunction(
      () =>
        [...document.querySelectorAll('.task-entry')].some((element) =>
          element.textContent.includes('Carrusel de la mañana'),
        ),
      null,
      { timeout: 20000 },
    )
    assert.ok(
      await view
        .locator('.task-entry')
        .filter({ hasText: 'Carrusel de la mañana' })
        .first()
        .evaluate((el) => el.classList.contains('is-done')),
      'the tick from the dashboard shows on the channel screen',
    )
    // Untick from the channel and read it back on the dashboard: the reverse link.
    await view
      .locator('.task-entry')
      .filter({ hasText: 'Carrusel de la mañana' })
      .first()
      .locator('.task-toggle')
      .click()
    await view.waitForFunction(
      () =>
        [...document.querySelectorAll('.task-entry')].every(
          (element) =>
            !element.textContent.includes('Carrusel de la mañana') ||
            element.querySelector('.task-toggle')?.getAttribute('aria-pressed') === 'false',
        ),
      null,
      { timeout: 20000 },
    )
    // The un-tick must reach the server before the dashboard is opened again.
    await waitServerState(channels[0].id, 'Carrusel de la mañana', (value) => value === '')
    await view.goto(`${origin}/`)
    await view.locator('#tasks').waitFor()
    await ticked('Totocha', 'Carrusel de la mañana', false)

    // The dashboard is read-only about the moment: no row carries a picker.
    assert.equal(
      await view.locator('#tasks .task-compact-entry select').count(),
      0,
      'the dashboard rows carry no moment selector',
    )
    // Moving a task between moments lives in the channel now: do it there, then read
    // the new moment back on the dashboard.
    await view.goto(`${origin}/channel/${channels[0].id}/tasks`)
    await view.locator('section#tasks').waitFor()
    await view
      .locator('.task-entry')
      .filter({ hasText: 'Carrusel de la tarde' })
      .getByRole('button', { name: 'Edit', exact: true })
      .click()
    await view.locator('.task-edit').getByLabel('When', { exact: true }).selectOption('evening')
    await view
      .locator('.task-edit')
      .getByRole('button', { name: 'Save change', exact: true })
      .click()
    await waitServerSlot(channels[0].id, 'Carrusel de la tarde', (value) => value === 'evening')
    await view.goto(`${origin}/`)
    await view.locator('#tasks').waitFor()
    await view.waitForFunction(
      () => document.querySelectorAll('#tasks .task-compact-group').length === 3,
      null,
      { timeout: 20000 },
    )
    assert.deepEqual(await view.locator('#tasks .task-compact-group').allInnerTexts(), [
      'Morning · 2',
      'Afternoon · 1',
      'Evening · 1',
    ])
    await view.evaluate(() => window.scrollTo(0, 0))
    await view.screenshot({ path: `${directory}/dashboard-tasks-moments-375x667.png` })

    // The copy, not the user's titles, in the three languages, including the
    // compact count phrase (`of` / `de` / `/`).
    const language = view.getByRole('combobox', { name: 'Language', exact: true })
    for (const [code, word, count] of [
      ['es', 'Tareas', /^Tareas · 4 de 4$/],
      ['ja', 'タスク', /^タスク · 4 \/ 4$/],
      ['en', 'Tasks', /^Tasks · 4 of 4$/],
    ]) {
      await language.selectOption(code)
      await view.waitForFunction(
        (text) => document.querySelector('#tasks h2')?.textContent.includes(text),
        word,
        { timeout: 10000 },
      )
      assert.match(await heading(), count)
      assert.equal(await view.locator('#tasks .task-compact-entry').count(), 4)
    }

    assert.deepEqual(errors, [], 'no page error while using the dashboard Tasks view')
    console.log(
      'PASS live dashboard tasks: a compact read-only list of 4 tasks over 2 channels grouped by moment (morning/afternoon/evening) with no per-row moment selector, Tasks above Analytics, tick from the dashboard visible on the channel screen and back, a task moved between moments from the channel and seen on the dashboard, count copy in en/es/ja, 375x667 without overflow',
    )
  } finally {
    await view.close()
  }
}

// `node qa/dashboard-tasks.mjs` runs the whole check on its own: it creates a
// disposable account and two disposable channels, runs the view, then deletes
// everything. Credentials stay in memory only.
if (import.meta.url === `file://${process.argv[1]}`) {
  const apiKey = readFileSync(
    new URL('../extension/firebase-config.js', import.meta.url),
    'utf8',
  ).match(/apiKey: '([^']+)'/)?.[1]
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
    id: `qa-dash-${randomUUID().slice(0, 8)}`,
  }))
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${account.idToken}`,
  }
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
        headers,
        body: JSON.stringify({
          fields: {
            name: { stringValue: channel.name },
            platform: { stringValue: 'tiktok' },
            identity: { mapValue: { fields: {} } },
          },
        }),
      })
      if (!created.ok) throw new Error(`Could not create the QA channel (${created.status})`)
    }
    await verifyDashboardTasks(page, channels)
    assert.deepEqual(errors, [])
  } finally {
    try {
      await deleteAllChannels(page)
      await fetch(`${documents}/users/${account.localId}`, { method: 'DELETE', headers })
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
