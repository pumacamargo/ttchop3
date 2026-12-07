import { Fragment } from 'react'
import {
  groupBySlot,
  pendingCount,
  slotLabel,
  sortTasks,
  taskMessages,
  taskSlot,
} from '../lib/tasks.js'
import { TaskEntry } from './TaskEntry.jsx'
import './tasks.css'

// The dashboard `Tasks`: the top level, so it gathers every channel's checklist in
// one place. It reads and writes the exact same documents as the channel screen —
// users/{uid}/channels/{cid}/tasks/{tid} — so a tick here and a tick there are the
// same write and the two views always agree. Ticking, and moving a task between
// moments, are both offered at this level; adding, editing a title and deleting a
// task stay in the channel that owns it.
//
// It stays deliberately small: one heading line with the count ("Tasks · 3 of 9"),
// then the tasks grouped by moment — morning, afternoon, evening, then the ones
// with no moment — under the cheapest possible heading (a small, quiet line with
// the count, "Morning · 3"), one tight line per task with the channel as a small
// trailing label and a tiny moment picker. No cards, so the whole list fits in a
// slice of a 375px phone. It still sits above Analytics.
export function TasksOverview({ groups = [], lang, busy, onToggle, onUpdateSlot }) {
  const text = taskMessages[lang]
  const now = new Date()
  // One flat list: every channel in order, each channel's tasks in moment order,
  // carrying the channel as a small trailing label on the row. Then grouped by
  // moment across channels, so the top level reads as morning / afternoon / evening.
  const rows = groups.flatMap((group) =>
    sortTasks(group.tasks).map((task) => ({ channel: group.channel, task })),
  )
  const total = rows.length
  const pending = pendingCount(
    rows.map((row) => row.task),
    now,
  )
  const moments = groupBySlot(rows, (row) => taskSlot(row.task))
  return (
    <section id="tasks" className="card glass-card task-section task-compact">
      <h2 className="task-compact-head">
        {text.title}
        <span className="task-compact-count">
          {' · '}
          {pending} {text.of} {total}
        </span>
      </h2>
      {!total ? (
        <p className="empty-inline">{groups.length ? text.groupEmpty : text.dashboardEmpty}</p>
      ) : (
        <ul className="task-compact-list">
          {moments.map((moment) => (
            <Fragment key={moment.slot || 'none'}>
              <li className="task-group-head task-compact-group">
                {slotLabel(text, moment.slot)} · {moment.items.length}
              </li>
              {moment.items.map(({ channel, task }) => (
                <TaskEntry
                  key={`${channel.id}/${task.id}`}
                  compact
                  channelName={channel.name}
                  task={task}
                  lang={lang}
                  busy={busy}
                  onToggle={(item) => onToggle(channel.id, item)}
                  onUpdateSlot={(item, slot) => onUpdateSlot(channel.id, item, slot)}
                />
              ))}
            </Fragment>
          ))}
        </ul>
      )}
    </section>
  )
}
