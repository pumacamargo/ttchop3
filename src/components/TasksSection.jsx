import { useState } from 'react'
import { Check, Circle } from 'lucide-react'
import {
  doneToday,
  pendingCount,
  sortTasks,
  taskMessages,
  taskSlots,
  taskTitleLimit,
} from '../lib/tasks.js'
import './tasks.css'

// The channel's `Tasks` screen: a hand-kept checklist, nothing else. It is
// mobile first — one column, wrapping rows, full-width fields and 44px touch
// targets — and every write goes through the parent, which owns the Firestore
// save. The list is painted in slot order (morning, afternoon, daily) with the
// slot as a pill on each row; `pendingCount` feeds the heading badge.
export function TasksSection({ tasks, lang, busy, onCreate, onUpdate, onToggle, onRemove }) {
  const text = taskMessages[lang]
  const [addOpen, setAddOpen] = useState(false)
  const [editing, setEditing] = useState('')
  const now = new Date()
  const ordered = sortTasks(tasks)
  return (
    <div className="workspace-overview">
      <section id="tasks" className="card glass-card task-section">
        <div className="card-head">
          <h2>
            {text.title} <span className="badge">{pendingCount(tasks, now)}</span>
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
            {ordered.map((task) => {
              const done = doneToday(task, now)
              return (
                <li className={`task-entry ${done ? 'is-done' : ''}`} key={task.id}>
                  <button
                    type="button"
                    className="task-toggle"
                    aria-pressed={done}
                    aria-label={`${done ? text.markPending : text.markDone}: ${task.title}`}
                    disabled={busy}
                    onClick={() => onToggle(task)}
                  >
                    {done ? <Check size={18} /> : <Circle size={18} />}
                  </button>
                  <div className="task-body">
                    {editing === task.id ? (
                      <form
                        className="task-form task-edit"
                        onSubmit={(event) => {
                          event.preventDefault()
                          const data = new FormData(event.currentTarget)
                          onUpdate(task, { title: data.get('title'), slot: data.get('slot') })
                          setEditing('')
                        }}
                      >
                        <label>
                          {text.taskTitle}
                          <input
                            name="title"
                            required
                            maxLength={taskTitleLimit}
                            defaultValue={task.title}
                          />
                        </label>
                        <label>
                          {text.when}
                          <select aria-label={text.when} name="slot" defaultValue={task.slot}>
                            {taskSlots.map((slot) => (
                              <option key={slot} value={slot}>
                                {text[slot]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button disabled={busy}>{text.save}</button>
                        <button type="button" disabled={busy} onClick={() => setEditing('')}>
                          {text.cancel}
                        </button>
                      </form>
                    ) : (
                      <>
                        <p className="task-title">{task.title}</p>
                        <small className="task-meta">
                          <span className={`task-slot slot-${task.slot}`}>{text[task.slot]}</span>{' '}
                          <span className="task-state">
                            {done
                              ? `${text.doneToday} · ${formatDate(task.lastDoneAt, lang)}`
                              : `${text.pending}${
                                  task.lastDoneAt
                                    ? ` · ${text.lastDone}: ${formatDate(task.lastDoneAt, lang)}`
                                    : ''
                                }`}
                          </span>
                        </small>
                        <div className="task-actions">
                          <button type="button" disabled={busy} onClick={() => setEditing(task.id)}>
                            {text.edit}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (confirm(text.confirm)) onRemove(task)
                            }}
                          >
                            {text.remove}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

function formatDate(value, lang) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(lang)
}
