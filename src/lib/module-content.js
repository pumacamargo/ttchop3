// Default-view helpers for the publication page.
//
// Pure functions: they read the module data already stored by the editors and
// shape it for the compact default list. They never mutate the project, never
// call the network, and never read notes/paths that are not media URLs.
import { isMediaFile } from './media.js'

const extensions = {
  video: ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi', 'ogv'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'],
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'svg'],
}
export function isHttpUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}
export function mediaKindFromUrl(url) {
  try {
    const path = new URL(url).pathname.toLowerCase()
    const dot = path.lastIndexOf('.')
    if (dot === -1) return ''
    const ext = path.slice(dot + 1)
    for (const [kind, list] of Object.entries(extensions)) if (list.includes(ext)) return kind
  } catch {
    /* Not a URL: no kind. */
  }
  return ''
}
// Un frame suele ser una URL suelta, pero un productor puede guardar un objeto con su
// propio kind. Solo se confia en un kind valido: cualquier otra cosa cae a la extension,
// para que un frame .jpg no se pinte como <video>.
const frameKind = (frame) =>
  frame && typeof frame === 'object' && ['image', 'video', 'audio'].includes(frame.kind)
    ? frame.kind
    : ''
export function mediaItem(url, name = '', hint = '') {
  if (!isHttpUrl(url)) return null
  const kind = ['image', 'video', 'audio'].includes(hint) ? hint : mediaKindFromUrl(url) || 'image'
  return { url, name, kind }
}
// Collect every media URL a module already stores, whatever its shape, so the
// default view can show thumbnails without duplicating the editors' contracts.
export function collectMedia(data = {}) {
  const items = []
  const seen = new Set()
  const push = (url, name = '', hint = '') => {
    const item = mediaItem(url, name, hint)
    if (!item || seen.has(item.url)) return
    seen.add(item.url)
    items.push(item)
  }
  if (Array.isArray(data.files))
    data.files.forEach((f) => isMediaFile(f) && push(f.url, f.name, f.kind))
  if (Array.isArray(data.images))
    data.images.forEach((i) =>
      push(typeof i === 'string' ? i : i?.url, typeof i === 'string' ? '' : i?.name),
    )
  if (typeof data.image === 'string') push(data.image, data.name || '')
  if (Array.isArray(data.recordings))
    data.recordings.forEach((r) => push(r?.path, r?.shot ? `#${r.shot}` : ''))
  if (Array.isArray(data.mapping))
    data.mapping.forEach((m) => push(m?.path, m?.finalName || (m?.shot ? `#${m.shot}` : '')))
  if (Array.isArray(data.shots))
    data.shots.forEach((s) =>
      (Array.isArray(s?.frames) ? s.frames : []).forEach((frame) =>
        push(
          typeof frame === 'string' ? frame : frame?.url,
          `#${s?.number ?? ''}`,
          frameKind(frame),
        ),
      ),
    )
  if (typeof data.path === 'string') push(data.path)
  return items
}
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const linesText = (data) =>
  Array.isArray(data.lines)
    ? data.lines
        .map((line) => text(line?.text))
        .filter(Boolean)
        .join(' ')
    : ''
// A descriptor the default view renders generically. Any empty part is skipped.
export function moduleSummary(n, project) {
  const data = project?.modules?.[String(n)]?.data || {}
  const media = (list) => list.filter(Boolean)
  const rows = (pairs) => pairs.filter(([, value]) => text(value) || typeof value === 'number')
  if (n === 1)
    return {
      links: (Array.isArray(data.candidates) ? data.candidates : [])
        .filter((candidate) => isHttpUrl(candidate?.url))
        .map((candidate) => ({
          url: candidate.url,
          label: [candidate.platform, candidate.account].filter(Boolean).join(' · '),
        })),
    }
  if (n === 2) return { media: collectMedia({ files: data.files }) }
  if (n === 3)
    return {
      rows: rows([
        ['mediaType', text(data.type)],
        ['resolution', text(data.resolution)],
        ['language', text(data.language)],
      ]),
    }
  if (n === 4) {
    const shots = Array.isArray(data.shots) ? data.shots : []
    return {
      media: media(
        shots.flatMap((shot) =>
          (Array.isArray(shot?.frames) ? shot.frames : []).map((frame) =>
            mediaItem(
              typeof frame === 'string' ? frame : frame?.url,
              `#${shot?.number ?? ''}`,
              frameKind(frame),
            ),
          ),
        ),
      ),
      text: [text(data.transcription) || linesText(data)].filter(Boolean),
    }
  }
  if (n === 5) return { media: collectMedia({ recordings: data.recordings }) }
  if (n === 6) return { media: collectMedia({ image: data.image, name: data.name }) }
  if (n === 7) return { media: collectMedia({ mapping: data.mapping }) }
  if (n === 8) {
    const versions = Array.isArray(data.versions) ? data.versions : []
    const approved =
      versions.find((version) => version?.id === data.approvedVersion) ||
      versions.filter((version) => text(version?.script)).at(-1)
    return { text: [text(approved?.script) || text(data.theme)].filter(Boolean) }
  }
  if (n === 9) return { audio: media([mediaItem(data.path, '', 'audio')]) }
  if (n === 10) return { audio: media([mediaItem(data.path, '', 'audio')]) }
  if (n === 11 || n === 12) return { media: collectMedia(data) }
  if (n === 13 || n === 14) return { media: media([mediaItem(data.path, '', 'video')]) }
  if (n === 15)
    return {
      text: [text(data.title), text(data.description)].filter(Boolean),
    }
  if (n === 16)
    return {
      rows: rows([
        ['status', project?.published ? 'published' : 'unpublished'],
        ['url', text(data.url) || text(project?.postUrl)],
      ]),
    }
  if (n === 17) {
    const modules = project?.modules || {}
    const complete = Object.values(modules).filter((m) => m?.status === 'complete').length
    return {
      rows: rows([
        ['completion', `${complete}/17`],
        ['status', project?.status || 'idea'],
        ['url', text(project?.postUrl)],
      ]),
    }
  }
  return {}
}
export const moduleViewMessages = {
  en: {
    advanced: 'Advanced',
    toggle: 'Show module',
    empty: 'No data yet.',
    mediaType: 'Media type',
    resolution: 'Resolution',
    language: 'Language',
    status: 'Status',
    url: 'URL',
    published: 'Published',
    unpublished: 'Unpublished',
    completion: 'Modules complete',
  },
  es: {
    advanced: 'Avanzado',
    toggle: 'Mostrar módulo',
    empty: 'Todavía no hay datos.',
    mediaType: 'Tipo de media',
    resolution: 'Resolución',
    language: 'Idioma',
    status: 'Estado',
    url: 'URL',
    published: 'Publicado',
    unpublished: 'Sin publicar',
    completion: 'Módulos completos',
  },
  ja: {
    advanced: '詳細',
    toggle: 'モジュールを表示',
    empty: 'まだデータがありません。',
    mediaType: 'メディア種別',
    resolution: '解像度',
    language: '言語',
    status: '状態',
    url: 'URL',
    published: '公開済み',
    unpublished: '未公開',
    completion: '完了モジュール',
  },
}
