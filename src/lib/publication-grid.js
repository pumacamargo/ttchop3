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

// El thumbnail de la tarjeta SIEMPRE tiene que moverse cuando hay video, y el archivo
// que se reproduce tiene que ser CHIQUITO (Arturo, 2026-12-08: *«el video del
// thumbnail tiene que ser un archivo chiquito que no tarde en cargar»*). Orden:
//   1. `previewUrl` — el clip corto y ligero que se genera del montaje/referencia.
//   2. la media del módulo **más avanzado** —14 (el post) → 13 (el montaje) → 12 (las
//      imágenes del carrusel) → las láminas del 4 → la referencia del 2— pero **solo si
//      es ligera** (una imagen, o un video de ≤ `previewMaxBytes` declarados).
//   3. el póster fijo (`coverUrl`) mientras no haya preview: es preferible una foto
//      quieta a bajar un MP4 de decenas de MB en la rejilla.
// Dentro del mismo módulo un video gana a una imagen.
export const previewMaxBytes = 1.5 * 1024 * 1024

const asItems = (value) =>
  (value == null ? [] : Array.isArray(value) ? value : [value])
    .map((item) => (typeof item === 'string' ? { url: item } : item))
    .filter((item) => isUrl(item?.url))

const levelMedia = (...lists) => {
  const items = lists.flatMap(asItems)
  if (!items.length) return null
  const video = items.find((item) => (item.kind || mediaKindFromUrl(item.url)) === 'video')
  const pick = video || items[0]
  return {
    url: pick.url,
    kind: pick.kind || mediaKindFromUrl(pick.url) || 'image',
    bytes: Number(pick.bytes) || 0,
  }
}

const lightForGrid = (media) =>
  // Sin tamaño declarado no se puede saber: se usa (los documentos viejos no lo traen).
  media.kind !== 'video' || !media.bytes || media.bytes <= previewMaxBytes

export function publicationThumb(publication) {
  const preview = typeof publication?.previewUrl === 'string' ? publication.previewUrl.trim() : ''
  if (isUrl(preview)) return { url: preview, kind: mediaKindFromUrl(preview) || 'video' }
  const modules = publication?.modules || {}
  const data = (n) => modules[String(n)]?.data || {}
  const levels = [
    [{ url: data(14).path, bytes: data(14).bytes }], // el post: lo más avanzado del caso
    [{ url: data(13).path, bytes: data(13).bytes }], // el montaje
    [data(12).path, data(12).images, data(12).files, data(12).slides], // carrusel
    [data(4)?.carousel?.slides, data(4)?.slides], // láminas escritas por fuera de la app
    // Los cuadros del desmenuzado (módulo 4). Una publicación que sólo tiene el desmenuzado
    // —sin carátula ni referencia descargada— mostraba la tarjeta EN BLANCO aunque tuviera
    // media: pasó con el caso 41 (Gyro Ball), que tenía sus 8 tomas y 11 grabaciones.
    (data(4).shots || []).flatMap((shot) => shot?.frames || []),
    [data(2).path, data(2).files], // la referencia descargada
  ]
  let media = null
  for (const lists of levels) {
    media = levelMedia(...lists)
    if (media) break
  }
  if (media && lightForGrid(media)) return { url: media.url, kind: media.kind }
  const explicit = typeof publication?.coverUrl === 'string' ? publication.coverUrl.trim() : ''
  if (isUrl(explicit)) return { url: explicit, kind: mediaKindFromUrl(explicit) || 'image' }
  return media ? { url: media.url, kind: media.kind } : null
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

// ¿Ya hay grabaciones? (módulo 5). Son la señal de que el caso pasó de desmenuzado a grabado:
// un video del módulo 5 sin su montaje todavía no está terminado, pero ya no es un desmenuzado.
export function publicationRecorded(publication) {
  const recordings = publication?.modules?.['5']?.data?.recordings
  return (
    Array.isArray(recordings) &&
    recordings.some((item) => isUrl(typeof item === 'string' ? item : item?.path || item?.url))
  )
}

// Las tres etapas del canal, en el orden en que las numeró Arturo (2026-12-08):
// 1. Desmenuzados (todavía sin grabaciones) 2. Grabados (con grabaciones, sin cerrar)
// 3. Terminados (media y copy). Lo terminado manda: una publicación terminada que además
// tenga grabaciones se cuenta como terminada.
export const publicationStages = ['brokenDown', 'recorded', 'finished']

export function publicationStage(publication) {
  if (publicationFinished(publication)) return 'finished'
  return publicationRecorded(publication) ? 'recorded' : 'brokenDown'
}

// Los tres grupos de la vista del canal, en ese orden, con un rótulo por etapa. Cada grupo
// conserva el orden en que llegaron sus elementos y un grupo vacío se descarta, para no
// dejar un encabezado sin nada debajo.
export function publicationGroups(publications, labels = {}) {
  const list = Array.isArray(publications) ? publications : []
  return publicationStages
    .map((stage) => {
      const items = list.filter((item) => publicationStage(item) === stage)
      return items.length ? { id: stage, label: labels[stage] || '', items } : null
    })
    .filter(Boolean)
}
