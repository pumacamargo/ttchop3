import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { mediaMessages } from '../lib/media.js'

// Shared zoom/lightbox used by the publication gallery and the module default
// views. Videos play with controls; images render full size.
export function MediaViewer({ file, lang, onClose }) {
  const t = mediaMessages[lang]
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
