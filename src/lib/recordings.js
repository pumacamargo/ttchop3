// Module 5 (Grabar / registrar media) uploads the videos the producer recorded, and
// module 7 (Relacionar grabaciones) relates those recordings to the shots.
//
// Pure logic only: no React, no network, no Firestore. The Storage path is built here
// so it can only ever be *this* module's folder (module 5 of the publication); reusing
// another module's path would invalidate its token and break that module's media.
//
// The metadata the producer used to type by hand (size, resolution, duration, date +
// shot/variant) is read from the file itself: `buildRecording` assembles it from the
// file object and the values probed in the browser (width/height/duration), and
// `parseShotVariant` proposes shot/variant from the file name convention `01A.mp4`.
export const videoExtensions = ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi', 'ogv']
export const videoContentTypes = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/ogg',
  'video/avi',
]
// Same ceiling as the Storage rule for the owner's folder (storage.rules).
export const maxVideoBytes = 200 * 1024 * 1024

const text = (value) => (typeof value === 'string' ? value.trim() : '')

// The file name is the recording's own data: it always exists, whatever the browser
// reports for the MIME type. A missing/blank name, an unknown type or a too-big file
// makes the widget refuse before touching Storage.
export function validateVideo(file) {
  if (!file) return 'type'
  const name = (file.name || '').toLowerCase()
  const dot = name.lastIndexOf('.')
  const ext = dot === -1 ? '' : name.slice(dot + 1)
  const byName = videoExtensions.includes(ext)
  const byType =
    videoContentTypes.includes(file.type) || String(file.type || '').startsWith('video/')
  if (!byName && !byType) return 'type'
  if (!file.size || file.size > maxVideoBytes) return 'size'
  return null
}

// Arturo's convention: `01A.mp4` is shot 1, variant A. Returns `{ shot, variant }` when
// the name follows it (leading zeros tolerated, an optional separator), else null so the
// widget leaves the fields for the producer to pick by hand.
export function parseShotVariant(name) {
  const base = text(name).replace(/^.*[\\/]/, '')
  const match = base.match(/^0*(\d+)[\s_-]*([a-zA-Z])(?![a-zA-Z])/)
  if (!match) return null
  const shot = Number(match[1])
  if (!Number.isFinite(shot) || shot < 1) return null
  return { shot, variant: match[2].toUpperCase() }
}

