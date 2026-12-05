import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, X } from 'lucide-react'
import { mediaMessages } from '../lib/media.js'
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
function Viewer({ file, t, onClose }) {
  const dialog = useRef(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const element = dialog.current
    element.showModal()
    element.querySelector('button').focus()
    return () => {
      element.close()
      document.body.style.overflow = overflow
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      ref={dialog}
      className="media-viewer"
      aria-label={file.name || t.title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <button className="media-close" aria-label={t.close} onClick={onClose}>
        <X size={22} />
      </button>
      {failed ? (
        <p role="status">{t.failed}</p>
      ) : file.kind === 'video' ? (
        <video src={file.url} autoPlay controls playsInline onError={() => setFailed(true)} />
      ) : (
        <img src={file.url} alt={file.name || t.title} onError={() => setFailed(true)} />
      )}
    </dialog>,
    document.body,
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
      {selected && <Viewer file={selected} t={t} onClose={() => setSelected(null)} />}
    </section>
  )
}
