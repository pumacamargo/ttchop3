import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { mediaMessages } from '../lib/media.js'
import { MediaViewer } from './media-viewer.jsx'
import './module-view.css'

// A single default-view thumbnail. Images render directly; videos behave like a
// GIF (muted, looping, no controls) and only play while they are in the viewport.
// Clicking opens the shared zoom viewer.
function Thumb({ file, label, onOpen }) {
  const [failed, setFailed] = useState(false)
  const video = useRef(null)
  useEffect(() => {
    if (file.kind !== 'video' || !video.current) return
    const element = video.current
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) element.play?.().catch(() => {})
          else element.pause?.()
        }
      },
      { threshold: 0.25 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [file.kind, file.url])
  return (
    <button
      type="button"
      className="module-media-thumb"
      aria-label={`${file.kind === 'video' ? label.play : label.open} ${file.name || label.title}`}
      onClick={onOpen}
    >
      {failed ? (
        <span className="media-failed">{label.failed}</span>
      ) : file.kind === 'video' ? (
        <video
          ref={video}
          src={file.url}
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setFailed(true)}
        />
      ) : (
        <img src={file.url} alt={file.name || ''} onError={() => setFailed(true)} />
      )}
      {file.kind === 'video' && !failed && (
        <Play className="module-media-play" size={18} aria-hidden="true" />
      )}
      {file.name && <span className="module-media-caption">{file.name}</span>}
      {file.tag && (
        <em className="module-media-tag" title={file.tag}>
          {file.tag}
        </em>
      )}
    </button>
  )
}

export function ModuleMediaStrip({ files, lang }) {
  const t = mediaMessages[lang]
  const [selected, setSelected] = useState(null)
  return (
    <>
      <div className="module-media-strip">
        {files.map((file, index) => (
          <Thumb
            key={`${file.url}-${index}`}
            file={file}
            label={t}
            onOpen={() => setSelected(file)}
          />
        ))}
      </div>
      {selected && <MediaViewer file={selected} lang={lang} onClose={() => setSelected(null)} />}
    </>
  )
}
