import { useRef, useState } from 'react'
import { htmlFieldMessages, moduleHtmlReference, validateHtml } from '../lib/module-html.js'
import { storageEnabled, uploadStorageAsset } from '../lib/identity-storage.js'

const formatSize = (bytes) => {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Module 4 editor widget: attach the breakdown HTML either by uploading a .html file
// (stored in this publication+module's Storage folder, URL saved in `data.html`) or by
// pasting an existing link. Supports replace and remove. No HTML is ever stored inline.
export function ModuleHtmlField({ project, channel, uid, lang, data, busy, onChange }) {
  const t = htmlFieldMessages[lang] || htmlFieldMessages.en
  const stored = data.html && typeof data.html === 'object' ? data.html : null
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const input = useRef(null)

  async function upload(file) {
    const problem = validateHtml(file)
    if (problem) {
      setError(t[problem === 'size' ? 'invalidSize' : 'invalidType'])
      return
    }
    if (!storageEnabled) {
      setError(t.unavailable)
      return
    }
    setError('')
    setUploading(true)
    try {
      const id = crypto.randomUUID()
      const reference = moduleHtmlReference(file, uid, channel.id, project.id, id)
      const { downloadUrl } = await uploadStorageAsset(reference, file)
      onChange({ url: downloadUrl, name: reference.name, size: reference.size })
    } catch {
      setError(t.failed)
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  function useLink() {
    const trimmed = link.trim()
    try {
      const protocol = new URL(trimmed).protocol
      if (!['http:', 'https:'].includes(protocol)) throw new Error()
    } catch {
      setError(t.invalidType)
      return
    }
    setError('')
    onChange({ url: trimmed, name: '', size: 0 })
    setLink('')
  }

  return (
    <fieldset className="module-html-field">
      <legend>{t.label}</legend>
      <small className="module-html-help">{t.help}</small>
      {stored?.url && (
        <p className="module-html-current">
          <a href={stored.url} target="_blank" rel="noreferrer" title={stored.url}>
            {stored.name || stored.url}
          </a>
          {stored.size ? (
            <span className="module-html-size"> {formatSize(stored.size)}</span>
          ) : null}
          <button type="button" disabled={busy || uploading} onClick={() => onChange(null)}>
            {t.remove}
          </button>
        </p>
      )}
      <label className="module-html-upload">
        {t.upload}
        <input
          ref={input}
          type="file"
          accept=".html,.htm,text/html"
          aria-label={t.upload}
          disabled={busy || uploading}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) upload(file)
          }}
        />
      </label>
      <div className="module-html-link-row">
        <label>
          {t.linkLabel}
          <input
            type="url"
            aria-label={t.linkLabel}
            placeholder={t.linkPlaceholder}
            value={link}
            disabled={busy || uploading}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <button type="button" disabled={busy || uploading || !link.trim()} onClick={useLink}>
          {t.useLink}
        </button>
      </div>
      {uploading && <small className="module-html-status">{t.uploading}</small>}
      {error && (
        <small role="alert" className="module-html-error">
          {error}
        </small>
      )}
    </fieldset>
  )
}
