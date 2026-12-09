import {
  Menu,
  X,
  Plus,
  Layers,
  UserRound,
  LogOut,
  Search,
  Download,
  FolderOpen,
  Scissors,
  Video,
  Package,
  Link,
  FileText,
  Mic,
  Music,
  Sparkles,
  Image,
  Clapperboard,
  Captions,
  Type,
  Send,
  ChartNoAxesCombined,
  ArrowUpRight,
  CirclePlay,
} from 'lucide-react'
import { ChannelIdentityForm } from '../components/ChannelIdentityForm.jsx'
import { ReferenceClosenessField } from '../components/ReferenceClosenessField.jsx'
import { ModuleHtmlField } from '../components/ModuleHtmlField.jsx'
import { ModuleRecordingsField } from '../components/ModuleRecordingsField.jsx'
import { ModuleMappingField } from '../components/ModuleMappingField.jsx'
import { ImageGenerationInputs } from '../components/ImageGenerationInputs.jsx'
import { VideoModelField } from '../components/ModelPreferenceFields.jsx'
import { ScriptReferenceComparison } from '../components/ScriptReferenceComparison.jsx'
import { ReferenceFilter } from '../components/ReferenceFilter.jsx'
import { ProductsSection } from '../components/ProductsSection.jsx'
import { TasksSection } from '../components/TasksSection.jsx'
import { TasksOverview } from '../components/TasksOverview.jsx'
import { TopProductsStrip } from '../components/TopProductsStrip.jsx'
import {
  addIdea,
  mergeProduct,
  moveTop,
  productRecord,
  removeIdea,
  rotateTop,
  setTop,
  updateIdea,
} from '../lib/products.js'
import { groupTasks, mergeTask, taskRecord, toggleDone } from '../lib/tasks.js'
import {
  addBlacklistEntry,
  removeBlacklistEntry,
  withBlacklist,
} from '../lib/reference-accounts.js'
import { imageReference, uploadIdentityFiles } from '../lib/identity.js'
import {
  identityStorageEnabled,
  uploadIdentityImage,
  downloadIdentityBlob,
} from '../lib/identity-storage.js'
import {
  channelLogoSource,
  thumbnailFromFile,
  thumbnailFromBlob,
  thumbnailPath,
  thumbnailContentType,
} from '../lib/thumbnail.js'
import { publicationPoster, posterFromVideoUrl } from '../lib/poster.js'
import { MediaGallery } from '../components/MediaGallery.jsx'
import { ModuleSection } from '../components/ModuleSection.jsx'
import { readToggles, writeToggles, toggleModule } from '../lib/module-toggles.js'
import { publicationMedia, mediaMessages } from '../lib/media.js'
import {
  publicationBadge,
  publicationThumb,
  publicationProgress,
  publicationGroups,
} from '../lib/publication-grid.js'
import { Brand } from '../components/Brand.jsx'
import { uiMessages } from '../lib/ui-i18n.js'
import { messages } from '../lib/i18n.js'
import { useEffect, useRef, useState } from 'react'
import {
  watch,
  routeTargetExists,
  watchHistory,
  ensureUser,
  newChannelId,
  save,
  remove,
  actions,
} from '../lib/data.js'
import { fieldsForModule, carouselNarrativeRoles } from '../lib/fields.js'
import { missingInputs } from '../lib/project.js'
import { moduleNames, requiredModules } from '../lib/modules.js'
import { workspaceMessages, inputLabels } from '../lib/workspace-i18n.js'
import { navigationMessages } from '../lib/navigation-i18n.js'
import { parseRoute, routePath, routeMessages } from '../lib/routing.js'
import '../navigation.css'

const platforms = { tiktok: 'TikTok', youtube: 'YouTube', instagram: 'Instagram' }

// El thumbnail de la tarjeta sirve la media del módulo más avanzado y se reproduce
// como un gif (mudo, en bucle). Solo se reproduce mientras está a la vista: con
// muchas tarjetas, tener todos los videos corriendo cuesta batería y datos.
function PublicationThumb({ item, label }) {
  const thumb = publicationThumb(item)
  const box = useRef(null)
  useEffect(() => {
    const element = box.current?.querySelector('video')
    if (!element) return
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
  }, [thumb?.kind, thumb?.url])
  if (!thumb) return null
  return (
    <div className="publication-cover" ref={box}>
      {thumb.kind === 'video' ? (
        <video
          src={thumb.url}
          aria-label={`${label} ${item.name}`}
          muted
          autoPlay
          loop
          playsInline
          preload="metadata"
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
        />
      ) : (
        <img
          src={thumb.url}
          alt={item.name}
          loading="lazy"
          onLoad={(e) => {
            e.currentTarget.hidden = false
          }}
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
        />
      )}
      <CirclePlay className="cover-placeholder" size={46} strokeWidth={1} />
      <span className="badge cover-badge">{publicationBadge(item)}</span>
      <span className="open-project">
        <ArrowUpRight size={18} />
      </span>
    </div>
  )
}
function ChannelLogo({ channel }) {
  if (!channel) return null
  // The list paints a 40-96 px avatar: always the stored thumbnail (falling back to
  // the original), never the multi-MB logo.
  const source = channelLogoSource(channel)
  return (
    <span className="channel-logo">
      <span className="channel-initial">{channel.name.slice(0, 1).toUpperCase()}</span>
      {source && (
        <img
          src={source}
          alt=""
          onLoad={(e) => {
            e.currentTarget.hidden = false
          }}
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
        />
      )}
      <span className={`platform-badge platform-${channel.platform}`}>
        {platforms[channel.platform] || channel.platform}
      </span>
    </span>
  )
}

