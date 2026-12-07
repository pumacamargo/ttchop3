// A task lives INSIDE a channel document, never in a global collection:
//
//   users/{uid}/channels/{cid}/tasks/{tid}
//   { title, slot, lastDoneAt, createdAt, updatedAt }
//
// `slot` says WHEN the task is due — one of the three moments of the day
// (morning / afternoon / evening) — and `lastDoneAt` is the ISO instant it was
// last ticked, or '' when it never was. A task whose `slot` is '' has no moment
// yet ("sin momento"): that is where tasks written under the old `daily` value
// end up, waiting to be sorted from the app. A task is never "done for good":
// `doneToday` compares the local calendar day of the tick with today's, so the
// next morning the row reads as pending again and can be ticked once more. That
// is the whole mechanism — no timer, no background job, no reset write.
//
// Both screens group the list by moment (morning, afternoon, evening, then the
// tasks without one). The shape is a contract shared by two places; keep them in
// sync:
//   - this file (the app, which owns the UI and every write)
//   - firestore.rules (which validates every write)
// `tests/tasks.test.js` checks the field set against the rules text, and
// `scripts/seed-tasks.mjs` loads Arturo's first tasks with this same record.
//
// Nothing here runs anything: the checklist is ticked by hand.

export const taskSlots = ['morning', 'afternoon', 'evening']
// What the `<select>`s offer: the three moments and the empty "sin momento".
export const taskSlotOptions = [...taskSlots, '']
export const taskFields = ['title', 'slot', 'lastDoneAt', 'createdAt', 'updatedAt']
export const taskTitleLimit = 200
// The order the lists paint the moments in, and the order the seed script writes
// Arturo's tasks in: the three moments first, the tasks without one after.
export const slotOrder = { morning: 0, afternoon: 1, evening: 2, '': 3 }

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

// The moment of a task as a known value: one of the three moments, or '' when it
// has none — which is also where any leftover `daily` from the old model lands.
export function taskSlot(task) {
  return taskSlots.includes(task?.slot) ? task.slot : ''
}

// How a moment reads in the given language's copy. Anything unknown (including
// '') reads as "sin momento".
export function slotLabel(messages, slot) {
  return taskSlots.includes(slot) ? messages[slot] : messages.none
}

// The complete document. Every write (create, edit, tick) passes through here,
// so the app never stores a half-written task and the rules can validate the
// whole field set on every write. A slot that is not one of the three moments —
// a typo, or the old `daily` — is stored as '' ("sin momento"), never dropped.
export function taskRecord(input = {}, { now = new Date().toISOString() } = {}) {
  const title = text(input.title, taskTitleLimit)
  if (!title) throw new Error('Task title is required')
  return {
    title,
    slot: taskSlots.includes(input.slot) ? input.slot : '',
    lastDoneAt: text(input.lastDoneAt, 40),
    createdAt: text(input.createdAt, 40) || now,
    updatedAt: text(input.updatedAt, 40) || now,
  }
}

// Editing keeps every field the user did not touch, so fixing a title never
// clears today's tick nor the creation date.
export function mergeTask(task, patch) {
  return taskRecord({ ...task, ...patch })
}

// The local calendar day of an instant, as `YYYY-MM-DD`. Local, not UTC: a task
// is "today's" for the person looking at the screen, not for Greenwich.
export function dayKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// A task counts as done only on the day it was ticked; the next day it is
// pending again. A tick from an earlier day is remembered, never hidden.
export function doneToday(task, now = new Date()) {
  const key = dayKey(task?.lastDoneAt || '')
  return key !== '' && key === dayKey(now)
}

// Tick / untick. Ticking stamps the instant, unticking clears it, so the row
// simply starts the next day pending.
export function toggleDone(task, now = new Date()) {
  const stamp = now instanceof Date ? now.toISOString() : String(now)
  return mergeTask(task, { lastDoneAt: doneToday(task, now) ? '' : stamp })
}

// The order inside a moment: the creation order, so a new task always lands at
// the end of its group. (The moment order is the job of `groupBySlot`.)
function byCreatedThenTitle(a, b) {
  return (
    String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')) ||
    String(a?.title || '').localeCompare(String(b?.title || ''))
  )
}

// A flat list in moment order: morning, afternoon, evening, then the tasks with
// no moment. Inside a moment, the creation order.
export function sortTasks(tasks = []) {
  return tasks
    .slice()
    .sort(
      (a, b) =>
        (slotOrder[taskSlot(a)] ?? slotOrder['']) - (slotOrder[taskSlot(b)] ?? slotOrder['']) ||
        byCreatedThenTitle(a, b),
    )
}

// How many of the channel's tasks are still pending today, for the heading.
export function pendingCount(tasks = [], now = new Date()) {
  return tasks.filter((task) => !doneToday(task, now)).length
}

