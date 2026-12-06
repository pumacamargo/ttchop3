import { useState } from 'react'
import { referenceAccountMessages, parsePostId } from '../lib/reference-accounts.js'

// The blacklist rendered inside one reference account's card in the channel's
// `Reference accounts` section. A `Blacklist` button opens the list; add/remove
// go through the parent, which persists the whole account document, so a
// blacklist edit never erases the account's url/platform/tags.
export function ReferenceFilter({ reference, lang, busy, onAdd, onRemove }) {
  const text = referenceAccountMessages[lang]
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const posts = Array.isArray(reference.blacklist) ? reference.blacklist : []
  const postId = parsePostId(url)
  function submit(event) {
    event.preventDefault()
    if (!postId) {
      setError(text.postInvalid)
      return
    }
    onAdd({ postId, url: url.trim(), reason: reason.trim(), at: new Date().toISOString() })
    setUrl('')
    setReason('')
    setError('')
  }
  return (
    <div className="blacklist">
      <button
        type="button"
        className="blacklist-toggle"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        {text.blacklistTitle}
        {posts.length > 0 && <span className="badge">{posts.length}</span>}
      </button>
      {open && (
        <div className="blacklist-panel">
          <p className="muted">{text.blacklistHelp}</p>
          {!posts.length ? (
            <p className="empty-inline">{text.noBlacklist}</p>
          ) : (
            <ul className="blacklist-list">
              {posts.map((post) => (
                <li className="blacklist-entry" key={post.postId}>
                  <span className="blacklist-entry-id">
                    {text.postId}: {post.postId}
                  </span>
                  {post.url && (
                    <a href={post.url} target="_blank" rel="noopener noreferrer">
                      {post.url}
                    </a>
                  )}
                  {post.reason && <span className="blacklist-entry-reason">{post.reason}</span>}
                  {post.at && <small className="blacklist-entry-at">{post.at}</small>}
                  <button type="button" disabled={busy} onClick={() => onRemove(post.postId)}>
                    {text.removePost}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="blacklist-form" onSubmit={submit}>
            <label>
              {text.postUrl}
              <input
                aria-label={text.postUrl}
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                maxLength={500}
                placeholder={text.postUrlPlaceholder}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
            <label>
              {text.reason}
              <input
                aria-label={text.reason}
                type="text"
                maxLength={200}
                placeholder={text.reasonPlaceholder}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <button type="submit" disabled={busy}>
              {text.addPost}
            </button>
            {postId && (
              <small className="blacklist-preview">
                {text.postId}: {postId}
              </small>
            )}
          </form>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </div>
  )
}
