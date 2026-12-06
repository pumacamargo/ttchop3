import { useState } from 'react'
import { Play } from 'lucide-react'
import { mediaMessages } from '../lib/media.js'
import { MediaViewer } from './media-viewer.jsx'
import './media.css'

function Preview({ file, label }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="media-failed">{label}</span>
  return file.kind === 'video' ? (
    <video src={file.url} muted playsInline preload="metadata" onError={() => setFailed(true)} />
  ) : (
    <img src={file.url} alt={file.name || ''} onError={() => setFailed(true)} />
  )
}
export function MediaGallery({ files, lang }) {
  const t = mediaMessages[lang]
  const [selected, setSelected] = useState(null)
  return (
    <section className="card glass-card media-gallery" aria-label={t.title}>
      <h2>{t.title}</h2>
      {files.length ? (
        <div className="media-strip">
          {files.map((file, index) => (
            <button
              key={`${file.url}-${index}`}
              className="media-thumbnail"
              aria-label={`${file.kind === 'video' ? t.play : t.open} ${file.name || `${t.title} ${index + 1}`}`}
              onClick={() => setSelected(file)}
            >
              <Preview file={file} label={t.failed} />
              {file.kind === 'video' && (
                <Play className="media-play" size={22} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      ) : (
        <p className="media-empty">{t.empty}</p>
      )}
      {selected && <MediaViewer file={selected} lang={lang} onClose={() => setSelected(null)} />}
    </section>
  )
}
