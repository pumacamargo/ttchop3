import { useState } from 'react'
import {
  referenceAccountMessages,
  referenceAccountPlatforms,
  emptyReferenceAccount,
  saveReferenceAccount,
  removeReferenceAccount,
  addIgnoredPost,
  removeIgnoredPost,
  parsePostId,
} from '../lib/reference-accounts.js'

// A controlled card rendered inside the channel identity form. All mutations go
// through `onChange`, so the channel's single save keeps every other field.
export function ReferenceAccountsCard({ value, onChange, lang, disabled }) {
  const text = referenceAccountMessages[lang]
  const accounts = Array.isArray(value) ? value : []
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(emptyReferenceAccount())
  const [postDrafts, setPostDrafts] = useState({})
  const [error, setError] = useState('')

  function startNew() {
    setDraft(emptyReferenceAccount())
    setEditing({ index: null })
    setError('')
  }
  function startEdit(index) {
    setDraft({ ...emptyReferenceAccount(), ...accounts[index] })
    setEditing({ index })
    setError('')
  }
  function cancel() {
    setEditing(null)
    setError('')
  }
  function commit() {
    try {
      onChange(saveReferenceAccount(accounts, draft, editing.index))
      setEditing(null)
      setError('')
    } catch {
      setError(text.invalid)
    }
  }
  function postDraft(index) {
    return postDrafts[index] || { url: '', reason: '' }
  }
  function setPostDraft(index, patch) {
    setPostDrafts((previous) => ({ ...previous, [index]: { ...postDraft(index), ...patch } }))
  }
  function commitPost(index) {
    const current = postDraft(index)
    const postId = parsePostId(current.url)
    if (!postId) {
      setError(text.postInvalid)
      return
    }
    onChange(
      addIgnoredPost(accounts, index, {
        postId,
        url: current.url.trim(),
        reason: current.reason.trim(),
        at: new Date().toISOString(),
      }),
    )
    setPostDraft(index, { url: '', reason: '' })
    setError('')
  }
  return (
    <section
      className="card glass-card reference-accounts"
      aria-label={text.title}
      onKeyDown={(event) => {
        // The card lives inside the identity form; Enter must not submit it.
        if (event.key === 'Enter' && event.target.tagName !== 'TEXTAREA') event.preventDefault()
      }}
    >
      <h2>{text.title}</h2>
      <p className="reference-accounts-help muted">{text.help}</p>
      {!accounts.length && <p className="empty-inline">{text.empty}</p>}
      <ul className="reference-account-list">
        {accounts.map((account, index) => (
          <li className="reference-account" key={`${account.handle}-${index}`}>
            <header className="reference-account-head">
              <strong className="reference-account-handle">{account.handle}</strong>
              <span className="badge">{account.platform}</span>
              {account.url && (
                <a href={account.url} target="_blank" rel="noopener noreferrer">
                  {account.url}
                </a>
              )}
            </header>
            {account.notes && <p className="reference-account-notes">{account.notes}</p>}
            <div className="row">
              <button type="button" disabled={disabled} onClick={() => startEdit(index)}>
                {text.edit}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(removeReferenceAccount(accounts, index))}
              >
                {text.remove}
              </button>
            </div>
            <fieldset className="ignored-posts" disabled={disabled}>
              <legend>{text.ignoredTitle}</legend>
              <p className="muted">{text.ignoredHelp}</p>
              {!account.ignoredPosts.length ? (
                <p className="empty-inline">{text.noIgnored}</p>
              ) : (
                <ul className="ignored-post-list">
                  {account.ignoredPosts.map((post) => (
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
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onChange(removeIgnoredPost(accounts, index, post.postId))}
                      >
                        {text.removePost}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="ignored-post-form">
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
                    value={postDraft(index).url}
                    disabled={disabled}
                    onChange={(event) => setPostDraft(index, { url: event.target.value })}
                  />
                </label>
                <label>
                  {text.reason}
                  <input
                    aria-label={text.reason}
                    type="text"
                    maxLength={200}
                    placeholder={text.reasonPlaceholder}
                    value={postDraft(index).reason}
                    disabled={disabled}
                    onChange={(event) => setPostDraft(index, { reason: event.target.value })}
                  />
                </label>
                <button type="button" disabled={disabled} onClick={() => commitPost(index)}>
                  {text.addPost}
                </button>
                {parsePostId(postDraft(index).url) && (
                  <small className="ignored-post-preview">
                    {text.postId}: {parsePostId(postDraft(index).url)}
                  </small>
                )}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      {editing ? (
        <fieldset className="reference-account-form" disabled={disabled}>
          <legend>{editing.index === null ? text.add : text.edit}</legend>
          <label>
            {text.handle}
            <input
              aria-label={text.handle}
              type="text"
              maxLength={200}
              placeholder={text.handlePlaceholder}
              value={draft.handle}
              onChange={(event) => setDraft({ ...draft, handle: event.target.value })}
            />
          </label>
          <label>
            {text.platform}
            <select
              aria-label={text.platform}
              value={draft.platform}
              onChange={(event) => setDraft({ ...draft, platform: event.target.value })}
            >
              {referenceAccountPlatforms.map((platform) => (
                <option key={platform} value={platform}>
                  {platform}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text.url}
            <input
              aria-label={text.url}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={500}
              placeholder="https://"
              value={draft.url}
              onChange={(event) => setDraft({ ...draft, url: event.target.value })}
            />
            <small>{text.urlHelp}</small>
          </label>
          <label>
            {text.notes}
            <input
              aria-label={text.notes}
              type="text"
              maxLength={500}
              value={draft.notes}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          </label>
          <div className="row">
            <button type="button" disabled={disabled} onClick={commit}>
              {text.save}
            </button>
            <button type="button" disabled={disabled} onClick={cancel}>
              {text.cancel}
            </button>
          </div>
        </fieldset>
      ) : (
        <button type="button" disabled={disabled} onClick={startNew}>
          {text.add}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
