import { pendingCount, sortTasks, taskMessages } from '../lib/tasks.js'
import { TaskEntry } from './TaskEntry.jsx'
import './tasks.css'

// The dashboard `Tasks`: the top level, so it gathers every channel's checklist in
// one place. It reads and writes the exact same documents as the channel screen —
// users/{uid}/channels/{cid}/tasks/{tid} — so a tick here and a tick there are the
// same write and the two views always agree. Only the tick is offered at this
// level; adding, editing and deleting a task stay in the channel that owns it.
//
// It stays deliberately small: one heading line with the count ("Tasks · 3 of 9"),
// then one tight line per task — a small box, the channel as a prefix and the title
// — with done rows struck through and dimmed. No per-channel headings and no cards,
// so the whole list, nine tasks and all, fits in a slice of a 375px phone instead
// of eating the screen. It still sits above Analytics.
export function TasksOverview({ groups = [], lang, busy, onToggle }) {
  const text = taskMessages[lang]
  const now = new Date()
  // One flat, one-line-per-task list: every channel in order, each channel's tasks
  // in slot order, carrying the channel as a prefix on the row.
  const rows = groups.flatMap((group) =>
    sortTasks(group.tasks).map((task) => ({ channel: group.channel, task })),
  )
  const total = rows.length
  const pending = pendingCount(
    rows.map((row) => row.task),
    now,
  )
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
          {rows.map(({ channel, task }) => (
            <TaskEntry
              key={`${channel.id}/${task.id}`}
              compact
              channelName={channel.name}
              task={task}
              lang={lang}
              busy={busy}
              onToggle={(item) => onToggle(channel.id, item)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