const split = (value) =>
  value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
const icons = [
  Search,
  Download,
  FolderOpen,
  Scissors,
  Video,
  Package,
  Link,
  FileText,
  Mic,
  Music,
  Sparkles,
  Image,
  Clapperboard,
  Captions,
  Type,
  Send,
  ChartNoAxesCombined,
]
export default function Workspace({ user, lang, onLogout }) {
  const ui = uiMessages[lang]
  const n = navigationMessages[lang]
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname))
  const { section, channel = '', selected = '' } = route
  const [routeError, setRouteError] = useState('')
  const [channelsReady, setChannelsReady] = useState(false)
  const [publicationsReady, setPublicationsReady] = useState('')
  function go(next, { replace = false, reason = '' } = {}) {
    const path = routePath(next)
    if (window.location.pathname !== path)
      window.history[replace ? 'replaceState' : 'pushState'](null, '', path)
    setRoute(parseRoute(path))
    setRouteError(reason)
    setChannelEdit(null)
    setReferenceEdit(null)
    setMenuOpen(false)
  }
  function setChannel(id) {
    go({ channel: id })
  }
  function setSelected(id) {
    go({ channel, selected: id })
  }
  useEffect(() => {
    const restore = () => {
      setRoute(parseRoute(window.location.pathname))
      setRouteError('')
      setChannelEdit(null)
      setReferenceEdit(null)
      setMenuOpen(false)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => {
    if (!menuOpen) return
    const sidebar = document.getElementById('workspace-sidebar')
    const background = [...document.querySelectorAll('.shell > main, .mobile-toolbar, .app-header')]
    const previousOverflow = document.body.style.overflow
    background.forEach((element) => {
      element.inert = true
    })
    document.body.style.overflow = 'hidden'
    const focusTimer = setTimeout(() => sidebar.querySelector('.close-menu')?.focus(), 50)
    const close = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
      if (e.key !== 'Tab') return
      const controls = [
        ...sidebar.querySelectorAll('button:not(:disabled), select:not(:disabled)'),
      ].filter((element) => element.getClientRects().length > 0)
      if (!sidebar.contains(document.activeElement)) {
        e.preventDefault()
        ;(e.shiftKey ? controls.at(-1) : controls[0])?.focus()
        return
      }
      const first = controls[0],
        last = controls.at(-1)
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    const resize = () => {
      if (innerWidth >= 640) setMenuOpen(false)
    }
    window.addEventListener('keydown', close)
    window.addEventListener('resize', resize)
    return () => {
      clearTimeout(focusTimer)
      window.removeEventListener('keydown', close)
      window.removeEventListener('resize', resize)
      background.forEach((element) => {
        element.inert = false
      })
      document.body.style.overflow = previousOverflow
      document.querySelector('.mobile-toolbar button')?.focus({ preventScroll: true })
    }
  }, [menuOpen])
  const t = workspaceMessages[lang]
  const [channels, setChannels] = useState([])
  const [references, setReferences] = useState([]),
    [publications, setPublications] = useState([]),
    [products, setProducts] = useState([]),
    [tasks, setTasks] = useState([])
  // The dashboard Tasks view is the top level: it shows every channel's list at
  // once, keyed by channel id, then groups it with `groupTasks` below. The channel
  // screens keep their own single `tasks` list, watched in the effect further down.
  const [taskMap, setTaskMap] = useState({})
  // Visual-only toggles for the publication page. Persisted per publication in
  // localStorage; they never touch Firestore or the module state.
  const [enabledModules, setEnabledModules] = useState(() => readToggles(selected))
  useEffect(() => {
    setEnabledModules(readToggles(selected))
  }, [selected])
  function toggleModuleOn(n) {
    setEnabledModules(toggleModule(selected, n))
  }
  // Bulk visual-only toggles: same localStorage store, same rules as the per-module
  // switches. They never touch Firestore or the real module state.
  const moduleIds = moduleNames[lang].map((_, i) => i + 1)
  function setAllModules(on) {
    setEnabledModules(writeToggles(selected, on ? moduleIds : []))
  }
  function scrollToModule(n) {
    if (!enabledModules.includes(n)) return
    document.getElementById(`module-${n}`)?.scrollIntoView({ block: 'start' })
    setMenuOpen(false)
  }
  const [channelEdit, setChannelEdit] = useState(null),
    [referenceEdit, setReferenceEdit] = useState(null)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])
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
  function navigate(target) {
    if (target === 'dashboard') go({})
    else if (target === 'channel') go({ channel })
    else go({ channel, selected, section: target })
  }
  // Wait for authoritative lists, never mistake an empty cache or the previous
  // channel's data for a deleted ID. Invalid routes replace history, not push it.
  useEffect(() => {
    if (busy) return
    if (route.invalid) {
      go({}, { replace: true, reason: 'invalid' })
      return
    }
    const missingChannel = channelsReady && channel && !currentChannel
    const missingPublication =
      currentChannel && selected && publicationsReady === channel && !project
    if (!missingChannel && !missingPublication) return
    // A successful creation may precede the collection listener. Confirm a
    // missing document with the server, and cancel checks on route changes.
    let cancelled = false
    routeTargetExists(user.uid, channel, missingChannel ? '' : selected)
      .then((exists) => {
        if (!cancelled && !exists) go({}, { replace: true, reason: 'missing' })
      })
      .catch((e) => {
        if (!cancelled) fail(e)
      })
    return () => {
      cancelled = true
    }
  }, [route, channelsReady, currentChannel, publicationsReady, project, busy])
  useEffect(() => {
    if (!profileReady || (channel && !currentChannel) || (selected && !project)) return
    // Preserve the existing section-based layout and compact overview. Restore
    // the same section on reload/popstate after the async data has arrived.
    const timer = setTimeout(() => {
      const target =
        section === 'identity'
          ? document.querySelector('.identity-form')
          : document.getElementById(section)
      // The overview card closes the publication page, so its anchor scrolls to
      // it instead of jumping to the top.
      if (project && section === 'overview') target?.scrollIntoView({ block: 'start' })
      else if (!section || section === 'overview' || section === 'dashboard' || selected)
        window.scrollTo(0, 0)
      else target?.scrollIntoView({ block: 'start' })
    }, 0)
    return () => clearTimeout(timer)
  }, [route, profileReady, channelsReady, publicationsReady, !!currentChannel, !!project])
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
  useEffect(
    () =>
      watch(
        user.uid,
        null,
        null,
        (items, metadata) => {
          setChannels(items)
          if (!metadata.fromCache) setChannelsReady(true)
        },
        fail,
      ),
    [user.uid],
  )
  // Accounts uploaded before thumbnails existed still point the list at the
  // full-size logo. Heal each one once per session: build the small thumbnail in
  // the browser from the original and store it, so the next open is fast. Any
  // failure is silent — the list keeps falling back to the original.
  const thumbnailsHealed = useRef(new Set())
  useEffect(() => {
    if (!identityStorageEnabled || !user) return
    for (const item of channels) {
      const logo = item.identity?.assets?.logo
      if (logo?.status !== 'ready' || !logo.downloadUrl || !logo.storagePath || logo.thumbUrl)
        continue
      // Older assets predate `thumbStoragePath`; derive the sibling path from the
      // original object path they already carry.
      const path = logo.thumbStoragePath || thumbnailPath(logo.storagePath)
      if (!path || path === logo.storagePath || thumbnailsHealed.current.has(item.id)) continue
      thumbnailsHealed.current.add(item.id)
      ;(async () => {
        try {
          const blob = await thumbnailFromBlob(await downloadIdentityBlob(logo.storagePath))
          if (!blob) throw new Error('thumbnail')
          const { downloadUrl } = await uploadIdentityImage(
            { storagePath: path, contentType: thumbnailContentType },
            blob,
          )
          await save(user.uid, null, null, item.id, {
            ...item,
            identity: {
              assets: {
                ...item.identity.assets,
                logo: { ...logo, thumbStoragePath: path, thumbUrl: downloadUrl },
              },
            },
          })
        } catch {
          thumbnailsHealed.current.delete(item.id)
        }
      })()
    }
  }, [channels, user])
  useEffect(() => {
    setReferences([])
    setPublications([])
    setProducts([])
    setTasks([])
    setPublicationsReady('')
    setReferenceEdit(null)
    setChannelEdit(null)
    if (!channel) return
    const a = watch(user.uid, channel, 'references', setReferences, fail)
    const c = watch(user.uid, channel, 'products', setProducts, fail)
    const d = watch(user.uid, channel, 'tasks', setTasks, fail)
    const b = watch(
      user.uid,
      channel,
      'publications',
      (items, metadata) => {
        setPublications(items)
        if (!metadata.fromCache) setPublicationsReady(channel)
      },
      fail,
    )
    return () => {
      a()
      b()
      c()
      d()
    }
  }, [user.uid, channel])
  // At the dashboard level there is no single channel selected, so watch every
  // channel's `tasks` sub-collection and keep them keyed by channel id. The effect
  // keys off the channel id list (not the array identity) so a metadata-only
  // channels snapshot does not tear down and rebuild every listener.
  const channelIdList = channels.map((c) => c.id).join(',')
  useEffect(() => {
    setTaskMap({})
    if (channel || !channelIdList) return
    const stops = channelIdList
      .split(',')
      .map((id) =>
        watch(
          user.uid,
          id,
          'tasks',
          (items) => setTaskMap((map) => ({ ...map, [id]: items })),
          fail,
        ),
      )
    return () => stops.forEach((stop) => stop())
  }, [user.uid, channel, channelIdList])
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
  async function saveChannel(value, files) {
    await run(async () => {
      const id = identityEdit?.id || newChannelId(user.uid)
      const assets = { ...value.identity.assets }
      for (const [slot, file] of Object.entries(files)) {
        if (file)
          assets[slot] = imageReference(
            file,
            user.uid,
            id,
            slot,
            crypto.randomUUID(),
            identityStorageEnabled,
          )
      }
      value.identity.assets = assets
      await save(user.uid, null, null, id, value)
      if (identityStorageEnabled) {
        value.identity.assets = await uploadIdentityFiles(
          assets,
          files,
          uploadIdentityImage,
          thumbnailFromFile,
        )
        await save(user.uid, null, null, id, value)
      }
      go({ channel: id })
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
        // Editing the account must never drop its blacklist.
        blacklist: referenceEdit?.blacklist || [],
      })
      setReferenceEdit(null)
    })
  }
  // The blacklist is saved on the same reference document: spread the account so
  // a blacklist edit never erases its url/platform/tags.
  async function addReferencePost(reference, post) {
    await run(() =>
      save(
        user.uid,
        channel,
        'references',
        reference.id,
        withBlacklist(reference, addBlacklistEntry(reference.blacklist, post)),
      ),
    )
  }
  async function removeReferencePost(reference, postId) {
    await run(() =>
      save(
        user.uid,
        channel,
        'references',
        reference.id,
        withBlacklist(reference, removeBlacklistEntry(reference.blacklist, postId)),
      ),
    )
  }
  // Products live in the channel's `products` sub-collection. Every write goes
  // through src/lib/products.js, so the document the app saves is the same one
  // the extension writes and firestore.rules validates.
  async function addProduct(input) {
    await run(() =>
      save(
        user.uid,
        channel,
        'products',
        null,
        productRecord(input, { savedBy: user.email || user.uid }),
      ),
    )
  }
  async function removeProduct(product) {
    await run(() => remove(user.uid, channel, 'products', product.id))
  }
  // Tasks live in the channel's `tasks` sub-collection and every write goes
  // through src/lib/tasks.js, so the document the app saves is the same one
  // firestore.rules validates. Ticking rewrites only `lastDoneAt`, and because
  // "done" is read as a calendar day, tomorrow the same row is pending again.
  async function addTask(input) {
    await run(() => save(user.uid, channel, 'tasks', null, taskRecord(input)))
  }
  async function updateTask(task, patch) {
    await run(() => save(user.uid, channel, 'tasks', task.id, mergeTask(task, patch)))
  }
  async function toggleTask(task) {
    await run(() => save(user.uid, channel, 'tasks', task.id, toggleDone(task)))
  }
  // The dashboard tick writes the very same channel task document the channel
  // screen writes — same path, same record — so one view always reflects the other.
  async function toggleDashboardTask(channelId, task) {
    await run(() => save(user.uid, channelId, 'tasks', task.id, toggleDone(task)))
  }
  async function removeTask(task) {
    await run(() => remove(user.uid, channel, 'tasks', task.id))
  }
  // The focus list is rewritten as a whole; only the products whose mark or
  // order really changed are written back.
  async function persistTop(next) {
    for (const product of next) {
      const before = products.find((item) => item.id === product.id)
      if (before && before.top === product.top && before.topOrder === product.topOrder) continue
      await save(user.uid, channel, 'products', product.id, product)
    }
  }
  async function toggleTop(product, on) {
    await run(() => persistTop(setTop(products, product.id, on)))
  }
  async function shiftTop(product, delta) {
    await run(() => persistTop(moveTop(products, product.id, delta)))
  }
  async function rotateFocus() {
    await run(() => persistTop(rotateTop(products)))
  }
  // An idea edit rewrites the whole product document from the stored one, so the
  // url/price/image/top fields are never lost by editing a note.
  async function saveIdeas(product, ideas) {
    await run(() =>
      save(user.uid, channel, 'products', product.id, mergeProduct(product, { ideas })),
    )
  }
  async function createPublication(e) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    await run(async () => {
      setSelected(await actions.createPublication(user.uid, channel, f.get('name').trim()))
      form.reset()
    })
  }
  const routeLoading =
    !channelsReady ||
    (channel && (!currentChannel || publicationsReady !== channel)) ||
    (selected && !project) ||
    route.invalid
  const identityEdit = channelEdit || (section === 'identity' && !selected ? currentChannel : null)
  // `tasks` is real at both levels now — the channel checklist and the dashboard
  // list grouped by channel — so only `settings` is still a placeholder.
  const soon = !selected && section === 'settings'
  // Each channel menu entry renders its own panel instead of stacking every card on
  // one page. `main` keeps the publications list; `references`, `products`, `tasks`
  // and `identity` open their own screen; `soon` shows the shared placeholder.
  const channelPanel =
    currentChannel && !selected
      ? soon
        ? 'soon'
        : ['references', 'identity', 'products', 'tasks'].includes(section)
          ? section
          : 'main'
      : null
  // What the dashboard Tasks view paints: a group per channel, each list read
  // straight from the same documents the channel screen watches.
  const taskGroups = groupTasks(channels, taskMap)
  const isActive = (target) =>
    !project &&
    (section === target ||
      (!section && target === (currentChannel ? 'overview' : 'dashboard')) ||
      (target === 'dashboard' && (section === 'overview' || section === 'channels')))
  if (!profileReady || routeLoading)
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
    <div className={`shell ${menuOpen ? 'menu-open' : ''}`}>
      <div className="mobile-toolbar">
        <button
          aria-label={ui.menu}
          aria-expanded={menuOpen}
          aria-controls="workspace-sidebar"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Menu size={22} />
        </button>
        <Brand />
        <span className="badge side-panel-badge">WORKSPACE</span>
      </div>
      {menuOpen && (
        <button
          className="menu-backdrop"
          aria-label={ui.close}
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside id="workspace-sidebar">
        <div className="sidebar-brand side-panel-header">
          <Brand />
          <button className="close-menu" aria-label={ui.close} onClick={() => setMenuOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <div className="level-navigation">
          <button onClick={() => navigate('dashboard')}>{n.dashboard}</button>
          {project && <button onClick={() => navigate('channel')}>← {currentChannel?.name}</button>}
        </div>
        <div className="nav-caption eyebrow">
          {project ? project.name : currentChannel ? currentChannel.name : n.dashboard}
        </div>
        <nav
          aria-label={
            project
              ? 'Content navigation'
              : currentChannel
                ? 'Channel navigation'
                : 'Dashboard navigation'
          }
        >
          <div className="menu-links">
            {(project
              ? []
              : currentChannel
                ? [
                    ['overview', n.overview],
                    ['publications', t.publications],
                    ['references', t.references],
                    ['identity', t.identity],
                    ['products', n.products],
                    ['tasks', n.tasks],
                    ['settings', n.settings, true],
                  ]
                : [
                    ['dashboard', n.dashboard],
                    ['tasks', n.tasks],
                    ['analytics', n.analytics],
                    ['settings', n.settings, true],
                  ]
            ).map(([target, label, soon]) => (
              <button
                key={target}
                className={`side-panel-item ${isActive(target) ? 'active' : ''}`}
                aria-current={isActive(target) ? 'page' : undefined}
                disabled={soon}
                onClick={() => navigate(target)}
              >
                <span className="nav-copy">{label}</span>
                {soon && <span className="badge">{n.soon}</span>}
              </button>
            ))}
          </div>
          {project && (
            <div className="nav-caption eyebrow pipeline-header">
              <div className="pipeline-title">
                {ui.pipeline} <span className="pipeline-count">17</span>
              </div>
              <div className="pipeline-actions">
                <button
                  type="button"
                  className="pipeline-bulk-btn"
                  onClick={() => setAllModules(true)}
                  disabled={enabledModules.length === moduleIds.length}
                >
                  <span className="pipeline-bulk-pill">{t.enableAll}</span>
                </button>
                <button
                  type="button"
                  className="pipeline-bulk-btn"
                  onClick={() => setAllModules(false)}
                  disabled={enabledModules.length === 0}
                >
                  <span className="pipeline-bulk-pill">{t.disableAll}</span>
                </button>
              </div>
            </div>
          )}
          {project && (
            <div role="navigation" aria-label="Modules">
              {moduleNames[lang].map((name, i) => {
                const n = i + 1
                const missing = missingInputs(project, n)
                const Icon = icons[i]
                const on = enabledModules.includes(n)
                return (
                  <div key={n} className="module-row">
                    <label className="module-toggle">
                      <input
                        type="checkbox"
                        aria-label={`${n}. ${name}`}
                        checked={on}
                        onChange={() => toggleModuleOn(n)}
                      />
                    </label>
                    <button
                      className="side-panel-item module-link"
                      onClick={() => scrollToModule(n)}
                    >
                      <Icon className="nav-icon side-panel-item-icon" size={21} />
                      <span className="nav-copy">
                        <span>
                          {n}. {name}
                        </span>
                        <small>
                          {requiredModules.includes(n)
                            ? { en: 'Required', es: 'Obligatorio', ja: '必須' }[lang]
                            : { en: 'Optional', es: 'Opcional', ja: '任意' }[lang]}
                          {` · ${t[project.modules?.[n]?.status] || t.pending}`}
                        </small>
                        {i >= 8 && <span className="badge side-panel-badge">{ui.metadata}</span>}
                        {missing.length > 0 && (
                          <small className="missing-input">
                            {t.blocked}: {missing.map((k) => inputLabels[lang][k]).join(', ')}
                          </small>
                        )}
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </nav>
        <div className="account-panel side-panel-footer">
          <div className="account-identity">
            <span className="avatar">
              <UserRound size={20} />
            </span>
            <div>
              <small>{ui.account}</small>
              <span title={user.email}>{user.email}</span>
            </div>
          </div>
          <button onClick={onLogout}>
            <LogOut size={18} />
            {messages[lang].logout}
          </button>
        </div>
      </aside>
      <main
        className={!channel ? 'dashboard-layout' : !project ? 'channel-layout' : 'content-layout'}
      >
        <div className="page-heading">
          <div className="page-heading-lead">
            {currentChannel && !project && <ChannelLogo channel={currentChannel} />}
            <div className="page-heading-copy">
              <p className="eyebrow">
                {currentChannel?.name || ui.workspace} <span className="accent-dot" />{' '}
                {currentChannel ? platforms[currentChannel.platform] : n.channels}
              </p>
              <h1>{project ? project.name : currentChannel ? currentChannel.name : n.dashboard}</h1>
              {currentChannel && !project && currentChannel.accountUrl && (
                <a
                  className="channel-account-link"
                  href={currentChannel.accountUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {currentChannel.accountUrl}
                </a>
              )}
              <p>{ui.subtitle}</p>
            </div>
          </div>
          <span className="badge workspace-badge">{ui.metadata}</span>
        </div>
        {currentChannel && !project && channelPanel === 'main' && (
          <TopProductsStrip products={products} lang={lang} />
        )}
        {project && (
          <MediaGallery key={project.id} files={publicationMedia(project.modules)} lang={lang} />
        )}
        {currentChannel && !project && (
          <div className="stats-strip">
            <div>
              <FolderOpen size={19} />
              <strong>{publications.length}</strong>
              <span>{t.publications}</span>
            </div>
            <div>
              <Link size={19} />
              <strong>{references.length}</strong>
              <span>{t.references}</span>
            </div>
            <div>
              <Layers size={19} />
              <strong>{channels.length}</strong>
              <span>{t.channels}</span>
            </div>
          </div>
        )}
        {routeError && <p role="alert">{routeMessages[lang][routeError]}</p>}
        {soon && (
          <section id={section} className="card glass-card">
            <h2>
              {n[section]} <span className="badge">{n.soon}</span>
            </h2>
            <p role="status">{routeMessages[lang].soon}</p>
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {identityEdit && (
          <ChannelIdentityForm
            key={identityEdit.id || 'new'}
            channel={identityEdit}
            lang={lang}
            busy={busy}
            onSave={saveChannel}
          />
        )}
        {!channel ? (
          <>
            <section id="channels" className="card glass-card">
              <div className="card-head">
                <h2>{t.channels}</h2>
                <button
                  className="channel-new"
                  aria-label={t.newChannel}
                  onClick={() => setChannelEdit({})}
                >
                  <Plus size={16} />
                  <span className="channel-new-label">{t.newChannel}</span>
                </button>
              </div>
              <p className="channel-help">{n.channelHelp}</p>
              <div className="channel-grid">
                {channels.map((item) => (
                  <button
                    key={item.id}
                    className="channel-card"
                    onClick={() => {
                      setChannel(item.id)
                    }}
                  >
                    <ChannelLogo channel={item} />
                    <span className="channel-name">{item.name}</span>
                  </button>
                ))}
              </div>
              {!channels.length && <p>{t.empty}</p>}
            </section>
            <TasksOverview
              groups={taskGroups}
              lang={lang}
              busy={busy}
              onToggle={toggleDashboardTask}
            />
            <section id="analytics" className="card glass-card analytics-placeholder">
              <ChartNoAxesCombined size={32} />
              <h2>
                {n.analytics} <span className="badge">{n.soon}</span>
              </h2>
              <p>{n.analyticsHelp}</p>
            </section>
          </>
        ) : (
          <>
            <div className={project ? 'content-context' : 'channel-context'}>
              {!project && channelPanel === 'main' && (
                <div className="workspace-overview">
                  <section id="publications" className="card glass-card publication-tools">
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
                  </section>
                </div>
              )}
              {!project && channelPanel === 'references' && (
                <div className="workspace-overview">
                  <section id="references" className="card glass-card reference-section">
                    <h2>{t.references}</h2>
                    <button disabled={busy} onClick={() => setReferenceEdit({})}>
                      {t.newReference}
                    </button>
                    {!references.length && <p className="empty-inline">{t.empty}</p>}
                    {references.map((r) => (
                      <div className="card glass-card reference-account" key={r.id}>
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
                        <ReferenceFilter
                          reference={r}
                          lang={lang}
                          busy={busy}
                          onAdd={(post) => addReferencePost(r, post)}
                          onRemove={(postId) => removeReferencePost(r, postId)}
                        />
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
                </div>
              )}
              {!project && channelPanel === 'products' && (
                <ProductsSection
                  products={products}
                  lang={lang}
                  busy={busy}
                  onAdd={addProduct}
                  onToggleTop={toggleTop}
                  onMoveTop={shiftTop}
                  onRotate={rotateFocus}
                  onRemove={removeProduct}
                  onAddIdea={(product, body) => saveIdeas(product, addIdea(product.ideas, body))}
                  onUpdateIdea={(product, index, body) =>
                    saveIdeas(product, updateIdea(product.ideas, index, body))
                  }
                  onRemoveIdea={(product, index) =>
                    saveIdeas(product, removeIdea(product.ideas, index))
                  }
                />
              )}
              {!project && channelPanel === 'tasks' && (
                <TasksSection
                  tasks={tasks}
                  lang={lang}
                  busy={busy}
                  onCreate={addTask}
                  onUpdate={updateTask}
                  onToggle={toggleTask}
                  onRemove={removeTask}
                />
              )}
              {project && (
                <div className="module-list">
                  {enabledModules.map((n) => (
                    <ModuleSection key={n} n={n} project={project} lang={lang}>
                      <ModuleEditor
                        key={`${project.id}-${n}-${editorVersion}`}
                        {...{ project, module: n, lang, busy }}
                        channel={currentChannel}
                        uid={user.uid}
                        onSave={async (data, status, meta, revision) => {
                          await run(async () => {
                            // La portada de un video se guarda como foto fija: si el
                            // primer archivo del módulo 2 es un video y no hay una
                            // portada fijada a mano, se genera el póster y se sube a
                            // la carpeta de ESTA publicación. Si algo falla, se deja
                            // el respaldo (el primer archivo) tal cual.
                            let coverMeta = meta
                            if (
                              n === 2 &&
                              identityStorageEnabled &&
                              !String(meta.coverUrl || '').trim()
                            ) {
                              const cover = await publicationPoster({
                                uid: user.uid,
                                channelId: channel,
                                publicationId: project.id,
                                files: data.files,
                                upload: uploadIdentityImage,
                                build: posterFromVideoUrl,
                              })
                              if (cover) coverMeta = { ...meta, coverUrl: cover }
                            }
                            const next = await actions.updateModule(
                              user.uid,
                              channel,
                              { ...project, updatedAt: revision },
                              n,
                              data,
                              status,
                              coverMeta,
                            )
                            setPublications((items) =>
                              items.map((item) => (item.id === next.id ? next : item)),
                            )
                            setEditorVersion((v) => v + 1)
                          })
                        }}
                      />
                    </ModuleSection>
                  ))}
                </div>
              )}
              {!project &&
                channelPanel === 'main' &&
                publications.length > 0 &&
                publicationGroups(publications, {
                  brokenDown: t.brokenDown,
                  recorded: t.recorded,
                  finished: t.finished,
                }).map((group) => (
                  <section key={group.id} className="publication-group" data-group={group.id}>
                    <h3 className="publication-group-title">
                      {group.label} · {group.items.length}
                    </h3>
                    <div className="publication-grid">
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          className={`publication-card ${selected === item.id ? 'selected' : ''}`}
                          aria-pressed={selected === item.id}
                          onClick={() => setSelected(item.id)}
                        >
                          <PublicationThumb item={item} label={mediaMessages[lang].play} />
                          <div className="publication-info">
                            <small>
                              {ui.states[item.status] || item.status} ·{' '}
                              {new Date(item.updatedAt).toLocaleDateString(lang)}
                            </small>
                            <h3>{item.name}</h3>
                            <div className="progress-track">
                              <span style={{ width: `${publicationProgress(item).percent}%` }} />
                            </div>
                            <small>
                              {publicationProgress(item).complete} /{' '}
                              {publicationProgress(item).total}
                            </small>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              {project && (
                <section id="overview" className="card glass-card content-overview">
                  <h2>{n.overview}</h2>
                  <p>
                    {currentChannel?.name} · {project.name}
                  </p>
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
                </section>
              )}
              {!project && channelPanel === 'main' && !publications.length && (
                <div className="card empty-inline channel-empty">
                  <FolderOpen size={32} />
                  <h2>{t.empty}</h2>
                  <p>{ui.startHelp}</p>
                </div>
              )}
              {project && (
                <details className="card glass-card">
                  <summary>
                    {{ en: 'Saved revisions', es: 'Historial de guardados', ja: '保存履歴' }[lang]}{' '}
                    ({history.length})
                  </summary>
                  {history.map((revision) => (
                    <details key={revision.id}>
                      <summary>{revision.savedAt}</summary>
                      <pre>{JSON.stringify(revision.snapshot, null, 2)}</pre>
                    </details>
                  ))}
                </details>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
function ModuleEditor({ project, channel, uid, module, lang, busy, onSave }) {
  const t = workspaceMessages[lang],
    index = { en: 1, es: 2, ja: 3 }[lang]
  const editorFields = fieldsForModule(module, project.modules?.[3]?.data?.type)
  const [data, setData] = useState(project.modules?.[module]?.data || {})
  const [baseRevision] = useState(project.updatedAt)
  const [status, setStatus] = useState(project.modules?.[module]?.status || 'pending')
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
        const field = editorFields.find((f) => f[0] === k)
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
    <form className="module-editor" onSubmit={submit}>
      <p>
        {t.draftHelp} {t.inputHelp}
      </p>
      {module > 8 && <p>{t.future}</p>}
      {missing.length > 0 && (
        <p className="muted">
          {t.blocked}: {missing.map((k) => inputLabels[lang][k]).join(', ')}
        </p>
      )}
      {module === 4 && project.modules?.[3]?.data?.type === 'carousel' && (
        <p className="muted">
          {
            {
              en: 'Editable slide-by-slide analysis. Record measured pixels (not target dimensions), background repetition, original text and review translation. Narrative roles:',
              es: 'Análisis editable por slide. Registra píxeles medidos (no la resolución objetivo), repetición del fondo, texto original y traducción de revisión. Roles narrativos:',
              ja: 'スライドごとに編集できます。実測ピクセル（目標解像度ではない）、背景の繰り返し、原文と確認用翻訳を記録。役割:',
            }[lang]
          }{' '}
          {carouselNarrativeRoles.join(' / ')}
        </p>
      )}
      {module === 3 && (
        <ReferenceClosenessField
          value={data.referenceClosenessPercent}
          onChange={(value) => setData({ ...data, referenceClosenessPercent: value })}
          lang={lang}
          scope="content"
        />
      )}
      {module === 8 && (
        <ScriptReferenceComparison
          project={project}
          channel={channel}
          versions={raw.versions ?? data.versions}
          lang={lang}
        />
      )}
      {module === 12 && (
        <ImageGenerationInputs
          channel={channel}
          data={data}
          lang={lang}
          onChange={(key, value) => setData({ ...data, [key]: value })}
        />
      )}
      {module === 13 && (
        <VideoModelField
          value={data.videoModel}
          onChange={(value) => setData({ ...data, videoModel: value })}
          lang={lang}
          scope="content"
        />
      )}
      {module === 5 && (
        <ModuleRecordingsField
          project={project}
          channel={channel}
          uid={uid}
          lang={lang}
          data={data}
          busy={busy}
          onChange={(recordings) => setData({ ...data, recordings })}
        />
      )}
      {module === 7 && (
        <ModuleMappingField
          project={project}
          lang={lang}
          data={data}
          busy={busy}
          onChange={(mapping) => setData({ ...data, mapping })}
        />
      )}
      {module === 4 && (
        <ModuleHtmlField
          project={project}
          channel={channel}
          uid={uid}
          lang={lang}
          data={data}
          busy={busy}
          onChange={(html) => {
            const next = { ...data }
            if (html) next.html = html
            else delete next.html
            setData(next)
          }}
        />
      )}
      {editorFields.map((field) => {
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
            ) : type === 'boolean' ? (
              <span className="field-boolean">
                <input
                  type="checkbox"
                  aria-label={field[index]}
                  checked={Boolean(data[key])}
                  onChange={(e) => setData({ ...data, [key]: e.target.checked })}
                />
                <small>{t[`${key}Help`] || ''}</small>
              </span>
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
