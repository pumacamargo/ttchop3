import { pendingCount, sortTasks, taskMessages } from '../lib/tasks.js'
import { TaskEntry } from './TaskEntry.jsx'
import './tasks.css'

// The dashboard `Tasks`: the top level, so it gathers every channel's checklist
// in one place, grouped by channel. It reads and writes the exact same documents
// as the channel screen — users/{uid}/channels/{cid}/tasks/{tid} — so a tick here
// and a tick there are the same write and the two views always agree. Only the
// tick is offered at this level; adding, editing and deleting a task stay in the
// channel that owns it. Every row is the shared `TaskEntry`, the same component
// the channel's `Tasks` screen paints.
export function TasksOverview({ groups = [], lang, busy, onToggle }) {
  const text = taskMessages[lang]
  const now = new Date()
  const total = groups.reduce((sum, group) => sum + pendingCount(group.tasks, now), 0)
  return (
    <section id="tasks" className="card glass-card task-section">
      <div className="card-head">
        <h2>
          {text.title} <span className="badge">{total}</span>
        </h2>
      </div>
      <p className="muted">{text.dashboardHelp}</p>
      {!groups.length ? (
        <p className="empty-inline">{text.dashboardEmpty}</p>
      ) : (
        groups.map((group) => (
          <div className="task-group" key={group.channel.id}>
            <h3 className="task-group-head">
              {group.channel.name} <span className="badge">{pendingCount(group.tasks, now)}</span>
            </h3>
            {!group.tasks.length ? (
              <p className="empty-inline">{text.groupEmpty}</p>
            ) : (
              <ul className="task-list">
                {sortTasks(group.tasks).map((task) => (
                  <TaskEntry
                    key={task.id}
                    task={task}
                    lang={lang}
                    busy={busy}
                    onToggle={(item) => onToggle(group.channel.id, item)}
                  />
                ))}
              </ul>
            )}
          </div>
        ))
      )}
    </section>
  )
}
