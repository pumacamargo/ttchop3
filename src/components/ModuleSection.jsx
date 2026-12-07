import { moduleNames } from '../lib/modules.js'
import { moduleSummary, moduleViewMessages } from '../lib/module-content.js'
import { ModuleMediaStrip } from './ModuleMedia.jsx'
import './module-view.css'

// The stored breakdown HTML (module 4) is shown as a visible, clickable link next to
// the shots strip — never hidden in the notes and never an empty hole.
function BreakdownHtmlLink({ html, label }) {
  return (
    <a
      className="module-html-link"
      href={html.url}
      target="_blank"
      rel="noreferrer"
      title={html.name || ''}
    >
      {label} ↗
    </a>
  )
}

// One enabled module on the publication page: a short default view (the list)
// plus the technical editor collapsed under "Advanced". `children` is the
// existing module editor form, unchanged.
export function ModuleSection({ n, project, lang, children }) {
  const t = moduleViewMessages[lang]
  const summary = moduleSummary(n, project, lang)
  const media = summary.media || []
  const audio = summary.audio || []
  const links = summary.links || []
  const rows = summary.rows || []
  const paragraphs = summary.text || []
  const html = summary.html || null
  const empty =
    !media.length && !audio.length && !links.length && !rows.length && !paragraphs.length && !html
  return (
    <section id={`module-${n}`} data-module={n} className="card glass-card module-section">
      <h2>
        {n}. {moduleNames[lang][n - 1]}
      </h2>
      <div className="module-default">
        {(media.length > 0 || html) && (
          <div className="module-media-row">
            {media.length > 0 && <ModuleMediaStrip files={media} lang={lang} />}
            {html && <BreakdownHtmlLink html={html} label={t.breakdownHtml} />}
          </div>
        )}
        {audio.map((file) => (
          <audio
            key={file.url}
            className="module-audio"
            controls
            preload="metadata"
            src={file.url}
          />
        ))}
        {links.length > 0 && (
          <ul className="module-links">
            {links.map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noreferrer">
                  {link.label || link.url}
                </a>
              </li>
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <dl className="module-rows">
            {rows.map(([key, value]) => (
              <div key={key}>
                <dt>{t[key]}</dt>
                <dd>{key === 'status' ? t[value] || value : value}</dd>
              </div>
            ))}
          </dl>
        )}
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="module-text">
            {paragraph}
          </p>
        ))}
        {empty && <p className="module-empty">{t.empty}</p>}
      </div>
      <details className="module-advanced">
        <summary>{t.advanced}</summary>
        {children}
      </details>
    </section>
  )
}
