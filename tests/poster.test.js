import test from 'node:test'
import assert from 'node:assert/strict'
import {
  publicationPosterPath,
  firstReferenceVideo,
  publicationPoster,
  posterWidth,
  posterContentType,
} from '../src/lib/poster.js'

const video = {
  url: 'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/reel.mp4?alt=media',
  name: 'reel.mp4',
  kind: 'video',
}
const image = {
  url: 'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/slide01.jpg?alt=media',
  name: 'slide01.jpg',
  kind: 'image',
}

// La portada de un video pesa decenas de KB a 720 px, no MB.
test('el póster se mide a 720 px de ancho y en WebP', () => {
  assert.equal(posterWidth, 720)
  assert.equal(posterContentType, 'image/webp')
})

// Una publicación, una carpeta de portada: nunca la ruta de un módulo (pisarla
// invalidaría su token y dejaría su media rota).
test('la ruta del póster es de la publicación y no de un módulo', () => {
  const path = publicationPosterPath('owner', 'channel', 'pub', 'uuid')
  assert.equal(path, 'users/owner/channels/channel/publications/pub/poster/uuid.webp')
  assert.ok(!path.includes('/modules/'))
  assert.equal(
    publicationPosterPath('owner', 'channel', 'pub'),
    'users/owner/channels/channel/publications/pub/poster/poster.webp',
  )
})

// Solo el primer archivo VIDEO necesita póster; una imagen se usa tal cual.
test('firstReferenceVideo solo dispara con el primer archivo de video', () => {
  assert.equal(firstReferenceVideo([video, image]), video)
  assert.equal(firstReferenceVideo([image, video]), null)
  assert.equal(firstReferenceVideo([]), null)
  assert.equal(firstReferenceVideo(undefined), null)
  assert.equal(firstReferenceVideo([{ url: 'not-a-url', kind: 'video' }]), null)
  // Sin `kind`, la extensión decide: un .mp4 sigue siendo video.
  assert.equal(firstReferenceVideo([{ url: video.url }])?.url, video.url)
})

test('publicationPoster guarda el póster en la carpeta de la publicación', async () => {
  const calls = []
  const url = await publicationPoster({
    uid: 'owner',
    channelId: 'channel',
    publicationId: 'pub',
    files: [video, image],
    build: async (source, width) => {
      calls.push({ source, width })
      return 'poster-bytes'
    },
    upload: async (asset, blob) => {
      calls.push({ asset, blob })
      return { downloadUrl: `https://example.invalid/${asset.storagePath}` }
    },
  })
  assert.equal(
    url,
    'https://example.invalid/users/owner/channels/channel/publications/pub/poster/poster.webp',
  )
  assert.deepEqual(calls[0], { source: video.url, width: posterWidth })
  assert.equal(
    calls[1].asset.storagePath,
    'users/owner/channels/channel/publications/pub/poster/poster.webp',
  )
  assert.equal(calls[1].asset.contentType, posterContentType)
  assert.equal(calls[1].blob, 'poster-bytes')
})

// El respaldo nunca se pierde: si el primer archivo es una imagen, el navegador no
// puede sacar el cuadro, o la subida falla, no se sube nada y la tarjeta usa el
// primer archivo (aunque sea el video) como hasta ahora.
test('publicationPoster no sube nada cuando no hay video o algo falla', async () => {
  let uploads = 0
  const upload = async () => {
    uploads += 1
    return { downloadUrl: 'x' }
  }
  const base = { uid: 'o', channelId: 'c', publicationId: 'p', upload }

  assert.equal(
    await publicationPoster({ ...base, files: [image], build: async () => 'blob' }),
    null,
  )
  assert.equal(await publicationPoster({ ...base, files: [video], build: async () => null }), null)
  assert.equal(
    await publicationPoster({
      ...base,
      files: [video],
      build: async () => {
        throw new Error('no canvas')
      },
    }),
    null,
  )
  assert.equal(
    await publicationPoster({
      ...base,
      files: [video],
      build: async () => 'blob',
      upload: async () => {
        throw new Error('storage down')
      },
    }),
    null,
  )
  assert.equal(uploads, 0)
})
