import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  dayKey,
  doneToday,
  groupBySlot,
  groupTasks,
  mergeTask,
  pendingCount,
  slotLabel,
  slotOrder,
  sortTasks,
  taskFields,
  taskMessages,
  taskRecord,
  taskSlot,
  taskSlotOptions,
  taskSlots,
  taskTitleLimit,
  toggleDone,
} from '../src/lib/tasks.js'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

// A task document as stored in the channel's `tasks` sub-collection.
const task = (overrides = {}) => ({
  id: 't_1',
  title: 'Carrusel de la mañana',
  slot: 'morning',
  lastDoneAt: '',
  createdAt: '2026-12-06T00:00:00.000Z',
  updatedAt: '2026-12-06T00:00:00.000Z',
  ...overrides,
})

test('the task document carries exactly the fields firestore.rules validates', () => {
  const block = read('firestore.rules').match(/match \/tasks\/\{tid\} \{([\s\S]*?)\n    \}/)
  assert.ok(block, 'firestore.rules defines the tasks sub-collection')
  assert.deepEqual(taskFields, ['title', 'slot', 'lastDoneAt', 'createdAt', 'updatedAt'])
  assert.deepEqual(Object.keys(taskRecord({ title: 'Carrusel' })), taskFields)
  for (const field of taskFields)
    assert.ok(
      block[1].includes(`request.resource.data.${field} `),
      `firestore.rules validates ${field}`,
    )
  assert.match(
    block[1],
    /request\.resource\.data\.slot in \['morning','afternoon','evening',''\]/,
    'the rules allow the three moments and the empty "sin momento"',
  )
  assert.match(block[1], /allow read, delete: if owner\(uid\)/)
  assert.match(block[1], /allow create, update: if owner\(uid\) && channelExists\(uid,cid\)/)
})

test('a task record is trimmed, capped and keeps only a known moment', () => {
  const record = taskRecord({ title: `  ${'x'.repeat(300)}  `, slot: 'nonsense' })
  assert.equal(record.title.length, taskTitleLimit)
  assert.equal(record.slot, '', 'an unknown slot becomes "sin momento"')
  assert.equal(taskRecord({ title: 'x', slot: 'daily' }).slot, '', 'the old `daily` becomes ""')
  assert.equal(record.lastDoneAt, '')
  assert.ok(record.createdAt && record.updatedAt)
  assert.throws(() => taskRecord({ title: '   ' }), /Task title/)
  assert.throws(() => taskRecord({}), /Task title/)
  assert.deepEqual(taskSlots, ['morning', 'afternoon', 'evening'])
  assert.deepEqual(taskSlotOptions, ['morning', 'afternoon', 'evening', ''])
  for (const slot of taskSlots) assert.equal(taskRecord({ title: 'x', slot }).slot, slot)
  assert.equal(taskRecord({ title: 'x', slot: '' }).slot, '')
})

test('a task slot reads as a known moment or as "sin momento"', () => {
  assert.equal(taskSlot(task({ slot: 'evening' })), 'evening')
  assert.equal(taskSlot(task({ slot: 'daily' })), '', 'the old daily reads as no moment')
  assert.equal(taskSlot(task({ slot: '' })), '')
  assert.equal(taskSlot({}), '')
  assert.equal(slotLabel(taskMessages.es, 'morning'), 'Mañana')
  assert.equal(slotLabel(taskMessages.es, 'evening'), 'Noche')
  assert.equal(slotLabel(taskMessages.es, ''), 'Sin momento')
})

test('editing a task keeps its creation date and the tick it already has', () => {
  const before = task({ lastDoneAt: '2026-12-06T09:00:00.000Z' })
  const after = mergeTask(before, { title: 'Carrusel de la tarde', slot: 'afternoon' })
  assert.equal(after.title, 'Carrusel de la tarde')
  assert.equal(after.slot, 'afternoon')
  assert.equal(after.createdAt, before.createdAt)
  assert.equal(after.lastDoneAt, before.lastDoneAt)
  assert.deepEqual(Object.keys(after), taskFields)
})

