// Default-view helpers for the publication page.
//
// Pure functions: they read the module data already stored by the editors and
// shape it for the compact default list. They never mutate the project, never
// call the network, and never read notes/paths that are not media URLs.
import { isMediaFile } from './media.js'
import { breakdownHtml } from './module-html.js'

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
// Module 6 (Definir producto): the product the producer defined, as a thumbnail.
// Only the stored `image` URL is painted; the `name` rides underneath it. A
// missing or non-http image is no product, so the view paints nothing (no frame).
export function productThumbnail(data = {}) {
  const image = typeof data.image === 'string' ? data.image.trim() : ''
  if (!isHttpUrl(image)) return null
  return { image, name: text(data.name) }
}
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const linesText = (data) =>
  Array.isArray(data.lines)
    ? data.lines
        .map((line) => text(line?.text))
        .filter(Boolean)
        .join(' ')
    : ''
// Carrusel: un slide guarda su número/rol, el texto original y su traducción de
// revisión. El número puede venir como número o cadena; el texto original puede ser
// multilínea y se conserva tal cual (la vista lo pinta con `white-space: pre-wrap`).
const numberText = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value)
// `ignoredSlides` no tiene un tipo fijo en el contrato: cadena, número, lista u objeto.
// Se aplana a un texto legible sin inventar nada cuando viene vacío.
const ignoredText = (value) => {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (Array.isArray(value))
    return value
      .map((item) => ignoredText(item))
      .filter(Boolean)
      .join(', ')
  if (value && typeof value === 'object') {
    const parts = [value.slide ?? value.number, text(value.reason) || text(value.why)]
    return parts
      .map((part) => numberText(part))
      .filter(Boolean)
      .join(' · ')
  }
  return ''
}
// Un renglón por slide, con el original y su traducción etiquetados en el idioma activo.
const carouselSlideLine = (slide, t) => {
  if (!slide || typeof slide !== 'object') return ''
  const head = [numberText(slide.number ?? slide.index), text(slide.narrativeRole)]
    .filter(Boolean)
    .join(' · ')
  const original = text(slide?.text?.original)
  const translation = text(slide?.text?.translation)
  return [
    head,
    original && `${t.original}: ${original}`,
    translation && `${t.translation}: ${translation}`,
  ]
    .filter(Boolean)
    .join('\n')
}
// A descriptor the default view renders generically. Any empty part is skipped.
export function moduleSummary(n, project, lang = 'en') {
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
    const carousel = data.carousel
    const mediaType = text(project?.modules?.['3']?.data?.type)
    // The breakdown HTML rides along with both shapes (carousel and video).
    const html = breakdownHtml(project)
    // Carrusel cuando el módulo 3 lo declara, o cuando existe el análisis y el tipo
    // no es video/otro (publicaciones antiguas sin tipo). La forma video manda cuando
    // el tipo es video/otro, aunque quede un análisis carrusel oculto de un cambio previo.
    const isCarousel =
      mediaType === 'carousel' ||
      (!['video', 'other'].includes(mediaType) && carousel && typeof carousel === 'object')
    if (isCarousel && carousel && typeof carousel === 'object') {
      const t = moduleViewMessages[lang] || moduleViewMessages.en
      const format = carousel.format && typeof carousel.format === 'object' ? carousel.format : {}
      const arc =
        carousel.narrativeArc && typeof carousel.narrativeArc === 'object'
          ? carousel.narrativeArc
          : {}
      const slides = Array.isArray(carousel.slides) ? carousel.slides : []
      return {
        rows: rows([
          [
            'contentSlides',
            typeof format.contentSlideCount === 'number'
              ? format.contentSlideCount
              : text(format.contentSlideCount),
          ],
          ['slideSize', format.width && format.height ? `${format.width}×${format.height}` : ''],
          ['backgroundRepeat', text(format.backgroundRepetition)],
          ['ignoredSlides', ignoredText(format.ignoredSlides)],
          ['arcSequence', text(arc.sequence)],
          ['arcHook', text(arc.hook)],
          ['arcClosing', text(arc.closing)],
        ]),
        text: slides.map((slide) => carouselSlideLine(slide, t)).filter(Boolean),
        html,
      }
    }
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
      html,
    }
  }
  if (n === 5) return { media: collectMedia({ recordings: data.recordings }) }
  // Module 6 (Definir producto): the product thumbnail first, before any field.
  // The image is painted small and the name rides underneath; an empty image
  // yields no product at all, so the default view stays exactly as empty as before.
  if (n === 6) return { product: productThumbnail(data) }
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
  // Module 13 also shows the ffmpeg command that produced the video, as readable
  // text (wrapped, never truncated) alongside the final media.
  if (n === 13)
    return {
      media: media([mediaItem(data.path, '', 'video')]),
      text: [text(data.command)].filter(Boolean),
    }
  if (n === 14) return { media: media([mediaItem(data.path, '', 'video')]) }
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
    contentSlides: 'Content slides',
    slideSize: 'Size',
    backgroundRepeat: 'Background repeat',
    ignoredSlides: 'Ignored slides',
    arcSequence: 'Narrative sequence',
    arcHook: 'Hook',
    arcClosing: 'Closing',
    original: 'Original',
    translation: 'Translation',
    breakdownHtml: 'View breakdown',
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
    contentSlides: 'Slides de contenido',
    slideSize: 'Tamaño',
    backgroundRepeat: 'Repetición del fondo',
    ignoredSlides: 'Slides ignorados',
    arcSequence: 'Secuencia narrativa',
    arcHook: 'Gancho',
    arcClosing: 'Cierre',
    original: 'Original',
    translation: 'Traducción',
    breakdownHtml: 'Ver el desmenuzado',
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
    contentSlides: 'コンテンツスライド',
    slideSize: 'サイズ',
    backgroundRepeat: '背景の繰り返し',
    ignoredSlides: '除外スライド',
    arcSequence: '構成',
    arcHook: 'フック',
    arcClosing: '締め',
    original: '原文',
    translation: '翻訳',
    breakdownHtml: '分析を見る',
  },
}
