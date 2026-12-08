import { moduleNames } from '../lib/modules.js'
import { moduleSummary, moduleViewMessages } from '../lib/module-content.js'
import { ModuleMediaStrip } from './ModuleMedia.jsx'
import { ProductThumbnail } from './ProductThumbnail.jsx'
import './module-view.css'

// The stored breakdown HTML (module 4) is shown as a small, clickable line right where
// the breakdown is read — under the transcription (or the carousel slide lines). It only
// renders when the module actually stores an HTML URL, so there is never an empty hole.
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
  const product = summary.product || null
  const empty =
    !product &&
    !media.length &&
    !audio.length &&
    !links.length &&
    !rows.length &&
    !paragraphs.length &&
    !html
  return (
    <section id={`module-${n}`} data-module={n} className="card glass-card module-section">
      <h2>
        {n}. {moduleNames[lang][n - 1]}
      </h2>
      {/* Module 6: the product thumbnail leads the section, before its fields, in
          the standard view and the editor alike. Nothing is painted when empty. */}
      {product && <ProductThumbnail image={product.image} name={product.name} />}
      <div className="module-default">
        {media.length > 0 && (
          <div className="module-media-row">
            <ModuleMediaStrip files={media} lang={lang} />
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
        {html && <BreakdownHtmlLink html={html} label={t.breakdownHtml} />}
        {empty && <p className="module-empty">{t.empty}</p>}
      </div>
      <details className="module-advanced">
        <summary>{t.advanced}</summary>
        {children}
      </details>
    </section>
  )
}
