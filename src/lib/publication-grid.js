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

// El thumbnail de la tarjeta SIEMPRE tiene que moverse cuando hay video (Arturo,
// 2026-12-08). Se sirve la media del módulo **más avanzado** que ya tenga archivo
// —14 (el post) → 13 (el montaje) → 12 (las imágenes del carrusel) → las láminas del
// 4 → la media de referencia del 2— y la foto fija (`coverUrl`, el póster) queda
// como ÚLTIMO recurso, para cuando no hay ningún video: por eso antes “solo algunos
// se movían” (las publicaciones con póster enseñaban la foto y no el video).
// Dentro del mismo módulo un video gana a una imagen.
const asUrls = (value) => {
  // Un `path` es una URL suelta; `files`/`images`/`slides` son listas. Antes solo se
  // miraban las listas y por eso el módulo 13 (un `path`) nunca entraba.
  const list = value == null ? [] : Array.isArray(value) ? value : [value]
  return list
    .map((item) => (typeof item === 'string' ? item : item?.url))
    .filter((url) => isUrl(url))
}

const levelMedia = (...lists) => {
  const urls = lists.flatMap(asUrls)
  if (!urls.length) return null
  const url = urls.find((item) => mediaKindFromUrl(item) === 'video') || urls[0]
  return { url, kind: mediaKindFromUrl(url) || 'image' }
}

export function publicationThumb(publication) {
  const modules = publication?.modules || {}
  const data = (n) => modules[String(n)]?.data || {}
  const levels = [
    [data(14).path], // el post: lo más avanzado del caso
    [data(13).path], // el montaje
    [data(12).path, data(12).images, data(12).files, data(12).slides], // carrusel
    [data(4)?.carousel?.slides, data(4)?.slides], // láminas escritas por fuera de la app
    [data(2).path, data(2).files], // la referencia descargada
  ]
  for (const lists of levels) {
    const found = levelMedia(...lists)
    if (found) return found
  }
  const explicit = typeof publication?.coverUrl === 'string' ? publication.coverUrl.trim() : ''
  if (isUrl(explicit)) return { url: explicit, kind: mediaKindFromUrl(explicit) || 'image' }
  return null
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
