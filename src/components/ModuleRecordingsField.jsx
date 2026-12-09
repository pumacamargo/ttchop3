import { useEffect, useRef, useState } from 'react'
import {
  buildRecording,
  moduleRecordingReference,
  parseShotVariant,
  recordingMessages,
  validateVideo,
} from '../lib/recordings.js'
import { storageEnabled, uploadStorageAsset } from '../lib/identity-storage.js'
import './module-view.css'

const formatSize = (bytes) => {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
const formatDuration = (seconds) => {
  const total = Math.round(Number(seconds) || 0)
  if (!total) return ''
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return minutes ? `${minutes}:${String(rest).padStart(2, '0')}` : `${rest}s`
}
const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10)
}

// Reads resolution and duration from a video, in the browser, without uploading first.
// The metadata is what fills the recording entry automatically. Failures fall back to
// empty values (the upload is never blocked by a codec the browser cannot probe).
function probeVideo(url) {
  return new Promise((resolve) => {
    const element = document.createElement('video')
    element.preload = 'metadata'
    element.muted = true
    let settled = false
    const finish = (data) => {
      if (settled) return
      settled = true
      element.removeAttribute('src')
      element.load?.()
      resolve(data)
    }
    element.onloadedmetadata = () =>
      finish({
        width: element.videoWidth,
        height: element.videoHeight,
        duration: Number.isFinite(element.duration) ? element.duration : 0,
      })
    element.onerror = () => finish({ width: 0, height: 0, duration: 0 })
    element.src = url
  })
}

// Module 5 editor widget: upload the recorded videos (several at once) with their
// metadata read from the file, and edit/remove/replace each recording. The files are
// stored in *this* publication + module 5's Storage folder; nothing is typed by hand.
export function ModuleRecordingsField({ project, channel, uid, lang, data, busy, onChange }) {
  const t = recordingMessages[lang] || recordingMessages.en
  const list = Array.isArray(data.recordings) ? data.recordings : []
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const [replacing, setReplacing] = useState('')
  const input = useRef(null)

  useEffect(() => {
    if (!progress && !replacing && input.current) input.current.value = ''
  }, [progress, replacing])

  async function upload(file, measured = {}) {
    const problem = validateVideo(file)
    if (problem) {
      setError(t[problem === 'size' ? 'invalidSize' : 'invalidType'])
      return null
    }
    const objectUrl = URL.createObjectURL(file)
    const meta = await probeVideo(objectUrl)
    URL.revokeObjectURL(objectUrl)
    const reference = moduleRecordingReference(
      file,
      uid,
      channel.id,
      project.id,
      crypto.randomUUID(),
    )
    const { downloadUrl } = await uploadStorageAsset(reference, file)
    const proposed = parseShotVariant(file.name) || {}
    return buildRecording(file, {
      url: downloadUrl,
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
      shot: measured.shot ?? proposed.shot,
      variant: measured.variant ?? proposed.variant,
    })
  }

  async function addFiles(files) {
    if (!storageEnabled) {
      setError(t.unavailable)
      return
    }
    setError('')
    const next = [...list]
    let done = 0
    const total = files.length
    try {
      for (const file of files) {
        setProgress({ done, total })
        const recording = await upload(file)
        if (recording) next.push(recording)
        done += 1
        setProgress({ done, total })
      }
      onChange(next)
    } catch {
      setError(t.failed)
    } finally {
      setProgress(null)
    }
  }

  async function replaceFile(index, file) {
    if (!file) return
    const current = list[index]
    if (!storageEnabled) {
      setError(t.unavailable)
      return
    }
    setError('')
    setReplacing(current?.path || 'row')
    try {
      const recording = await upload(file, {
        shot: current?.shot,
        variant: current?.variant,
        tag: current?.tag,
      })
      if (recording) {
        const next = [...list]
        next[index] = recording
        onChange(next)
      }
    } catch {
      setError(t.failed)
    } finally {
      setReplacing('')
    }
  }

  function updateField(index, key, value) {
    const next = [...list]
    const row = { ...next[index] }
    if (key === 'shot') row.shot = value === '' ? '' : Number(value)
    else if (key === 'tag') row.tag = String(value).slice(0, 300)
    else row.variant = String(value).toUpperCase().slice(0, 2)
    next[index] = row
    onChange(next)
  }
  function remove(index) {
    onChange(list.filter((_, i) => i !== index))
  }

  const busyUpload = Boolean(progress) || Boolean(replacing)

  return (
    <fieldset className="module-recordings-field">
      <legend>{t.label}</legend>
      <small className="module-recordings-help">{t.help}</small>
      {list.length > 0 ? (
        <ul className="module-recordings-list">
          {list.map((recording, index) => (
            <li key={`${recording.path}-${index}`} className="module-recordings-row">
              <video
                className="module-recordings-thumb"
                src={recording.path}
                muted
                playsInline
                preload="metadata"
              />
              <div className="module-recordings-info">
                <span className="module-recordings-name">
                  {recording.name || recording.path}
                  {recording.tag ? (
                    <em className="module-recordings-tag" title={recording.tag}>
                      {recording.tag}
                    </em>
                  ) : null}
                </span>
                <span className="module-recordings-meta">
                  {[
                    recording.resolution,
                    formatDuration(recording.duration),
                    formatSize(recording.size),
                    formatDate(recording.date),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <div className="module-recordings-fields">
                  <label>
                    {t.shot}
                    <input
                      type="number"
                      min="1"
                      aria-label={`${t.shot} ${index + 1}`}
                      value={recording.shot ?? ''}
                      disabled={busy || busyUpload}
                      onChange={(event) => updateField(index, 'shot', event.target.value)}
                    />
                  </label>
                  <label>
                    {t.variant}
                    <input
                      type="text"
                      maxLength={2}
                      aria-label={`${t.variant} ${index + 1}`}
                      value={recording.variant || ''}
                      disabled={busy || busyUpload}
                      onChange={(event) => updateField(index, 'variant', event.target.value)}
                    />
                  </label>
                  <label className="module-recordings-tagfield">
                    {t.tag}
                    <input
                      type="text"
                      maxLength={300}
                      placeholder={t.tagPlaceholder}
                      aria-label={`${t.tag} ${index + 1}`}
                      value={recording.tag || ''}
                      disabled={busy || busyUpload}
                      onChange={(event) => updateField(index, 'tag', event.target.value)}
                    />
                  </label>
                </div>
              </div>
              <div className="module-recordings-actions">
                <label className="module-recordings-replace">
                  {replacing === (recording.path || 'row') ? t.replacing : t.replace}
                  <input
                    type="file"
                    accept="video/*"
                    aria-label={`${t.replace} ${index + 1}`}
                    disabled={busy || busyUpload}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) replaceFile(index, file)
                      event.target.value = ''
                    }}
                  />
                </label>
                <button type="button" disabled={busy || busyUpload} onClick={() => remove(index)}>
                  {t.remove}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <small className="module-recordings-empty">{t.empty}</small>
      )}
      <label className="module-recordings-upload">
        {t.upload}
        <input
          ref={input}
          type="file"
          multiple
          accept="video/*"
          aria-label={t.upload}
          disabled={busy || busyUpload}
          onChange={(event) => {
            const files = Array.from(event.target.files || [])
            if (files.length) addFiles(files)
          }}
        />
      </label>
      {progress && (
        <small className="module-recordings-status" aria-live="polite">
          {t.progress.replace('{done}', progress.done).replace('{total}', progress.total)}
        </small>
      )}
      {error && (
        <small role="alert" className="module-recordings-error">
          {error}
        </small>
      )}
    </fieldset>
  )
}