export const fileNameFromPath = (value) => {
  const raw = text(value)
  if (!raw) return ''
  const withoutQuery = raw.split(/[?#]/)[0]
  const last = withoutQuery.split('/').pop() || ''
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

const numberOrEmpty = (value) => {
  if (value === 0) return 0
  if (value === '' || value === null || value === undefined) return ''
  const n = Number(value)
  return Number.isFinite(n) ? n : ''
}
const round1 = (value) => Math.round(Number(value) * 10) / 10
const dateFrom = (value) => {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  const d = new Date(Number(value))
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

// One recording entry, exactly the shape the module already stores:
// `{ path, name, shot, variant, date, size, resolution, duration }`. The size comes from
// the file, the date from the file's own timestamp (`lastModified`, i.e. when it was
// recorded) and the resolution/duration from the browser probe; the producer only picks
// shot/variant when the name does not propose them. Nothing here is typed by hand.
export function buildRecording(file, measured = {}) {
  const shot = numberOrEmpty(measured.shot)
  const width = Math.round(Number(measured.width) || 0)
  const height = Math.round(Number(measured.height) || 0)
  return {
    path: text(measured.url),
    name: text(file?.name) || fileNameFromPath(measured.url),
    shot: shot === '' ? '' : shot,
    variant: text(measured.variant).toUpperCase().slice(0, 2),
    // A qué producto pertenece ESTE video. En un caso multiproducto las series A/B/C
    // son productos distintos, y el tag es lo que lo dice sin abrir el expediente.
    tag: text(measured.tag),
    date: dateFrom(measured.date ?? file?.lastModified),
    size: Number(file?.size) || 0,
    resolution: width && height ? `${width}x${height}` : '',
    duration: round1(measured.duration || 0),
  }
}

// One publication, one module folder. `moduleFolder` is fixed to 5 on purpose: the
// caller cannot point this at module 2/4/... and clobber their media.
export function moduleRecordingReference(file, uid, channelId, publicationId, id, enabled = true) {
  if (validateVideo(file)) throw new Error('Invalid video file')
  const name = (file.name || 'recording.mp4').slice(0, 200)
  const dot = name.lastIndexOf('.')
  const ext = dot === -1 ? 'mp4' : name.slice(dot + 1).toLowerCase()
  const storagePath = `users/${uid}/channels/${channelId}/publications/${publicationId}/modules/5/${id}.${ext}`
  return {
    name,
    contentType: String(file.type || '').startsWith('video/') ? file.type : `video/${ext}`,
    size: file.size,
    storagePath,
    status: enabled ? 'pending' : 'storage-unavailable',
    downloadUrl: '',
  }
}

// The shot numbers available to relate a recording to: those the breakdown (module 4)
// declares, plus whatever each recording already carries. Sorted, de-duplicated.
export function shotNumbers(project) {
  const shots = project?.modules?.['4']?.data?.shots
  const recordings = project?.modules?.['5']?.data?.recordings
  const numbers = new Set()
  if (Array.isArray(shots))
    shots.forEach((shot) => {
      const n = numberOrEmpty(shot?.number)
      if (n !== '') numbers.add(n)
    })
  if (Array.isArray(recordings))
    recordings.forEach((r) => {
      const n = numberOrEmpty(r?.shot)
      if (n !== '') numbers.add(n)
    })
  return [...numbers].sort((a, b) => a - b)
}

// Module 7 rows: one per recording coming from module 5, in order, carrying the shot,
// final name and approver. A previous mapping is reused when its `path` still matches,
// so re-saving does not lose manual edits (or the corrections list). Mapping entries
// whose file is no longer in module 5 are kept as `legacy` rows so nothing disappears.
export function mappingRows(project, previous = []) {
  const recordings = project?.modules?.['5']?.data?.recordings
  const options = shotNumbers(project)
  const prev = Array.isArray(previous) ? previous : []
  const rows = (Array.isArray(recordings) ? recordings : [])
    .filter((r) => r && text(r.path))
    .map((r, index) => {
      const old = prev.find((m) => m && m.path === r.path) || {}
      return {
        key: `${r.path}#${index}`,
        path: r.path,
        name: text(r.name) || fileNameFromPath(r.path),
        shot: numberOrEmpty(old.shot ?? r.shot),
        finalName: text(old.finalName) || text(r.name) || fileNameFromPath(r.path),
        approvedBy: text(old.approvedBy),
        corrections: Array.isArray(old.corrections) ? old.corrections : [],
        shotOptions: options,
        legacy: false,
      }
    })
  const known = new Set(rows.map((row) => row.path))
  const legacy = prev
    .filter((m) => m && text(m.path) && !known.has(m.path))
    .map((m, index) => ({
      key: `legacy-${index}-${m.path}`,
      path: m.path,
      name: fileNameFromPath(m.path),
      shot: numberOrEmpty(m.shot),
      finalName: text(m.finalName),
      approvedBy: text(m.approvedBy),
      corrections: Array.isArray(m.corrections) ? m.corrections : [],
      shotOptions: options,
      legacy: true,
    }))
  return [...rows, ...legacy]
}

// Rows back to the stored `mapping` shape. A shot the producer left empty is dropped as
// '' (never invented), keeping the entry honest.
export function mappingFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    shot: numberOrEmpty(row.shot),
    path: text(row.path),
    finalName: text(row.finalName),
    approvedBy: text(row.approvedBy),
    corrections: Array.isArray(row.corrections) ? row.corrections : [],
  }))
}

