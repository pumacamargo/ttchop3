import { Fragment, useState } from 'react'
import {
  groupBySlot,
  pendingCount,
  slotLabel,
  sortTasks,
  taskMessages,
  taskSlots,
  taskTitleLimit,
} from '../lib/tasks.js'
import { TaskEntry } from './TaskEntry.jsx'
import './tasks.css'

// The channel's `Tasks` screen: a hand-kept checklist, nothing else. It is
// mobile first — one column, wrapping rows, full-width fields and 44px touch
// targets — and every write goes through the parent, which owns the Firestore
// save. The list is grouped by moment (morning, afternoon, evening, then the
// tasks without one), each group under a quiet, tiny heading that carries its
// count; `pendingCount` feeds the heading badge. Each row is a shared
// `TaskEntry`, the same component the dashboard list reuses.
export function TasksSection({ tasks, lang, busy, onCreate, onUpdate, onToggle, onRemove }) {
  const text = taskMessages[lang]
  const [addOpen, setAddOpen] = useState(false)
  const moments = groupBySlot(sortTasks(tasks))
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
              <select aria-label={text.when} name="slot" defaultValue="morning">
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
        {!tasks.length ? (
          <p className="empty-inline">{text.empty}</p>
        ) : (
          <ul className="task-list">
            {moments.map((moment) => (
              <Fragment key={moment.slot || 'none'}>
                <li className="task-group-head" aria-hidden="true">
                  {slotLabel(text, moment.slot)} · {moment.items.length}
                </li>
                {moment.items.map((task) => (
                  <TaskEntry
                    key={task.id}
                    task={task}
                    lang={lang}
                    busy={busy}
                    onUpdate={onUpdate}
                    onToggle={onToggle}
                    onRemove={onRemove}
                  />
                ))}
              </Fragment>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
