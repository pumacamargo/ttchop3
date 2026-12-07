import { useEffect, useState } from 'react'
import {
  fileNameFromPath,
  mappingFromRows,
  mappingMessages,
  mappingRows,
} from '../lib/recordings.js'
import './module-view.css'

// Module 7 editor widget: relate the recordings uploaded in module 5 to their shots.
// Nothing is typed as a path — each row is one recording already in Storage, and the
// producer only picks the shot, names the final file and marks who approved it. Rows
// whose file already has a mapping keep their manual edits and corrections.
export function ModuleMappingField({ project, lang, data, busy, onChange }) {
  const t = mappingMessages[lang] || mappingMessages.en
  const [rows, setRows] = useState(() => mappingRows(project, data.mapping))

  // Seed `mapping` once from what module 5 offers, so opening and saving module 7 does
  // not silently store an empty map. Manual edits after this are respected.
  useEffect(() => {
    const existing = Array.isArray(data.mapping) ? data.mapping : []
    if (rows.length && existing.length === 0) onChange(mappingFromRows(rows))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function commit(next) {
    setRows(next)
    onChange(mappingFromRows(next))
  }
  function updateField(index, key, value) {
    const next = rows.map((row, i) =>
      i === index ? { ...row, [key]: key === 'shot' && value !== '' ? Number(value) : value } : row,
    )
    commit(next)
  }
  function remove(index) {
    commit(rows.filter((_, i) => i !== index))
  }

  if (!rows.length)
    return (
      <fieldset className="module-mapping-field">
        <legend>{t.label}</legend>
        <small className="module-mapping-help">{t.help}</small>
        <p className="module-mapping-empty">
          {t.empty} {t.emptyHelp}
        </p>
      </fieldset>
    )

  return (
    <fieldset className="module-mapping-field">
      <legend>{t.label}</legend>
      <small className="module-mapping-help">{t.help}</small>
      <ul className="module-mapping-list">
        {rows.map((row, index) => (
          <li key={row.key} className={`module-mapping-row${row.legacy ? ' legacy' : ''}`}>
            <div className="module-mapping-recording">
              <span className="module-mapping-name">{row.name || fileNameFromPath(row.path)}</span>
              {row.legacy && <span className="module-mapping-tag">{t.legacy}</span>}
            </div>
            <div className="module-mapping-fields">
              <label>
                {t.shot}
                <select
                  aria-label={`${t.shot} ${index + 1}`}
                  value={row.shot === '' ? '' : String(row.shot)}
                  disabled={busy}
                  onChange={(event) => updateField(index, 'shot', event.target.value)}
                >
                  <option value="">{t.none}</option>
                  {row.shotOptions.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.finalName}
                <input
                  type="text"
                  aria-label={`${t.finalName} ${index + 1}`}
                  value={row.finalName || ''}
                  disabled={busy}
                  onChange={(event) => updateField(index, 'finalName', event.target.value)}
                />
              </label>
              <label>
                {t.approvedBy}
                <input
                  type="text"
                  aria-label={`${t.approvedBy} ${index + 1}`}
                  value={row.approvedBy || ''}
                  disabled={busy}
                  onChange={(event) => updateField(index, 'approvedBy', event.target.value)}
                />
              </label>
            </div>
            <button type="button" disabled={busy} onClick={() => remove(index)}>
              {t.remove}
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}
