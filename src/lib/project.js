import { isMediaFile } from './media.js'
import { imageTextMode } from './image-generation.js'
import { imageModel, videoModel } from './model-preference.js'
import { referenceCloseness } from './reference-closeness.js'
export const schemaVersion = 1
export function newPublication(name, now = new Date().toISOString()) {
  return {
    schemaVersion,
    name,
    createdAt: now,
    updatedAt: now,
    status: 'idea',
    published: false,
    postUrl: '',
    postId: '',
    publishedAt: null,
    metrics: [],
    costs: [],
    notes: '',
    coverUrl: '',
    modules: Object.fromEntries(
      Array.from({ length: 17 }, (_, i) => [String(i + 1), { status: 'pending', data: {} }]),
    ),
  }
}
export function duplicatePublication(source, suffix = 'copy', now = new Date().toISOString()) {
  const copy = structuredClone(source)
  delete copy.id
  Object.assign(copy, {
    name: `${source.name.slice(0, 200 - suffix.length - 3)} (${suffix})`,
    createdAt: now,
    updatedAt: now,
    status: 'idea',
    published: false,
    postUrl: '',
    postId: '',
    publishedAt: null,
    metrics: [],
    costs: [],
  })
  if (!copy.modules) copy.modules = {}
  for (const n of ['16', '17']) copy.modules[n] = { status: 'pending', data: {} }
  if (copy.modules['3']?.data?.name) copy.modules['3'].data.name = copy.name
  return copy
}
const present = (value) =>
  typeof value === 'string'
    ? Boolean(value.trim())
    : Array.isArray(value)
      ? value.some(present)
      : value && typeof value === 'object'
        ? Object.values(value).some(present)
        : Boolean(value)
const validUrl = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}
function hasOutput(n, data, project) {
  const listHas = (key, field) =>
    Array.isArray(data[key]) && data[key].some((item) => present(item?.[field]))
  if (n === 1)
    return listHas('candidates', 'url') && data.candidates.some((item) => validUrl(item?.url))
  if (n === 2)
    return present(data.path) || (Array.isArray(data.files) && data.files.some(isMediaFile))
  if (n === 4) {
    if (project.modules?.['3']?.data?.type === 'carousel')
      return (
        Array.isArray(data.carousel?.slides) &&
        data.carousel.slides.some((slide) => present(slide?.text?.original))
      )
    return listHas('shots', 'description')
  }
  if (n === 5) return listHas('recordings', 'path')
  if (n === 7) return listHas('mapping', 'path')
  if (n === 8) return listHas('versions', 'script')
  if (n === 15) return present(data.title)
  if (n === 16) return validUrl(data.url)
  if (n === 17) return present(project.metrics)
  const keys = {
    2: 'path',
    3: 'name',
    6: 'name',
    9: 'path',
    10: 'path',
    11: 'path',
    12: 'path',
    13: 'path',
    14: 'path',
  }
  return present(data[keys[n]])
}
export function missingInputs(project, n) {
  const d = (i) => project.modules?.[String(i)]?.data || {}
  if (project.modules?.[String(n)]?.status === 'skipped' && hasOutput(n, d(n), project)) return []
  const reference =
    hasOutput(2, d(2), project) || present(d(3).reference) || hasOutput(1, d(1), project)
  const script = hasOutput(8, d(8), project) || present(d(3).script)
  // Recording/mapping still require actual video shots, not carousel slides.
  const shots = Array.isArray(d(4).shots) && d(4).shots.some((shot) => present(shot?.description))
  const requirements = {
    1: [],
    2: [[present(d(2).url) || hasOutput(1, d(1), project), 'url']],
    3: [[reference || script, 'referenceOrScript']],
    4: [[reference, 'reference']],
    5: [[shots, 'shots']],
    6: [[present(d(6).url) || present(d(6).productId), 'product']],
    7: [
      [shots, 'shots'],
      [hasOutput(5, d(5), project), 'recordings'],
    ],
    8: [[present(d(8).theme), 'theme']],
    9: [[script, 'script']],
    10: [
      [present(d(10).tone), 'tone'],
      [present(d(10).duration), 'duration'],
    ],
    11: [[script, 'script']],
    12: [[script, 'script']],
    13: [[present(d(13).inputs), 'inputs']],
    14: [[present(d(13).path), 'finalMedia']],
    15: [
      [present(d(15).title), 'title'],
      ...(project.modules?.['3']?.data?.type === 'video'
        ? []
        : [[present(d(15).description), 'description']]),
    ],
    16: [[present(d(16).url), 'publishedUrl']],
    17: [[present(project.metrics), 'metrics']],
  }
  return (requirements[n] || []).filter(([ok]) => !ok).map(([, key]) => key)
}
export function moduleAction(project, n, data, status = 'pending') {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 17 ||
    !['pending', 'complete', 'skipped'].includes(status)
  )
    throw new Error('Invalid module action')
  if ([3, 8, 13, 16].includes(n) && status === 'skipped') throw new Error('Required module')
  if (n === 3 && 'referenceClosenessPercent' in data)
    referenceCloseness(data.referenceClosenessPercent)
  const next = structuredClone(project)
  if (!next.modules) next.modules = {}
  // Legacy documents may predate the newest module; add empty placeholders for any
  // missing key so an edit upgrades the record instead of failing validation.
  for (let i = 1; i <= 17; i += 1) {
    const key = String(i)
    if (!next.modules[key]) next.modules[key] = { status: 'pending', data: {} }
  }
  if (n === 12 && 'imageTextMode' in data) imageTextMode(data.imageTextMode)
  if (n === 12 && 'imageModel' in data) imageModel(data.imageModel)
  if (n === 13 && 'videoModel' in data) videoModel(data.videoModel)
  next.modules[String(n)] = { data: structuredClone(data), status }
  if (status === 'complete' && missingInputs(next, n).length) throw new Error('Missing input')
  if (status !== 'pending' && !hasOutput(n, data, next))
    throw new Error('Provide the module output')
  if (n === 8 && data.approvedVersion && !data.versions?.some((v) => v.id === data.approvedVersion))
    throw new Error('Unknown approved version')
  if (n === 3 && data.name?.trim()) next.name = data.name.trim()
  if (n === 16) {
    next.published = status === 'complete'
    if (!next.published && next.status === 'published') next.status = 'idea'
    next.postUrl = next.published ? data.url || '' : ''
    next.postId = next.published ? data.postId || '' : ''
    next.publishedAt = next.published ? data.date || null : null
  }
  // Al guardar la media del módulo 2 la publicación estrena portada: el primer
  // archivo pasa a `coverUrl` si todavía no hay una (el usuario puede fijar otra a
  // mano y se respeta). Así la tarjeta nunca queda en blanco aunque el documento se
  // haya creado fuera de la app.
  if (n === 2 && !present(next.coverUrl)) {
    const firstCover = (Array.isArray(data.files) ? data.files : []).find(isMediaFile)
    if (firstCover) next.coverUrl = firstCover.url
  }
  next.updatedAt = new Date().toISOString()
  return next
}
