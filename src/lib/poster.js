// La portada de una publicación debe ser una foto fija, nunca el video en marcha: la
// rejilla carga rápido y nada se mueve. Cuando el primer archivo del módulo 2 es un
// video, la app le saca el primer cuadro en el navegador, lo encoge a un WebP ligero
// (decenas de KB) y lo guarda en la carpeta de ESA publicación. Si es una imagen, se
// usa tal cual (ya es ligera).
//
// Los helpers puros (ruta, ancho, tipo, "¿hay video?") viven aquí y se prueban en Node;
// el trabajo de canvas queda aislado en `posterFromVideoUrl`.
import { isHttpUrl, mediaKindFromUrl } from './module-content.js'

export const posterWidth = 720
export const posterContentType = 'image/webp'
export const posterQuality = 0.82

// Una publicación, una carpeta de portada. Es `poster/`, NO la carpeta de un módulo:
// reusar la ruta de otro módulo invalidaría su token y dejaría su media rota (403).
export function publicationPosterPath(uid, channelId, publicationId, id = 'poster') {
  return `users/${uid}/channels/${channelId}/publications/${publicationId}/poster/${id}.webp`
}

// El primer archivo con URL http(s) del módulo 2, solo cuando es un VIDEO: es el único
// caso que necesita póster. Una imagen se usa tal cual y no pasa por aquí.
export function firstReferenceVideo(files) {
  const first = (Array.isArray(files) ? files : []).find(
    (file) => file && typeof file.url === 'string' && isHttpUrl(file.url),
  )
  if (!first) return null
  return (first.kind || mediaKindFromUrl(first.url)) === 'video' ? first : null
}

// Genera y guarda el póster de la portada del módulo 2 y devuelve su URL de descarga.
// Devuelve null (sin subir nada) cuando el primer archivo no es un video, cuando el
// navegador no puede sacar el cuadro, o cuando la subida falla: en todos esos casos el
// llamador conserva el respaldo (el primer archivo, aunque sea el video). Las
// dependencias se inyectan para poder probarlo sin navegador ni Storage.
export async function publicationPoster({ uid, channelId, publicationId, files, upload, build }) {
  const video = firstReferenceVideo(files)
  if (!video) return null
  try {
    const blob = await build(video.url, posterWidth)
    if (!blob) return null
    const path = publicationPosterPath(uid, channelId, publicationId)
    const { downloadUrl } = await upload(
      { storagePath: path, contentType: posterContentType },
      blob,
    )
    return downloadUrl || null
  } catch {
    return null
  }
}

// Solo navegador: primer cuadro del video, encogido a `width` px de ancho y codificado
// como WebP. `crossOrigin = 'anonymous'` es obligatorio para poder dibujar un video de
// otro origen en el canvas sin mancharlo (el bucket de ttchop3 ya manda CORS).
export function posterFromVideoUrl(url, width = posterWidth) {
  if (typeof document === 'undefined' || !isHttpUrl(url)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const video = document.createElement('video')
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      video.removeAttribute('src')
      try {
        video.load()
      } catch {
        /* El navegador limpia solo. */
      }
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), 15000)
    video.addEventListener('error', () => finish(null))
    video.addEventListener('loadeddata', async () => {
      try {
        const naturalWidth = video.videoWidth || width
        const naturalHeight = video.videoHeight || width
        const scale = Math.min(1, width / naturalWidth)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(naturalHeight * scale))
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise((done) =>
          canvas.toBlob(done, posterContentType, posterQuality),
        )
        finish(blob)
      } catch {
        finish(null)
      }
    })
    video.crossOrigin = 'anonymous'
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
  })
}