test('a task is done only on the day it was ticked, so it resets itself', () => {
  const morning = new Date(2026, 11, 6, 9, 0, 0)
  const evening = new Date(2026, 11, 6, 21, 0, 0)
  const tomorrow = new Date(2026, 11, 7, 8, 0, 0)
  assert.equal(dayKey(morning), '2026-12-06')
  assert.equal(dayKey(tomorrow), '2026-12-07')
  assert.equal(dayKey(''), '')
  assert.equal(dayKey('not a date'), '')
  assert.equal(doneToday(task(), morning), false)
  const ticked = toggleDone(task(), morning)
  assert.equal(ticked.lastDoneAt, morning.toISOString())
  assert.equal(doneToday(ticked, morning), true)
  // Same local day, hours later: still done. Next day: pending again, and it can
  // be ticked once more without any reset write.
  assert.equal(doneToday(ticked, evening), true)
  assert.equal(doneToday(ticked, tomorrow), false)
  const reticked = toggleDone(ticked, tomorrow)
  assert.equal(reticked.lastDoneAt, tomorrow.toISOString())
  assert.equal(doneToday(reticked, tomorrow), true)
  // Unticking clears the stamp and never touches anything else.
  const cleared = toggleDone(reticked, tomorrow)
  assert.equal(cleared.lastDoneAt, '')
  assert.equal(cleared.createdAt, reticked.createdAt)
  assert.deepEqual(Object.keys(cleared), taskFields)
})

test('the list is painted in moment order and keeps the creation order inside a moment', () => {
  const tasks = [
    task({ id: 'n2', slot: '', createdAt: '2026-12-06T00:00:02.000Z' }),
    task({ id: 'a1', slot: 'afternoon', createdAt: '2026-12-06T00:00:01.000Z' }),
    task({ id: 'm2', slot: 'morning', createdAt: '2026-12-06T00:00:03.000Z' }),
    task({ id: 'm1', slot: 'morning', createdAt: '2026-12-06T00:00:00.000Z' }),
    task({ id: 'e1', slot: 'evening', createdAt: '2026-12-06T00:00:05.000Z' }),
    task({ id: 'n1', slot: 'daily', createdAt: '2026-12-06T00:00:01.000Z' }),
  ]
  assert.deepEqual(
    sortTasks(tasks).map((item) => item.id),
    ['m1', 'm2', 'a1', 'e1', 'n1', 'n2'],
  )
  assert.deepEqual(slotOrder, { morning: 0, afternoon: 1, evening: 2, '': 3 })
  assert.deepEqual(sortTasks([]), [])
  const source = tasks.slice()
  sortTasks(tasks)
  assert.deepEqual(tasks, source, 'sorting never mutates the list the caller owns')
})

test('a flat list groups by moment, in order, dropping the empty moments', () => {
  const tasks = [
    task({ id: 'e1', slot: 'evening', createdAt: '2026-12-06T00:00:00.000Z' }),
    task({ id: 'm1', slot: 'morning', createdAt: '2026-12-06T00:00:00.000Z' }),
    task({ id: 'm2', slot: 'morning', createdAt: '2026-12-06T00:00:02.000Z' }),
    task({ id: 'n1', slot: 'daily', createdAt: '2026-12-06T00:00:01.000Z' }),
    task({ id: 'a1', slot: 'afternoon', createdAt: '2026-12-06T00:00:00.000Z' }),
  ]
  const groups = groupBySlot(sortTasks(tasks))
  assert.deepEqual(
    groups.map((group) => group.slot),
    ['morning', 'afternoon', 'evening', ''],
    'the three moments first, the tasks with no moment last',
  )
  assert.deepEqual(
    groups.map((group) => group.items.map((item) => item.id)),
    [['m1', 'm2'], ['a1'], ['e1'], ['n1']],
  )
  assert.deepEqual(groupBySlot([]), [], 'an empty list has no groups')
  // The dashboard flavour: read the moment off a row that wraps the task, so the
  // same helper groups rows that carry their channel alongside the task.
  const rows = [
    { task: task({ id: 'x', slot: 'evening' }) },
    { task: task({ id: 'y', slot: 'morning' }) },
  ]
  assert.deepEqual(
    groupBySlot(rows, (row) => taskSlot(row.task)).map((group) => group.slot),
    ['morning', 'evening'],
  )
})

test('pendingCount counts what is still pending today', () => {
  const today = new Date(2026, 11, 6, 12, 0, 0)
  const tasks = [
    task({ id: 'a', lastDoneAt: new Date(2026, 11, 6, 9, 0, 0).toISOString() }),
    task({ id: 'b', lastDoneAt: new Date(2026, 11, 5, 9, 0, 0).toISOString() }),
    task({ id: 'c' }),
  ]
  assert.equal(pendingCount(tasks, today), 2)
  assert.equal(pendingCount([], today), 0)
})

