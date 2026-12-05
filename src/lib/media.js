// Producers share one contract; the gallery knows nothing about module IDs.
export const mediaProducers = [2, 5, 12, 13]
export function isMediaFile(file) {
  if (!file || !['image', 'video'].includes(file.kind) || typeof file.url !== 'string') return false
  try {
    return ['https:', 'http:'].includes(new URL(file.url).protocol)
  } catch {
    return false
  }
}
export function publicationMedia(modules = {}) {
  return mediaProducers.flatMap((id) => {
    const files = modules[id]?.data?.files
    return Array.isArray(files) ? files.filter(isMediaFile) : []
  })
}
export const mediaMessages = {
  en: {
    title: 'Media',
    empty: 'No media files registered yet.',
    close: 'Close viewer',
    open: 'Open',
    failed: 'Media could not be loaded.',
    play: 'Play',
  },
  es: {
    title: 'Media',
    empty: 'Todavía no hay archivos de media registrados.',
    close: 'Cerrar visor',
    open: 'Abrir',
    failed: 'No se pudo cargar la media.',
    play: 'Reproducir',
  },
  ja: {
    title: 'メディア',
    empty: '登録されたメディアはまだありません。',
    close: 'ビューアを閉じる',
    open: '開く',
    failed: 'メディアを読み込めませんでした。',
    play: '再生',
  },
}
