import { useMemo, useState } from 'react'
import {
  closenessTarget,
  measureCloseness,
  referenceText,
  scriptClosenessMessages,
} from '../lib/script-closeness.js'
import './script-reference.css'

export function ScriptReferenceComparison({ project, channel, versions, lang }) {
  const t = scriptClosenessMessages[lang]
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 1001px)').matches)
  let parsed = versions
  let invalid = false
  try {
    if (typeof versions === 'string') parsed = JSON.parse(versions)
    if (parsed == null) parsed = []
    if (!Array.isArray(parsed)) throw new Error()
  } catch {
    invalid = true
    parsed = []
  }
  const index = selected < parsed.length ? selected : 0
  const script = typeof parsed[index]?.script === 'string' ? parsed[index].script : ''
  const reference = referenceText(project)
  const target = closenessTarget(project, channel)
  const result = useMemo(() => measureCloseness(reference, script), [reference, script])
  // Judge the raw fraction, never the rounded display value.
  const below = result && target !== null && result.percent < target
  return (
    <section className="script-comparison" aria-label={t.script}>
      <div className="script-measurement" aria-live="polite">
        <p className={below ? 'measurement-below' : ''} data-below={!!below}>
          <strong>
            {t.measured}{' '}
            {invalid || !result || !parsed.length
              ? '—'
              : `${new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(result.percent)}%`}{' '}
            / {t.target} {target === null ? t.unset : `${target}%`}
          </strong>
          {!invalid && result && parsed.length > 0 && target !== null && (
            <span> · {below ? t.below : t.meets}</span>
          )}
        </p>
        {!invalid && result && parsed.length > 0 && (
          <small>
            {result.retained} / {result.total} {t.count}
          </small>
        )}
        <small>{t.help}</small>
      </div>
      <div className="script-comparison-columns">
        <details
          className="script-reference"
          open={open}
          onToggle={(e) => setOpen(e.currentTarget.open)}
        >
          <summary>{t.reference}</summary>
          {result ? <pre>{reference}</pre> : <p>{t.missing}</p>}
        </details>
        <div className="script-preview">
          <label>
            {t.version}
            <select
              aria-label={t.version}
              value={index}
              onChange={(e) => setSelected(Number(e.target.value))}
              disabled={!parsed.length}
            >
              {!parsed.length && <option value={0}>—</option>}
              {parsed.map((version, i) => (
                <option key={i} value={i}>
                  {version?.id || `#${i + 1}`}
                </option>
              ))}
            </select>
          </label>
          {invalid ? (
            <p role="alert">{t.invalid}</p>
          ) : parsed.length ? (
            <pre>{script}</pre>
          ) : (
            <p>{t.empty}</p>
          )}
        </div>
      </div>
    </section>
  )
}