// Group a flat list by moment, in moment order, dropping the moments that hold
// nothing. `slotOf` reads the moment off an item, so the dashboard can group
// rows that carry their channel alongside the task. Each group keeps the order
// its items came in (hand `sortTasks` in first for creation order).
export function groupBySlot(items = [], slotOf = (item) => taskSlot(item)) {
  const buckets = new Map()
  for (const item of items) {
    const slot = slotOf(item)
    if (!buckets.has(slot)) buckets.set(slot, [])
    buckets.get(slot).push(item)
  }
  return [...buckets.keys()]
    .sort((a, b) => (slotOrder[a] ?? slotOrder['']) - (slotOrder[b] ?? slotOrder['']))
    .map((slot) => ({ slot, items: buckets.get(slot) }))
}

// The dashboard list: every channel with its own tasks, in the order the channels
// were handed in. A channel with no tasks keeps its (empty) group, so the top
// level always shows the same channels the user has. The tasks themselves are the
// same documents the channel screen reads, so nothing is copied or re-shaped.
export function groupTasks(channels = [], tasksByChannel = {}) {
  return channels.map((channel) => ({ channel, tasks: tasksByChannel?.[channel.id] || [] }))
}

export const taskMessages = {
  en: {
    title: 'Tasks',
    help: 'The channel checklist. Each task says when it is due — morning, afternoon or evening — and is ticked by hand; every task is pending again the next day. Nothing runs on its own here.',
    newTask: 'New task',
    taskTitle: 'Task',
    titlePlaceholder: 'Carousel in the morning',
    when: 'When',
    morning: 'Morning',
    afternoon: 'Afternoon',
    evening: 'Evening',
    none: 'No moment',
    addTask: 'Save task',
    save: 'Save change',
    cancel: 'Cancel',
    edit: 'Edit',
    remove: 'Delete',
    confirm: 'Delete this task?',
    empty: 'No tasks yet. Add the first one for this channel.',
    markDone: 'Mark as done',
    markPending: 'Mark as pending',
    doneToday: 'Done today',
    pending: 'Pending',
    lastDone: 'Last done',
    never: 'never',
    pendingToday: 'pending today',
    of: 'of',
    dashboardHelp:
      "Every channel's checklist in one place, grouped by moment — morning, afternoon and evening. Tick a task here and it is ticked in its channel too; every task is pending again the next day.",
    dashboardEmpty: 'No channels yet. Create a channel to start its checklist.',
    groupEmpty: 'This channel has no tasks yet.',
  },
  es: {
    title: 'Tareas',
    help: 'La lista de pendientes del canal. Cada tarea dice cuándo toca —mañana, tarde o noche— y se marca a mano; cada tarea vuelve a estar pendiente al día siguiente. Aquí nada se ejecuta solo.',
    newTask: 'Nueva tarea',
    taskTitle: 'Tarea',
    titlePlaceholder: 'Carrusel de la mañana',
    when: 'Cuándo',
    morning: 'Mañana',
    afternoon: 'Tarde',
    evening: 'Noche',
    none: 'Sin momento',
    addTask: 'Guardar tarea',
    save: 'Guardar cambio',
    cancel: 'Cancelar',
    edit: 'Editar',
    remove: 'Eliminar',
    confirm: '¿Eliminar esta tarea?',
    empty: 'Todavía no hay tareas. Agrega la primera de este canal.',
    markDone: 'Marcar hecha',
    markPending: 'Marcar pendiente',
    doneToday: 'Hecha hoy',
    pending: 'Pendiente',
    lastDone: 'Última vez',
    never: 'nunca',
    pendingToday: 'pendientes hoy',
    of: 'de',
    dashboardHelp:
      'Las listas de todos tus canales en un solo lugar, agrupadas por momento —mañana, tarde y noche—. Marca una tarea aquí y queda marcada también en su canal; cada tarea vuelve a estar pendiente al día siguiente.',
    dashboardEmpty: 'Todavía no hay canales. Crea un canal para empezar su lista.',
    groupEmpty: 'Este canal todavía no tiene tareas.',
  },
  ja: {
    title: 'タスク',
    help: 'チャンネルのやることリストです。各タスクはいつ行うかを示し（朝・昼・夜）、手でチェックします。どのタスクも翌日また未完了に戻ります。ここでは何も自動で実行しません。',
    newTask: '新しいタスク',
    taskTitle: 'タスク',
    titlePlaceholder: '午前のカルーセル',
    when: 'いつ',
    morning: '朝',
    afternoon: '昼',
    evening: '夜',
    none: '未設定',
    addTask: 'タスクを保存',
    save: '変更を保存',
    cancel: 'キャンセル',
    edit: '編集',
    remove: '削除',
    confirm: 'このタスクを削除しますか？',
    empty: 'タスクはまだありません。このチャンネルの最初のタスクを追加してください。',
    markDone: '完了にする',
    markPending: '未完了に戻す',
    doneToday: '今日完了',
    pending: '未完了',
    lastDone: '前回',
    never: 'なし',
    pendingToday: '今日の未完了',
    of: '/',
    dashboardHelp:
      '全チャンネルのやることリストを、時間帯（朝・昼・夜）ごとにまとめました。ここでチェックするとそのチャンネルでも完了になり、どのタスクも翌日また未完了に戻ります。',
    dashboardEmpty: 'チャンネルがまだありません。チャンネルを作成してリストを始めましょう。',
    groupEmpty: 'このチャンネルにはまだタスクがありません。',
  },
}
