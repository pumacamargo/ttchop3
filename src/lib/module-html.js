// Module 4 (Desmenuzar / Break down media) can carry the HTML of the breakdown.
//
// Two shapes are accepted, because we do not know which one the producer will use:
//   - an uploaded `.html` file: stored in Storage under *this* module's folder and
//     its download URL saved in the module data as `html = { url, name, size }`;
//   - a pasted link to an existing document: saved the same way with no name/size.
//
// Pure functions: no React, no network, no Firestore. The Storage path is built here
// so it can only ever be this module's folder (module 4 of the publication); reusing
// another module's path would invalidate its token and break that module's media.
export const htmlContentTypes = ['text/html', 'application/xhtml+xml']
export const maxHtmlBytes = 10 * 1024 * 1024

const isHttp = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}
const text = (value) => (typeof value === 'string' ? value.trim() : '')

// Empty file name, unknown type or too big: the widget refuses before touching Storage.
export function validateHtml(file) {
  if (!file) return 'type'
  const name = (file.name || '').toLowerCase()
  const byName = name.endsWith('.html') || name.endsWith('.htm')
  const byType = htmlContentTypes.includes(file.type)
  if (!byName && !byType) return 'type'
  if (!file.size || file.size > maxHtmlBytes) return 'size'
  return null
}

// One publication, one module folder. `moduleFolder` is fixed to 4 on purpose: the
// caller cannot point this at module 2/5/... and clobber their media.
export function moduleHtmlReference(file, uid, channelId, publicationId, id, enabled = true) {
  if (validateHtml(file)) throw new Error('Invalid HTML file')
  const storagePath = `users/${uid}/channels/${channelId}/publications/${publicationId}/modules/4/${id}.html`
  return {
    name: (file.name || 'desmenuzado.html').slice(0, 200),
    contentType: 'text/html',
    size: file.size,
    storagePath,
    status: enabled ? 'pending' : 'storage-unavailable',
    downloadUrl: '',
  }
}

// The stored value the standard view reads. It accepts either the uploaded object or
// a producer who typed a plain link in an editor field. Anything that is not an
// http(s) URL yields null, so the view paints nothing (no empty holes).
export function breakdownHtml(project, moduleN = 4) {
  const data = project?.modules?.[String(moduleN)]?.data || {}
  const stored = data.html
  if (stored && typeof stored === 'object' && isHttp(stored.url))
    return { url: stored.url, name: text(stored.name), size: Number(stored.size) || 0 }
  if (isHttp(data.htmlUrl))
    return { url: data.htmlUrl, name: text(data.htmlName), size: Number(data.htmlSize) || 0 }
  return null
}

// Editor copy, one entry per language. Kept next to the logic so both grow together.
export const htmlFieldMessages = {
  en: {
    label: 'Breakdown HTML',
    help: 'Upload the .html file (stored with this publication) or paste a link to an existing one.',
    upload: 'Upload HTML file',
    linkLabel: 'HTML link',
    linkPlaceholder: 'https://…',
    useLink: 'Use link',
    remove: 'Remove',
    invalidType: 'Only .html or .htm files are accepted.',
    invalidSize: 'The HTML file is empty or larger than 10 MB.',
    unavailable: 'Storage is not enabled, so the file cannot be uploaded. Paste a link instead.',
    failed: 'The HTML file could not be uploaded.',
    uploading: 'Uploading…',
    open: 'Open breakdown HTML',
  },
  es: {
    label: 'HTML del desmenuzado',
    help: 'Sube el archivo .html (se guarda con esta publicación) o pega el link de uno que ya exista.',
    upload: 'Subir archivo HTML',
    linkLabel: 'Link del HTML',
    linkPlaceholder: 'https://…',
    useLink: 'Usar link',
    remove: 'Quitar',
    invalidType: 'Solo se aceptan archivos .html o .htm.',
    invalidSize: 'El archivo HTML está vacío o pesa más de 10 MB.',
    unavailable: 'Storage no está habilitado, así que no se puede subir el archivo. Pega un link.',
    failed: 'No se pudo subir el archivo HTML.',
    uploading: 'Subiendo…',
    open: 'Abrir el HTML del desmenuzado',
  },
  ja: {
    label: '分析HTML',
    help: '.htmlファイルをアップロード（このプロジェクトに保存）するか、既存のリンクを貼り付けます。',
    upload: 'HTMLファイルをアップロード',
    linkLabel: 'HTMLリンク',
    linkPlaceholder: 'https://…',
    useLink: 'リンクを使う',
    remove: '削除',
    invalidType: '.html または .htm ファイルのみ対応します。',
    invalidSize: 'HTMLファイルが空か、10MBを超えています。',
    unavailable: 'Storageが無効のためアップロードできません。リンクを貼り付けてください。',
    failed: 'HTMLファイルをアップロードできませんでした。',
    uploading: 'アップロード中…',
    open: '分析HTMLを開く',
  },
}
