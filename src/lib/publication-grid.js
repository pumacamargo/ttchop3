// La rejilla de publicaciones no puede asumir que un documento traiga `modules`:
// los documentos antiguos (o la primera entrega desde la caché de Firestore)
// pueden venir sin esa llave. Estas funciones concentran el acceso defensivo para
// que la vista del canal pinte igual, con la insignia MEDIA, en vez de tronar.
import { isHttpUrl, mediaKindFromUrl } from './module-content.js'
export const publicationModuleTotal = 17

export function publicationBadge(publication) {
  return publication?.modules?.['3']?.data?.type || 'MEDIA'
}

export function publicationProgress(publication) {
  const complete = Object.values(publication?.modules || {}).filter(
    (module) => module?.status !== 'pending',
  ).length
  return {
    complete,
    total: publicationModuleTotal,
    percent: (complete / publicationModuleTotal) * 100,
  }
}

// La media del módulo 2 (referencia) tal como la usa la tarjeta: cualquier archivo
// con URL http(s), en el orden en que se guardaron. Es a propósito más tolerante que
// `isMediaFile`: una publicación escrita por fuera de la app puede traer el archivo
// sin `kind`, y la tarjeta igual debe tener portada en vez de quedar en blanco.
export function publicationReferenceMedia(publication) {
  const files = publication?.modules?.['2']?.data?.files
  if (!Array.isArray(files)) return []
  return files.filter((file) => file && typeof file.url === 'string' && isHttpUrl(file.url))
}

// La tarjeta del canal nunca debe quedar en blanco. El `coverUrl` se guarda con la
// publicación, pero un documento escrito por fuera de la app (o la primera entrega
// desde la caché) puede traerlo vacío: en ese caso se cae al primer archivo del
// módulo 2, que es la media con la que se armó el video. Devuelve la URL y su tipo
// para que la vista pinte `<video>` cuando la portada es un video, no un `<img>`.
export function publicationCover(publication) {
  const explicit = typeof publication?.coverUrl === 'string' ? publication.coverUrl.trim() : ''
  if (explicit) return { url: explicit, kind: mediaKindFromUrl(explicit) || 'image' }
  const first = publicationReferenceMedia(publication)[0]
  if (!first) return null
  return { url: first.url, kind: first.kind || mediaKindFromUrl(first.url) || 'image' }
}
