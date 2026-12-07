import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  dayKey,
  doneToday,
  mergeTask,
  pendingCount,
  slotOrder,
  sortTasks,
  taskFields,
  taskMessages,
  taskRecord,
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
  assert.match(block[1], /request\.resource\.data\.slot in \['morning','afternoon','daily'\]/)
  assert.match(block[1], /allow read, delete: if owner\(uid\)/)
  assert.match(block[1], /allow create, update: if owner\(uid\) && channelExists\(uid,cid\)/)
})

test('a task record is trimmed, capped and always carries a known slot', () => {
  const record = taskRecord({ title: `  ${'x'.repeat(300)}  `, slot: 'nonsense' })
  assert.equal(record.title.length, taskTitleLimit)
  assert.equal(record.slot, 'daily')
  assert.equal(record.lastDoneAt, '')
  assert.ok(record.createdAt && record.updatedAt)
  assert.throws(() => taskRecord({ title: '   ' }), /Task title/)
  assert.throws(() => taskRecord({}), /Task title/)
  assert.deepEqual(taskSlots, ['morning', 'afternoon', 'daily'])
  for (const slot of taskSlots) assert.equal(taskRecord({ title: 'x', slot }).slot, slot)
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

test('a task is done only on the day it was ticked, so a daily task resets itself', () => {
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

test('the list is painted in slot order and keeps the creation order inside a slot', () => {
  const tasks = [
    task({ id: 'd2', slot: 'daily', createdAt: '2026-12-06T00:00:02.000Z' }),
    task({ id: 'a1', slot: 'afternoon', createdAt: '2026-12-06T00:00:01.000Z' }),
    task({ id: 'm2', slot: 'morning', createdAt: '2026-12-06T00:00:03.000Z' }),
    task({ id: 'm1', slot: 'morning', createdAt: '2026-12-06T00:00:00.000Z' }),
    task({ id: 'd1', slot: 'daily', createdAt: '2026-12-06T00:00:01.000Z' }),
  ]
  assert.deepEqual(
    sortTasks(tasks).map((item) => item.id),
    ['m1', 'm2', 'a1', 'd1', 'd2'],
  )
  assert.deepEqual(slotOrder, { morning: 0, afternoon: 1, daily: 2 })
  assert.deepEqual(sortTasks([]), [])
  const source = tasks.slice()
  sortTasks(tasks)
  assert.deepEqual(tasks, source, 'sorting never mutates the list the caller owns')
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
  assert.equal(taskMessages.es.daily, 'Diaria')
})
