import { useState } from 'react'
import { referenceAccountMessages, parsePostId } from '../lib/reference-accounts.js'

// The ignored-post filter rendered inside one reference account's card in the
// channel's `Reference accounts` section. Add/remove go through the parent, which
// persists the whole account document, so a filter edit never erases the
// account's url/platform/tags.
export function ReferenceFilter({ reference, lang, busy, onAdd, onRemove }) {
  const text = referenceAccountMessages[lang]
  const [url, setUrl] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const posts = Array.isArray(reference.ignoredPosts) ? reference.ignoredPosts : []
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
    <fieldset className="ignored-posts" disabled={busy}>
      <legend>{text.ignoredTitle}</legend>
      <p className="muted">{text.ignoredHelp}</p>
      {!posts.length ? (
        <p className="empty-inline">{text.noIgnored}</p>
      ) : (
        <ul className="ignored-post-list">
          {posts.map((post) => (
            <li className="ignored-post" key={post.postId}>
              <span className="ignored-post-id">
                {text.postId}: {post.postId}
              </span>
              {post.url && (
                <a href={post.url} target="_blank" rel="noopener noreferrer">
                  {post.url}
                </a>
              )}
              {post.reason && <span className="ignored-post-reason">{post.reason}</span>}
              {post.at && <small className="ignored-post-at">{post.at}</small>}
              <button type="button" onClick={() => onRemove(post.postId)}>
                {text.removePost}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="ignored-post-form" onSubmit={submit}>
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
        <button type="submit">{text.addPost}</button>
        {postId && (
          <small className="ignored-post-preview">
            {text.postId}: {postId}
          </small>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}