test('the tasks copy exists in three languages with the same keys', () => {
  for (const language of ['en', 'es', 'ja']) {
    assert.deepEqual(
      Object.keys(taskMessages[language]).sort(),
      Object.keys(taskMessages.en).sort(),
    )
    assert.ok(
      Object.values(taskMessages[language]).every(
        (value) => typeof value === 'string' && value.trim(),
      ),
    )
  }
  assert.equal(taskMessages.es.morning, 'Mañana')
  assert.equal(taskMessages.es.afternoon, 'Tarde')
  assert.equal(taskMessages.es.evening, 'Noche')
  assert.equal(taskMessages.en.evening, 'Evening')
  assert.equal(taskMessages.ja.evening, '夜')
  // "Sin momento" in the three languages, so the empty group always has a name.
  assert.equal(taskMessages.es.none, 'Sin momento')
  assert.equal(taskMessages.en.none, 'No moment')
  assert.equal(taskMessages.ja.none, '未設定')
  // The old model's `daily` slot is gone from the copy.
  assert.ok(!Object.keys(taskMessages.en).includes('daily'))
})

test('the dashboard groups every channel with its own tasks, empty channels included', () => {
  const channels = [
    { id: 'c1', name: 'Totocha' },
    { id: 'c2', name: 'Hamaca Azul' },
  ]
  const tasks = { c1: [task({ id: 't1' }), task({ id: 't2' })] }
  const groups = groupTasks(channels, tasks)
  assert.deepEqual(
    groups.map((group) => group.channel.id),
    ['c1', 'c2'],
    'the channels keep the order they were handed in',
  )
  assert.deepEqual(
    groups.map((group) => group.tasks.map((item) => item.id)),
    [['t1', 't2'], []],
    'a channel with no tasks keeps an empty group',
  )
  assert.deepEqual(groupTasks([], {}), [])
  assert.deepEqual(groupTasks(channels), [
    { channel: channels[0], tasks: [] },
    { channel: channels[1], tasks: [] },
  ])
})

test('the dashboard copy exists in three languages with the same keys', () => {
  for (const language of ['en', 'es', 'ja']) {
    for (const key of ['dashboardHelp', 'dashboardEmpty', 'groupEmpty', 'none']) {
      assert.equal(typeof taskMessages[language][key], 'string', `${language}.${key}`)
      assert.ok(taskMessages[language][key].trim(), `${language}.${key} is not empty`)
    }
  }
})

test('the dashboard Tasks view sits above Analytics and reuses the channel row', () => {
  const workspace = read('src/pages/Workspace.jsx')
  // Position: the dashboard renders the Tasks card before the Analytics card.
  assert.ok(workspace.includes('<TasksOverview'), 'the dashboard renders TasksOverview')
  assert.ok(
    workspace.indexOf('<TasksOverview') < workspace.indexOf('id="analytics"'),
    'Tasks comes before Analytics in the dashboard body',
  )
  // The dashboard menu entry is real now, not a `soon` placeholder.
  assert.ok(workspace.includes("['tasks', n.tasks],"), 'the dashboard Tasks entry is enabled')
  assert.ok(!workspace.includes("['tasks', n.tasks, true]"), 'the Tasks entry is no longer soon')
  assert.ok(!workspace.includes("section === 'tasks' && !channel"), 'Tasks is never a placeholder')
  // Both screens paint the very same row component.
  for (const file of ['src/components/TasksOverview.jsx', 'src/components/TasksSection.jsx'])
    assert.ok(read(file).includes('TaskEntry'), `${file} reuses the shared TaskEntry`)
})

test('both task lists group the rows by moment under the same tiny heading', () => {
  const section = read('src/components/TasksSection.jsx')
  const overview = read('src/components/TasksOverview.jsx')
  for (const [file, source] of [
    ['TasksSection', section],
    ['TasksOverview', overview],
  ]) {
    assert.ok(source.includes('groupBySlot'), `${file} groups the rows by moment`)
    assert.ok(source.includes('task-group-head'), `${file} paints the group heading`)
    assert.ok(
      source.includes('slotLabel') && source.includes('items.length'),
      `${file} labels the group and counts it`,
    )
  }
  // The channel list groups its own tasks; the dashboard groups across channels.
  assert.ok(section.includes('groupBySlot(sortTasks(tasks))'))
  assert.ok(overview.includes('groupBySlot(rows'))
  // The heading is the cheapest possible: the same small type as a row meta
  // (11px) in the channel, and smaller (10px, one 14px line) in the compact
  // dashboard list — never a section title.
  const css = read('src/components/tasks.css')
  assert.match(css, /\.task-group-head\s*\{[^}]*font-size:\s*11px/s)
  assert.match(css, /\.task-compact-list \.task-group-head\s*\{[^}]*font-size:\s*10px/s)
  assert.match(css, /\.task-compact-list \.task-group-head\s*\{[^}]*height:\s*14px/s)
})

