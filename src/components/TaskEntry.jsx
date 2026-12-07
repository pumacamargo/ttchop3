import { useState } from 'react'
import { Check, Circle } from 'lucide-react'
import { doneToday, taskMessages, taskSlots, taskTitleLimit } from '../lib/tasks.js'

// One task row, shared by the channel checklist and the dashboard list. It always
// paints the tick (the control that matters here), the title, the slot and the day
// state read from `doneToday`; the edit and delete controls only appear when the
// screen owns those writes, so the dashboard reuses the very same row and just
// omits them. Every write is delegated to the parent, which holds the Firestore
// save — this component never touches the database itself.
export function TaskEntry({ task, lang, busy, onToggle, onUpdate, onRemove }) {
  const text = taskMessages[lang]
  const [editing, setEditing] = useState(false)
  const now = new Date()
  const done = doneToday(task, now)
  const canEdit = typeof onUpdate === 'function'
  const canRemove = typeof onRemove === 'function'
  return (
    <li className={`task-entry ${done ? 'is-done' : ''}`}>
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
        {editing ? (
          <form
            className="task-form task-edit"
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              onUpdate(task, { title: data.get('title'), slot: data.get('slot') })
              setEditing(false)
            }}
          >
            <label>
              {text.taskTitle}
              <input name="title" required maxLength={taskTitleLimit} defaultValue={task.title} />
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
            <button type="button" disabled={busy} onClick={() => setEditing(false)}>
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
            {(canEdit || canRemove) && (
              <div className="task-actions">
                {canEdit && (
                  <button type="button" disabled={busy} onClick={() => setEditing(true)}>
                    {text.edit}
                  </button>
                )}
                {canRemove && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (confirm(text.confirm)) onRemove(task)
                    }}
                  >
                    {text.remove}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  )
}

function formatDate(value, lang) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(lang)
}
