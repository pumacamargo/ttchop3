import { useEffect, useState } from 'react'
import {
  watch,
  watchHistory,
  ensureUser,
  save,
  remove,
  removeChannel,
  actions,
} from '../lib/data.js'
import { fields } from '../lib/fields.js'
import { missingInputs } from '../lib/project.js'
import { moduleNames, requiredModules } from '../lib/modules.js'
import { workspaceMessages, inputLabels } from '../lib/workspace-i18n.js'

const split = (value) =>
  value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
export default function Workspace({ user, lang }) {
  const t = workspaceMessages[lang]
  const [channels, setChannels] = useState([]),
    [channel, setChannel] = useState('')
  const [references, setReferences] = useState([]),
    [publications, setPublications] = useState([])
  const [selected, setSelected] = useState(''),
    [module, setModule] = useState(3)
  const [channelEdit, setChannelEdit] = useState(null),
    [referenceEdit, setReferenceEdit] = useState(null)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [history, setHistory] = useState([])
  const [profileReady, setProfileReady] = useState(false)
  const [editorVersion, setEditorVersion] = useState(0)
  const project = publications.find((p) => p.id === selected)
  useEffect(() => {
    setHistory([])
    if (!channel || !selected) return
    return watchHistory(user.uid, channel, selected, setHistory, fail)
  }, [user.uid, channel, selected])
  const currentChannel = channels.find((c) => c.id === channel)
  function fail(e) {
    setError(
      e.message === 'conflict'
        ? {
            en: 'Conflicting edit. Copy your unsaved work before reloading.',
            es: 'Edición en conflicto. Copia tus cambios antes de recargar.',
            ja: '変更が競合しています。再読み込み前に変更内容をコピーしてください。',
          }[lang]
        : `${t.save}: ${e.code || t.inputHelp}`,
    )
  }
  useEffect(() => {
    ensureUser(user)
      .then(() => setProfileReady(true))
      .catch(fail)
  }, [user.uid])
  useEffect(() => watch(user.uid, null, null, setChannels, fail), [user.uid])
  useEffect(() => {
    setReferences([])
    setPublications([])
    setSelected('')
    setReferenceEdit(null)
    setChannelEdit(null)
    if (!channel) return
    const a = watch(user.uid, channel, 'references', setReferences, fail)
    const b = watch(user.uid, channel, 'publications', setPublications, fail)
    return () => {
      a()
      b()
    }
  }, [user.uid, channel])
  async function run(fn) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await fn()
      setNotice(t.saved)
      return true
    } catch (e) {
      fail(e)
      return false
    } finally {
      setBusy(false)
    }
  }
  async function saveChannel(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    await run(async () => {
      const id = await save(user.uid, null, null, channelEdit?.id, {
        name: f.get('name').trim(),
        platform: 'tiktok',
        identity: {
          logo: f.get('logo'),
          colors: split(f.get('colors')),
          typography: f.get('fonts'),
        },
      })
      setChannel(id)
      setChannelEdit(null)
    })
  }
  async function saveReference(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    await run(async () => {
      await save(user.uid, channel, 'references', referenceEdit?.id, {
        url: f.get('url'),
        platform: f.get('platform'),
        tags: split(f.get('tags')),
      })
      setReferenceEdit(null)
    })
  }
  async function createPublication(e) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    await run(async () => {
      setSelected(await actions.createPublication(user.uid, channel, f.get('name').trim()))
      setModule(3)
      form.reset()
    })
  }
  if (!profileReady)
    return (
      <main>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          { en: 'Loading…', es: 'Cargando…', ja: '読み込み中…' }[lang]
        )}
      </main>
    )
  return (
    <div className="shell">
      <aside>
        <h2>{t.channels}</h2>
        <select aria-label={t.channel} value={channel} onChange={(e) => setChannel(e.target.value)}>
          <option value="">—</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button disabled={busy} onClick={() => setChannelEdit({})}>
          {t.newChannel}
        </button>
        {currentChannel && (
          <div className="row">
            <button disabled={busy} onClick={() => setChannelEdit(currentChannel)}>
              {t.edit}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (confirm(t.confirm))
                  run(async () => {
                    await removeChannel(user.uid, channel)
                    setChannel('')
                  })
              }}
            >
              {t.remove}
            </button>
          </div>
        )}
        <nav aria-label="Modules">
          {moduleNames[lang].map((name, i) => {
            const missing = project ? missingInputs(project, i + 1) : []
            return (
              <button
                key={i}
                aria-current={module === i + 1 ? 'page' : undefined}
                onClick={() => setModule(i + 1)}
              >
                {i + 1}. {name}
                <small>
                  {requiredModules.includes(i + 1)
                    ? { en: 'Required', es: 'Obligatorio', ja: '必須' }[lang]
                    : { en: 'Optional', es: 'Opcional', ja: '任意' }[lang]}
                  {project && ` · ${t[project.modules[i + 1].status] || t.pending}`}
                </small>
                {missing.length > 0 && (
                  <small>
                    {t.blocked}: {missing.map((k) => inputLabels[lang][k]).join(', ')}
                  </small>
                )}
              </button>
            )
          })}
        </nav>
      </aside>
      <main>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {channelEdit && (
          <form className="card" onSubmit={saveChannel} key={channelEdit.id || 'new'}>
            <h2>
              {t.channel} · {t.identity}
            </h2>
            <label>
              {t.name}
              <input name="name" defaultValue={channelEdit.name || ''} required maxLength={200} />
            </label>
            <p>TikTok</p>
            <label>
              {t.logo}
              <input name="logo" defaultValue={channelEdit.identity?.logo || ''} />
            </label>
            <label>
              {t.colors}
              <input name="colors" defaultValue={channelEdit.identity?.colors?.join(', ') || ''} />
            </label>
            <label>
              {t.fonts}
              <input name="fonts" defaultValue={channelEdit.identity?.typography || ''} />
            </label>
            <button disabled={busy}>{t.save}</button>
          </form>
        )}
        {!channel ? (
          <p>{t.selectChannel}</p>
        ) : (
          <>
            <div className="workspace-overview">
              <section className="card">
                <h2>{t.references}</h2>
                <button disabled={busy} onClick={() => setReferenceEdit({})}>
                  {t.newReference}
                </button>
                {references.map((r) => (
                  <div className="card" key={r.id}>
                    <p>
                      {r.url} · {r.platform} · {r.tags.join(', ')}
                    </p>
                    <button disabled={busy} onClick={() => setReferenceEdit(r)}>
                      {t.edit}
                    </button>{' '}
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (confirm(t.confirm))
                          run(() => remove(user.uid, channel, 'references', r.id))
                      }}
                    >
                      {t.remove}
                    </button>
                  </div>
                ))}
                {referenceEdit && (
                  <form key={referenceEdit.id || 'new'} onSubmit={saveReference}>
                    <label>
                      {t.url}
                      <input
                        name="url"
                        type="url"
                        pattern="https?://.*"
                        defaultValue={referenceEdit.url || ''}
                        required
                      />
                    </label>
                    <label>
                      {t.platform}
                      <select
                        aria-label={t.platform}
                        name="platform"
                        defaultValue={referenceEdit.platform || 'tiktok'}
                      >
                        <option value="tiktok">TikTok</option>
                        <option value="instagram">Instagram</option>
                        <option value="youtube">YouTube</option>
                      </select>
                    </label>
                    <label>
                      {t.tags}
                      <input name="tags" defaultValue={referenceEdit.tags?.join(', ') || ''} />
                    </label>
                    <button disabled={busy}>{t.save}</button>
                  </form>
                )}
              </section>
              <section className="card">
                <h2>{t.publications}</h2>
                <form onSubmit={createPublication} className="row">
                  <input
                    aria-label={t.newPublication}
                    name="name"
                    required
                    maxLength={200}
                    placeholder={t.name}
                  />
                  <button disabled={busy}>{t.newPublication}</button>
                </form>
                <select
                  aria-label={t.publications}
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="">—</option>
                  {publications.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {project && (
                  <div className="row">
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          setSelected(
                            await actions.duplicatePublication(user.uid, channel, project, t.copy),
                          )
                        })
                      }
                    >
                      {t.duplicate}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (confirm(t.confirm))
                          run(async () => {
                            await remove(user.uid, channel, 'publications', project.id)
                            setSelected('')
                          })
                      }}
                    >
                      {t.remove}
                    </button>
                  </div>
                )}
              </section>
            </div>
            {project ? (
              <ModuleEditor
                key={`${project.id}-${module}-${editorVersion}`}
                {...{ project, module, lang, busy }}
                onSave={async (data, status, meta, revision) => {
                  await run(async () => {
                    const next = await actions.updateModule(
                      user.uid,
                      channel,
                      { ...project, updatedAt: revision },
                      module,
                      data,
                      status,
                      meta,
                    )
                    setPublications((items) =>
                      items.map((item) => (item.id === next.id ? next : item)),
                    )
                    setEditorVersion((v) => v + 1)
                  })
                }}
              />
            ) : (
              <p>{t.selectPublication}</p>
            )}
            {project && (
              <details className="card">
                <summary>
                  {{ en: 'Saved revisions', es: 'Historial de guardados', ja: '保存履歴' }[lang]} (
                  {history.length})
                </summary>
                {history.map((revision) => (
                  <details key={revision.id}>
                    <summary>{revision.savedAt}</summary>
                    <pre>{JSON.stringify(revision.snapshot, null, 2)}</pre>
                  </details>
                ))}
              </details>
            )}
          </>
        )}
      </main>
    </div>
  )
}
function ModuleEditor({ project, module, lang, busy, onSave }) {
  const t = workspaceMessages[lang],
    index = { en: 1, es: 2, ja: 3 }[lang]
  const [data, setData] = useState(project.modules[module].data)
  const [baseRevision] = useState(project.updatedAt)
  const [status, setStatus] = useState(project.modules[module].status)
  const [jsonError, setJsonError] = useState(false)
  const [raw, setRaw] = useState({})
  const missing = missingInputs(
    { ...project, modules: { ...project.modules, [module]: { data, status } } },
    module,
  )
  function submit(e) {
    e.preventDefault()
    const next = { ...data }
    try {
      for (const [k, v] of Object.entries(raw)) {
        const value = JSON.parse(v)
        const field = fields[module].find((f) => f[0] === k)
        if (
          Array.isArray(field[5])
            ? !Array.isArray(value)
            : !value || Array.isArray(value) || typeof value !== 'object'
        )
          throw new Error()
        next[k] = value
      }
      setJsonError(false)
      const f = new FormData(e.currentTarget)
      onSave(
        next,
        status,
        {
          notes: f.get('notes'),
          coverUrl: f.get('coverUrl'),
          status: f.get('projectStatus') || project.status,
        },
        baseRevision,
      )
    } catch {
      setJsonError(true)
    }
  }
  return (
    <form className="card module-editor" onSubmit={submit}>
      <h2>
        {module}. {moduleNames[lang][module - 1]}
      </h2>
      <p>
        {t.draftHelp} {t.inputHelp}
      </p>
      {module > 8 && <p>{t.future}</p>}
      {missing.length > 0 && (
        <p className="muted">
          {t.blocked}: {missing.map((k) => inputLabels[lang][k]).join(', ')}
        </p>
      )}
      {fields[module].map((field) => {
        const [key, , , , type, example] = field
        return (
          <label key={key}>
            {field[index]}
            {type === 'json' ? (
              <>
                <small>{t.jsonHelp}</small>
                <textarea
                  aria-label={field[index]}
                  defaultValue={JSON.stringify(data[key] ?? example, null, 2)}
                  onChange={(e) => setRaw({ ...raw, [key]: e.target.value })}
                  onFocus={() => {
                    if (!(key in data) && !(key in raw))
                      setRaw({ ...raw, [key]: JSON.stringify(example) })
                  }}
                />
              </>
            ) : type === 'select' ? (
              <select
                aria-label={field[index]}
                value={data[key] || ''}
                onChange={(e) => setData({ ...data, [key]: e.target.value })}
              >
                <option value="">—</option>
                {example.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            ) : type === 'text' ? (
              <textarea
                aria-label={field[index]}
                value={data[key] || ''}
                onChange={(e) => setData({ ...data, [key]: e.target.value })}
              />
            ) : (
              <input
                aria-label={field[index]}
                value={data[key] || ''}
                onChange={(e) => setData({ ...data, [key]: e.target.value })}
              />
            )}
          </label>
        )
      })}
      {jsonError && <p role="alert">JSON: {t.jsonHelp}</p>}
      {baseRevision !== project.updatedAt && (
        <p role="alert">
          {
            {
              en: 'This project changed in another session. Copy your unsaved work before reloading.',
              es: 'Este proyecto cambió en otra sesión. Copia tus cambios sin guardar antes de recargar.',
              ja: '別のセッションで変更されました。再読み込み前に未保存の内容をコピーしてください。',
            }[lang]
          }
        </p>
      )}
      <label>
        {t.status}
        <select name="projectStatus" defaultValue={project.status} disabled={project.published}>
          {['idea', 'script', 'recorded', 'edited', 'approved', 'published'].map((s, i) => (
            <option key={s} value={s} disabled={s === 'published'}>
              {
                {
                  en: ['Idea', 'Script', 'Recorded', 'Edited', 'Approved', 'Published'],
                  es: ['Idea', 'Guion', 'Grabado', 'Editado', 'Aprobado', 'Publicado'],
                  ja: ['アイデア', '台本', '撮影済み', '編集済み', '承認済み', '公開済み'],
                }[lang][i]
              }
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.notes}
        <textarea name="notes" defaultValue={project.notes} />
      </label>
      <label>
        {t.cover}
        <input type="url" name="coverUrl" defaultValue={project.coverUrl} />
      </label>
      <label>
        {t.status}
        <select
          aria-label="Module status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="pending">{t.pending}</option>
          <option value="complete">{t.complete}</option>
          {!requiredModules.includes(module) && <option value="skipped">{t.skipped}</option>}
        </select>
      </label>
      <small>{t.requiredHelp}</small>
      <button disabled={busy}>{t.save}</button>
    </form>
  )
}