test('the moment is editable from the channel row only, never from the dashboard', () => {
  const entry = read('src/components/TaskEntry.jsx')
  const overview = read('src/components/TasksOverview.jsx')
  const section = read('src/components/TasksSection.jsx')
  // The channel row is the one place a task changes its moment: the shared row
  // offers every moment in its own edit form (`name="slot"`), and the channel screen
  // owns that write through `onUpdate`.
  assert.ok(entry.includes('taskSlotOptions'), 'the row offers every moment option')
  assert.ok(entry.includes('name="slot"'), 'the channel edit form carries the moment field')
  assert.ok(
    entry.includes("onUpdate(task, { title: data.get('title'), slot: data.get('slot') })"),
    'saving the edit writes the title and the new moment',
  )
  assert.ok(section.includes('<TaskEntry'), 'the channel paints the shared row')
  assert.ok(section.includes('onUpdate={onUpdate}'), 'the channel owns the moment write')
  // The dashboard is read-only about the moment: it passes no moment writer, the
  // shared row has no dashboard moment writer, and the compact row paints no picker.
  assert.ok(!overview.includes('onUpdateSlot'), 'the dashboard passes no moment writer')
  assert.ok(!entry.includes('onUpdateSlot'), 'the shared row has no dashboard moment writer')
  assert.ok(!entry.includes('task-compact-slot'), 'the compact row carries no moment picker')
  // The workspace keeps the channel's writer and drops the dashboard one.
  const workspace = read('src/pages/Workspace.jsx')
  assert.ok(
    workspace.includes('async function updateTask(task, patch)'),
    'the channel writes a task',
  )
  assert.ok(!workspace.includes('updateDashboardTask'), 'the dashboard has no moment writer')
})

test('the dashboard Tasks is a compact one-line-per-task list', () => {
  const overview = read('src/components/TasksOverview.jsx')
  const entry = read('src/components/TaskEntry.jsx')
  const css = read('src/components/tasks.css')
  // Flat and dense: one line per task, no cards. The channel rides on the row as
  // a small trailing label instead of owning a header; the moment owns the (tiny)
  // heading.
  assert.ok(overview.includes('task-compact-list'), 'the dashboard paints the compact list')
  assert.ok(overview.includes('compact'), 'it asks the shared row for the compact shape')
  assert.ok(overview.includes('task-compact-group'), 'the compact block groups its rows by moment')
  assert.ok(
    overview.includes('channelName={channel.name}'),
    'the channel is passed to the row as its trailing label',
  )
  assert.ok(entry.includes('task-compact-channel'), 'the compact row paints the channel label')
  // The label is at the END of the row: painted AFTER the title, never before it.
  assert.ok(
    entry.indexOf('task-compact-title') < entry.indexOf('task-compact-channel'),
    'the channel label comes after the title on the compact row',
  )
  // The one-line heading carries the count as `pending of total`.
  assert.ok(overview.includes('text.of'), 'the heading reads the `of` copy')
  for (const language of ['en', 'es', 'ja']) {
    assert.equal(typeof taskMessages[language].of, 'string', `${language}.of`)
    assert.ok(taskMessages[language].of.trim(), `${language}.of is not empty`)
  }
  // The row is small on purpose: ~26px per line, one clipped line, never wrapping.
  assert.match(css, /\.task-compact-toggle\s*\{[^}]*height:\s*26px/s)
  assert.match(css, /\.task-compact-title\s*\{[^}]*white-space:\s*nowrap/s)
  // Done rows stay where they are and only dim, never vanish.
  assert.match(css, /\.task-compact-entry\.is-done \.task-compact-title\s*\{[^}]*line-through/s)
})

test('the compact channel label is small, trailing, and absent from the channel screen', () => {
  const css = read('src/components/tasks.css')
  const entry = read('src/components/TaskEntry.jsx')
  const section = read('src/components/TasksSection.jsx')
  // Trailing: the title grows first and pushes the channel to the end of the line.
  assert.match(css, /\.task-compact-title\s*\{[^}]*flex:\s*1 1 auto/s)
  // Small and quiet: 10px, clipped with an ellipsis, at the end of the row.
  assert.match(css, /\.task-compact-channel\s*\{[^}]*font-size:\s*10px/s)
  assert.match(css, /\.task-compact-channel\s*\{[^}]*text-overflow:\s*ellipsis/s)
  assert.ok(entry.indexOf('task-compact-title') < entry.indexOf('task-compact-channel'))
  // The channel screen never paints the channel name: there it is redundant.
  assert.ok(!section.includes('channelName'), 'the channel screen passes no channel name')
  assert.ok(!section.includes('task-compact-channel'))
})
