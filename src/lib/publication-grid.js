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

// --- Terminada / sin terminar (pedido de Arturo, 2026-12-08) ------------------
// Una publicación está TERMINADA cuando ya tiene su media —el video del módulo 13
// (o el post del 14) o, si es carrusel, las imágenes del 12— **y** su copy: el
// título o la descripción del módulo 15. Con una sola de las dos cosas sigue sin
// terminar. Se mira el DATO, no el estado del módulo: un módulo puede estar en
// `pending` con su media ya cargada (pasó con el 5 y el 7 del caso de @chuyfinds)
// y la publicación se ve vacía igual.
const isUrl = (value) => typeof value === 'string' && isHttpUrl(value.trim())
const isNonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const listHasUrl = (list) =>
  Array.isArray(list) && list.some((item) => isUrl(typeof item === 'string' ? item : item?.url))

export function publicationHasMedia(publication) {
  const modules = publication?.modules || {}
  if (publicationBadge(publication) === 'carousel') {
    const twelve = modules['12']?.data || {}
    if (isUrl(twelve.path)) return true
    if (listHasUrl(twelve.images) || listHasUrl(twelve.files) || listHasUrl(twelve.slides))
      return true
    // Un carrusel escrito por fuera de la app puede traer las láminas en el 4.
    return listHasUrl(modules['4']?.data?.carousel?.slides)
  }
  // Video (y cualquier otro tipo que se cierre con el montaje): el 13 o el 14.
  if (isUrl(modules['13']?.data?.path)) return true
  return isUrl(modules['14']?.data?.path)
}

export function publicationHasCopy(publication) {
  const fifteen = publication?.modules?.['15']?.data || {}
  return isNonEmpty(fifteen.title) || isNonEmpty(fifteen.description)
}

export function publicationFinished(publication) {
  return publicationHasMedia(publication) && publicationHasCopy(publication)
}

// Los dos grupos de la vista del canal: primero lo que sigue SIN TERMINAR (es lo
// que falta trabajar) y después lo TERMINADO. Cada grupo conserva el orden en que
// llegaron sus elementos y un grupo vacío se descarta, para no dejar un encabezado
// sin nada debajo.
export function publicationGroups(publications, labels = {}) {
  const list = Array.isArray(publications) ? publications : []
  const pending = list.filter((item) => !publicationFinished(item))
  const finished = list.filter((item) => publicationFinished(item))
  return [
    pending.length ? { id: 'unfinished', label: labels.unfinished || '', items: pending } : null,
    finished.length ? { id: 'finished', label: labels.finished || '', items: finished } : null,
  ].filter(Boolean)
}
