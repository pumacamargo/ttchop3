import { useState } from 'react'
import { Check, Circle } from 'lucide-react'
import {
  doneToday,
  slotLabel,
  taskMessages,
  taskSlot,
  taskSlotOptions,
  taskTitleLimit,
} from '../lib/tasks.js'

// One task row. The channel `Tasks` screen paints the full row — the tick, the
// title, the moment and the day state — and adds the edit/delete controls when the
// screen owns those writes; editing the moment is a `<select>` in the row's form.
// The dashboard asks for `compact`: the same document drawn as one tight line,
// with the channel name as a small trailing label, the whole line as the tap
// target and a tiny moment `<select>` at the end so a task can be moved between
// moments from the top level too. Every write is delegated to the parent, which
// holds the Firestore save — this component never touches the database itself.
export function TaskEntry({
  task,
  lang,
  busy,
  onToggle,
  onUpdate,
  onRemove,
  onUpdateSlot,
  compact,
  channelName,
}) {
  const text = taskMessages[lang]
  const [editing, setEditing] = useState(false)
  const now = new Date()
  const done = doneToday(task, now)
  const slot = taskSlot(task)
  const canEdit = typeof onUpdate === 'function'
  const canRemove = typeof onRemove === 'function'
  const canMove = typeof onUpdateSlot === 'function'
  // The options every moment `<select>` offers: the three moments and "sin
  // momento". `text[option]` is the label; '' falls back to the "sin momento" copy.
  const options = taskSlotOptions.map((option) => (
    <option key={option || 'none'} value={option}>
      {slotLabel(text, option)}
    </option>
  ))

  // The dashboard row: one line, checkbox + title + the channel as a small trailing
  // label, and the moment picker. The button spans the line (a wide tap target)
  // while the visible mark stays tiny, so the block reads as a dense list and not
  // as a form.
  if (compact) {
    return (
      <li className={`task-compact-entry ${done ? 'is-done' : ''}`}>
        <button
          type="button"
          className="task-compact-toggle"
          aria-pressed={done}
          aria-label={`${done ? text.markPending : text.markDone}: ${task.title}`}
          disabled={busy}
          onClick={() => onToggle(task)}
        >
          <span className="task-compact-mark" aria-hidden="true">
            {done ? <Check size={13} /> : <Circle size={13} />}
          </span>
          <span className="task-compact-title">{task.title}</span>
          {channelName ? <span className="task-compact-channel">{channelName}</span> : null}
        </button>
        {canMove ? (
          <select
            className={`task-compact-slot slot-${slot || 'none'}`}
            aria-label={text.when}
            value={slot}
            disabled={busy}
            onChange={(event) => onUpdateSlot(task, event.target.value)}
          >
            {options}
          </select>
        ) : null}
      </li>
    )
  }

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
              <select aria-label={text.when} name="slot" defaultValue={slot}>
                {options}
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
              <span className={`task-slot slot-${slot || 'none'}`}>{slotLabel(text, slot)}</span>{' '}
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
