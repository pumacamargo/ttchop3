import { useState } from 'react'
import { pendingCount, sortTasks, taskMessages, taskSlots, taskTitleLimit } from '../lib/tasks.js'
import { TaskEntry } from './TaskEntry.jsx'
import './tasks.css'

// The channel's `Tasks` screen: a hand-kept checklist, nothing else. It is
// mobile first — one column, wrapping rows, full-width fields and 44px touch
// targets — and every write goes through the parent, which owns the Firestore
// save. The list is painted in slot order (morning, afternoon, daily) with the
// slot as a pill on each row; `pendingCount` feeds the heading badge. Each row is
// a shared `TaskEntry`, the same component the dashboard list reuses.
export function TasksSection({ tasks, lang, busy, onCreate, onUpdate, onToggle, onRemove }) {
  const text = taskMessages[lang]
  const [addOpen, setAddOpen] = useState(false)
  const ordered = sortTasks(tasks)
  return (
    <div className="workspace-overview">
      <section id="tasks" className="card glass-card task-section">
        <div className="card-head">
          <h2>
            {text.title} <span className="badge">{pendingCount(tasks, new Date())}</span>
          </h2>
          <button
            className="channel-new"
            aria-expanded={addOpen}
            aria-label={text.newTask}
            disabled={busy}
            onClick={() => setAddOpen((value) => !value)}
          >
            {addOpen ? text.cancel : text.newTask}
          </button>
        </div>
        <p className="muted">{text.help}</p>
        {addOpen && (
          <form
            className="task-form"
            onSubmit={(event) => {
              event.preventDefault()
              const form = event.currentTarget
              const data = new FormData(form)
              onCreate({ title: data.get('title'), slot: data.get('slot') })
              form.reset()
            }}
          >
            <label>
              {text.taskTitle}
              <input
                name="title"
                required
                maxLength={taskTitleLimit}
                placeholder={text.titlePlaceholder}
              />
            </label>
            <label>
              {text.when}
              <select aria-label={text.when} name="slot" defaultValue="daily">
                {taskSlots.map((slot) => (
                  <option key={slot} value={slot}>
                    {text[slot]}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={busy}>{text.addTask}</button>
          </form>
        )}
        {!ordered.length ? (
          <p className="empty-inline">{text.empty}</p>
        ) : (
          <ul className="task-list">
            {ordered.map((task) => (
              <TaskEntry
                key={task.id}
                task={task}
                lang={lang}
                busy={busy}
                onToggle={onToggle}
                onUpdate={onUpdate}
                onRemove={onRemove}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