// Editor copy, one entry per language. Kept next to the logic so both grow together.
export const recordingMessages = {
  en: {
    label: 'Recorded videos',
    help: 'Upload the videos you recorded. Size, resolution, duration and date are read from each file; a name like 01A.mp4 proposes shot 1, variant A.',
    upload: 'Add recordings',
    uploading: 'Uploading…',
    progress: 'Uploading {done}/{total}…',
    empty: 'No recordings uploaded yet.',
    shot: 'Shot',
    variant: 'Variant',
    tag: 'Product tag',
    tagPlaceholder: 'e.g. black shaver',
    resolution: 'Resolution',
    duration: 'Duration',
    size: 'Size',
    date: 'Date',
    remove: 'Remove',
    replace: 'Replace',
    replacing: 'Replacing…',
    invalidType: 'Only video files are accepted.',
    invalidSize: 'The video is empty or larger than 200 MB.',
    unavailable: 'Storage is not enabled, so videos cannot be uploaded.',
    failed: 'The video could not be uploaded.',
    savedPath: 'Saved path',
  },
  es: {
    label: 'Videos grabados',
    help: 'Sube los videos que grabaste. El tamaño, la resolución, la duración y la fecha se leen de cada archivo; un nombre como 01A.mp4 propone el shot 1, variante A.',
    upload: 'Agregar grabaciones',
    uploading: 'Subiendo…',
    progress: 'Subiendo {done}/{total}…',
    empty: 'Todavía no hay grabaciones subidas.',
    shot: 'Shot',
    variant: 'Variante',
    tag: 'Tag del producto',
    tagPlaceholder: 'p. ej. rasuradora negra',
    resolution: 'Resolución',
    duration: 'Duración',
    size: 'Tamaño',
    date: 'Fecha',
    remove: 'Quitar',
    replace: 'Reemplazar',
    replacing: 'Reemplazando…',
    invalidType: 'Solo se aceptan archivos de video.',
    invalidSize: 'El video está vacío o pesa más de 200 MB.',
    unavailable: 'Storage no está habilitado, así que no se pueden subir los videos.',
    failed: 'No se pudo subir el video.',
    savedPath: 'Ruta guardada',
  },
  ja: {
    label: '撮影した動画',
    help: '撮影した動画をアップロードします。サイズ・解像度・長さ・日付は各ファイルから読み取られます。01A.mp4 のような名前はショット1・バリアントAを提案します。',
    upload: '撮影素材を追加',
    uploading: 'アップロード中…',
    progress: 'アップロード中 {done}/{total}…',
    empty: 'まだ撮影素材がありません。',
    shot: 'ショット',
    variant: 'バリアント',
    tag: '商品タグ',
    tagPlaceholder: '例: 黒いシェーバー',
    resolution: '解像度',
    duration: '長さ',
    size: 'サイズ',
    date: '日付',
    remove: '削除',
    replace: '置き換え',
    replacing: '置き換え中…',
    invalidType: '動画ファイルのみ対応します。',
    invalidSize: '動画が空か、200MBを超えています。',
    unavailable: 'Storageが無効のため、動画をアップロードできません。',
    failed: '動画をアップロードできませんでした。',
    savedPath: '保存パス',
  },
}

export const mappingMessages = {
  en: {
    label: 'Recordings → shots',
    help: 'Relate each recording to its shot. The recordings come from module 5; there are no paths to type.',
    empty: 'Module 5 has no recordings yet.',
    emptyHelp: 'Upload recordings in module 5 first.',
    recording: 'Recording',
    shot: 'Shot',
    none: '—',
    finalName: 'Final name',
    approvedBy: 'Approved by',
    remove: 'Remove',
    legacy: 'Saved mapping',
  },
  es: {
    label: 'Grabaciones → tomas',
    help: 'Relaciona cada grabación con su toma. Las grabaciones vienen del módulo 5; no hay rutas que teclear.',
    empty: 'El módulo 5 todavía no tiene grabaciones.',
    emptyHelp: 'Sube primero las grabaciones en el módulo 5.',
    recording: 'Grabación',
    shot: 'Shot',
    none: '—',
    finalName: 'Nombre final',
    approvedBy: 'Aprobado por',
    remove: 'Quitar',
    legacy: 'Mapa guardado',
  },
  ja: {
    label: '撮影 → ショット',
    help: '各撮影素材を対応するショットに関連付けます。素材はモジュール5から取得し、パスの入力は不要です。',
    empty: 'モジュール5にまだ撮影素材がありません。',
    emptyHelp: '先にモジュール5で撮影素材をアップロードしてください。',
    recording: '撮影素材',
    shot: 'ショット',
    none: '—',
    finalName: '最終ファイル名',
    approvedBy: '承認者',
    remove: '削除',
    legacy: '保存済みマッピング',
  },
}
