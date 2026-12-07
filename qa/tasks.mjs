import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { chromium } from '@playwright/test'
import { deleteAllChannels } from './session.mjs'

const directory = process.env.QA_TASKS_DIR || '/root/.cache/ttchop3-tasks'
const base = process.env.QA_URL || 'https://ttchop3.web.app'
const documents =
  'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents'

// The channel's `Tasks` screen, exercised in a real browser at 375x667: create the
// two carousel tasks of Totocha (morning and afternoon) and of Hamaca Azul, tick
// one as done and prove it survives a reload, edit a title, add and delete a task,
// and read the whole copy in the three languages. The screenshots it leaves behind
// are the acceptance evidence.
//
// Nothing here is generated, published or automated: the section is a checklist and
// the run only proves the checklist. The channels live in a disposable account that
// is deleted at the end of the CLI entry below.

// The two channels of the run, each with a morning and an afternoon carousel
// task. The names are Arturo's own channels so the evidence reads like the real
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

export async function verifyTasks(page, channels) {
  await mkdir(directory, { recursive: true })
  const origin = new URL(page.url()).origin
  // The main QA page keeps its own viewport; this screen is checked in its own
  // page so the 375x667 evidence is exact.
  const view = await page.context().newPage()
  const errors = []
  view.on('pageerror', (error) => errors.push(error.message))
  view.on('dialog', (dialog) => dialog.accept())
  await view.setViewportSize({ width: 375, height: 667 })
  const entry = (title) => view.locator('.task-entry', { hasText: title })
  const toggle = (title) => entry(title).locator('.task-toggle')
  const addForm = () => view.locator('.task-form:not(.task-edit)')
  async function saved(selector, count) {
    await view.waitForFunction(
      ([sel, expected]) => document.querySelectorAll(sel).length === expected,
      [selector, count],
      { timeout: 20000 },
    )
    const alerts = await view.locator('main > [role="alert"]').allTextContents()
    if (alerts.length) throw new Error(`Tasks save failed: ${alerts.join('; ')}`)
  }
  async function addTask(title, slot) {
    const before = await view.locator('.task-entry').count()
    if (!(await addForm().count()))
      await view.getByRole('button', { name: 'New task', exact: true }).click()
    await addForm().getByLabel('Task', { exact: true }).fill(title)
    await addForm().getByLabel('When', { exact: true }).selectOption(slot)
    await addForm().getByRole('button', { name: 'Save task', exact: true }).click()
    await saved('.task-entry', before + 1)
  }
  async function closeAdd() {
    if (await addForm().count()) await view.locator('#tasks .card-head button').first().click()
    await addForm().waitFor({ state: 'detached' })
  }
  async function ticked(title, expected) {
    await view.waitForFunction(
      ([title, expected]) => {
        const row = [...document.querySelectorAll('.task-entry')].find((element) =>
          element.textContent.includes(title),
        )
        return row?.querySelector('.task-toggle')?.getAttribute('aria-pressed') === String(expected)
      },
      [title, expected],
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
      tall: [...document.querySelectorAll('#tasks button')].every(
        (element) => element.getBoundingClientRect().height >= 44,
      ),
    }))
    assert.equal(layout.overflow, false, `${where}: no horizontal overflow at 375px`)
    assert.equal(layout.wide, true, `${where}: no control is clipped`)
    assert.equal(layout.tall, true, `${where}: every control is a 44px touch target`)
  }
  try {
    for (const [index, channel] of channels.entries()) {
      const first = index === 0
      await view.goto(`${origin}/channel/${channel.id}/tasks`)
      const section = view.locator('section#tasks')
      await section.waitFor()
      assert.ok(
        (await section.locator('h2').innerText()).includes('Tasks'),
        'the channel menu entry opens the Tasks screen',
      )
      assert.equal(await section.locator('.task-entry').count(), 0, 'the checklist starts empty')
      for (const [title, slot] of channel.tasks) await addTask(title, slot)
      for (const [title, slot] of channel.tasks) {
        assert.equal(await entry(title).locator('.task-slot').innerText(), slotLabel(slot))
        assert.ok(
          (await entry(title).locator('.task-state').innerText()).includes('Pending'),
          `${title} starts pending`,
        )
        assert.equal(await toggle(title).getAttribute('aria-pressed'), 'false')
      }
      // The list is painted in moment order: the morning task comes first.
      assert.deepEqual(
        await section.locator('.task-title').allInnerTexts(),
        channel.tasks.map(([title]) => title),
      )
      // Every moment the channel holds its own group, under a tiny heading that
      // carries the moment's label and its count.
      assert.deepEqual(await section.locator('.task-group-head').allInnerTexts(), [
        'Morning · 1',
        'Afternoon · 1',
      ])
      await closeAdd()
      await view.evaluate(() => window.scrollTo(0, 0))
      await checkLayout(channel.name)
      await view.screenshot({ path: `${directory}/tasks-${slug(channel.name)}-375x667.png` })
      if (!first) continue

      // Tick the morning carousel: the row stays where it is and says "Done today"
      // with the date. A reload proves the tick reached Firestore.
      await toggle('Carrusel de la mañana').click()
      await ticked('Carrusel de la mañana', true)
      assert.ok(
        await entry('Carrusel de la mañana').evaluate((el) => el.classList.contains('is-done')),
      )
      const state = await entry('Carrusel de la mañana').locator('.task-state').innerText()
      assert.match(state, /^Done today · /)
      await view.reload()
      await section.waitFor()
      await ticked('Carrusel de la mañana', true)
      assert.match(
        await entry('Carrusel de la mañana').locator('.task-state').innerText(),
        /Done today/,
      )
      assert.ok(
        (await section.locator('h2').innerText()).includes('1'),
        'the heading counts what is still pending',
      )
      await view.evaluate(() => window.scrollTo(0, 0))
      await view.screenshot({ path: `${directory}/tasks-totocha-done-375x667.png` })

      // Untick: back to pending, and the tick can be redone.
      await toggle('Carrusel de la mañana').click()
      await ticked('Carrusel de la mañana', false)
      assert.match(
        await entry('Carrusel de la mañana').locator('.task-state').innerText(),
        /^Pending/,
      )

      // Edit a title and its slot, then put them back.
      await entry('Carrusel de la tarde').getByRole('button', { name: 'Edit', exact: true }).click()
      const edit = view.locator('.task-edit')
      await edit.waitFor()
      await edit.getByLabel('Task', { exact: true }).fill('Carrusel de la tarde (QA)')
      await edit.getByLabel('When', { exact: true }).selectOption('evening')
      // Acceptance evidence: the channel row is the one place a moment is changed
      // now, so the open editor with its new moment is captured at 375x667.
      await view.locator('.task-edit').scrollIntoViewIfNeeded()
      await view.screenshot({ path: `${directory}/tasks-channel-moment-375x667.png` })
      await edit.getByRole('button', { name: 'Save change', exact: true }).click()
      await view.waitForFunction(
        () =>
          [...document.querySelectorAll('.task-title')].some(
            (element) => element.textContent === 'Carrusel de la tarde (QA)',
          ),
        null,
        { timeout: 20000 },
      )
      assert.equal(
        await entry('Carrusel de la tarde (QA)').locator('.task-slot').innerText(),
        'Evening',
      )
      await entry('Carrusel de la tarde (QA)')
        .getByRole('button', { name: 'Edit', exact: true })
        .click()
      await view
        .locator('.task-edit')
        .getByLabel('Task', { exact: true })
        .fill('Carrusel de la tarde')
      await view.locator('.task-edit').getByLabel('When', { exact: true }).selectOption('afternoon')
      await view
        .locator('.task-edit')
        .getByRole('button', { name: 'Save change', exact: true })
        .click()
      await view.waitForFunction(
        () =>
          [...document.querySelectorAll('.task-title')].some(
            (element) => element.textContent === 'Carrusel de la tarde',
          ),
        null,
        { timeout: 20000 },
      )

      // Add a third task and delete it: the list goes back to the two carousels.
      await addTask('Tarea de prueba', 'evening')
      assert.equal(await section.locator('.task-entry').count(), 3)
      await entry('Tarea de prueba').getByRole('button', { name: 'Delete', exact: true }).click()
      await saved('.task-entry', 2)

      // The same screen in the three languages: the copy, not the user's titles.
      const language = view.getByRole('combobox', { name: 'Language', exact: true })
      for (const [code, heading] of [
        ['es', 'Tareas'],
        ['ja', 'タスク'],
        ['en', 'Tasks'],
      ]) {
        await language.selectOption(code)
        await view.waitForFunction(
          (word) => document.querySelector('#tasks h2')?.textContent.includes(word),
          heading,
          { timeout: 10000 },
        )
        assert.equal(await section.locator('.task-entry').count(), 2)
      }
    }
    assert.deepEqual(errors, [], 'no page error while using the Tasks screen')
    console.log(
      'PASS live tasks: 2 carousel tasks in Totocha and 2 in Hamaca Azul, created by hand, slot order, tick that survives a reload, untick, title and slot edit, add and delete, copy in en/es/ja, 375x667 without overflow',
    )
  } finally {
    await view.close()
  }
}

function slotLabel(slot) {
  return { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' }[slot]
}

function slug(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// `node qa/tasks.mjs` runs the whole check on its own: it creates a disposable
// account and two disposable channels, runs the screen, then deletes everything.
// Credentials stay in memory only.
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
    id: `qa-tasks-${randomUUID().slice(0, 8)}`,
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
    await verifyTasks(page, channels)
    assert.deepEqual(errors, [])
  } finally {
    try {
      // Channels (and their tasks), the profile document and the Auth account.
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
