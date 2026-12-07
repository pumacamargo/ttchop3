// A task lives INSIDE a channel document, never in a global collection:
//
//   users/{uid}/channels/{cid}/tasks/{tid}
//   { title, slot, lastDoneAt, createdAt, updatedAt }
//
// `slot` says WHEN the task is due (morning / afternoon / daily) and
// `lastDoneAt` is the ISO instant it was last ticked, or '' when it never was.
// A daily task is never "done for good": `doneToday` compares the local calendar
// day of the tick with today's, so the next morning the row reads as pending
// again and can be ticked once more. That is the whole mechanism — no timer, no
// background job, no reset write.
//
// The shape is a contract shared by two places; keep them in sync:
//   - this file (the app, which owns the UI and every write)
//   - firestore.rules (which validates every write)
// `tests/tasks.test.js` checks the field set against the rules text, and
// `scripts/seed-tasks.mjs` loads Arturo's first tasks with this same record.
//
// Nothing here runs anything: the checklist is ticked by hand.

export const taskSlots = ['morning', 'afternoon', 'daily']
export const taskFields = ['title', 'slot', 'lastDoneAt', 'createdAt', 'updatedAt']
export const taskTitleLimit = 200
// The order the list is painted in, and the order the seed script writes
// Arturo's tasks in: the two timed slots first, the plain daily ones after.
export const slotOrder = { morning: 0, afternoon: 1, daily: 2 }

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

// The complete document. Every write (create, edit, tick) passes through here,
// so the app never stores a half-written task and the rules can validate the
// whole field set on every write.
export function taskRecord(input = {}, { now = new Date().toISOString() } = {}) {
  const title = text(input.title, taskTitleLimit)
  if (!title) throw new Error('Task title is required')
  return {
    title,
    slot: taskSlots.includes(input.slot) ? input.slot : 'daily',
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

// The list order: morning, then afternoon, then the plain daily ones; inside a
// slot the creation order, so a new task always lands at the end of its group.
export function sortTasks(tasks = []) {
  return tasks
    .slice()
    .sort(
      (a, b) =>
        (slotOrder[a?.slot] ?? slotOrder.daily) - (slotOrder[b?.slot] ?? slotOrder.daily) ||
        String(a?.createdAt || '').localeCompare(String(b?.createdAt || '')) ||
        String(a?.title || '').localeCompare(String(b?.title || '')),
    )
}

// How many of the channel's tasks are still pending today, for the heading.
export function pendingCount(tasks = [], now = new Date()) {
  return tasks.filter((task) => !doneToday(task, now)).length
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
    help: 'The channel checklist. Each task says when it is due and is ticked by hand; a daily task is pending again the next day. Nothing runs on its own here.',
    newTask: 'New task',
    taskTitle: 'Task',
    titlePlaceholder: 'Carousel in the morning',
    when: 'When',
    morning: 'Morning',
    afternoon: 'Afternoon',
    daily: 'Daily',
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
      "Every channel's checklist in one place, grouped by channel. Tick a task here and it is ticked in its channel too; a daily task is pending again the next day.",
    dashboardEmpty: 'No channels yet. Create a channel to start its checklist.',
    groupEmpty: 'This channel has no tasks yet.',
  },
  es: {
    title: 'Tareas',
    help: 'La lista de pendientes del canal. Cada tarea dice cuándo toca y se marca a mano; una tarea diaria vuelve a estar pendiente al día siguiente. Aquí nada se ejecuta solo.',
    newTask: 'Nueva tarea',
    taskTitle: 'Tarea',
    titlePlaceholder: 'Carrusel de la mañana',
    when: 'Cuándo',
    morning: 'Mañana',
    afternoon: 'Tarde',
    daily: 'Diaria',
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
      'Las listas de todos tus canales en un solo lugar, agrupadas por canal. Marca una tarea aquí y queda marcada también en su canal; una tarea diaria vuelve a estar pendiente al día siguiente.',
    dashboardEmpty: 'Todavía no hay canales. Crea un canal para empezar su lista.',
    groupEmpty: 'Este canal todavía no tiene tareas.',
  },
  ja: {
    title: 'タスク',
    help: 'チャンネルのやることリストです。各タスクはいつ行うかを示し、手でチェックします。毎日のタスクは翌日また未完了に戻ります。ここでは何も自動で実行しません。',
    newTask: '新しいタスク',
    taskTitle: 'タスク',
    titlePlaceholder: '午前のカルーセル',
    when: 'いつ',
    morning: '午前',
    afternoon: '午後',
    daily: '毎日',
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
      '全チャンネルのやることリストをチャンネルごとにまとめました。ここでチェックするとそのチャンネルでも完了になり、毎日のタスクは翌日また未完了に戻ります。',
    dashboardEmpty: 'チャンネルがまだありません。チャンネルを作成してリストを始めましょう。',
    groupEmpty: 'このチャンネルにはまだタスクがありません。',
  },
}
