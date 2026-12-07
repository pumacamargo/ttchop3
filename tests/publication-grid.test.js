import test from 'node:test'
import assert from 'node:assert/strict'
import {
  publicationBadge,
  publicationProgress,
  publicationCover,
  publicationReferenceMedia,
} from '../src/lib/publication-grid.js'
import { newPublication, moduleAction } from '../src/lib/project.js'
import { createActions } from '../src/lib/actions.js'

// La rejilla del canal hace `item.modules['3'].data.type || 'MEDIA'`. Un documento
// viejo o la primera entrega en caché puede no traer `modules`, y eso tumbaba toda
// la página. Estos casos cubren ese escenario: la vista debe pintar la insignia
// MEDIA (y contar 0/17) en vez de lanzar.
test('una publicación sin `modules` muestra la insignia MEDIA', () => {
  assert.equal(publicationBadge({ id: 'legacy', name: 'Sin módulos' }), 'MEDIA')
})

test('una publicación con `modules` vacío muestra la insignia MEDIA', () => {
  assert.equal(publicationBadge({ id: 'empty', modules: {} }), 'MEDIA')
})

test('el tipo del módulo 3 declarado se respeta', () => {
  assert.equal(publicationBadge({ modules: { 3: { data: { type: 'video' } } } }), 'video')
})

test('el progreso tolera `modules` ausente o vacío', () => {
  assert.deepEqual(publicationProgress({}), { complete: 0, total: 17, percent: 0 })
  assert.deepEqual(publicationProgress({ modules: {} }), { complete: 0, total: 17, percent: 0 })
})

test('el progreso cuenta los módulos que no están pendientes', () => {
  assert.deepEqual(
    publicationProgress({
      modules: { 3: { status: 'complete' }, 4: { status: 'pending' } },
    }),
    { complete: 1, total: 17, percent: (1 / 17) * 100 },
  )
})

const video = {
  url: 'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/reel.mp4?alt=media',
  name: 'reel.mp4',
  kind: 'video',
}
const poster = {
  url: 'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/poster.jpg?alt=media',
  name: 'poster.jpg',
  kind: 'image',
}
const mediaPublication = (files, extra = {}) => ({
  ...newPublication('Hamaca'),
  modules: { 2: { status: 'complete', data: { url: 'https://tiktok.com/@x', files } } },
  ...extra,
})

// Caso base: el documento escrito por fuera de la app trae `coverUrl` vacío pero
// media en el módulo 2. La tarjeta no puede quedar en blanco: usa el primer archivo.
test('una publicación sin `coverUrl` usa el primer archivo del módulo 2', () => {
  const publication = mediaPublication([video, poster])
  assert.deepEqual(publicationCover(publication), { url: video.url, kind: 'video' })
  assert.deepEqual(publicationCover(mediaPublication([poster, video])), {
    url: poster.url,
    kind: 'image',
  })
})

// La media de video se marca como `video` para que la vista pinte `<video>` y no un
// `<img>` que no dibujaría nada.
test('la portada derivada de un video se marca kind `video`', () => {
  assert.equal(publicationCover(mediaPublication([video])).kind, 'video')
  // Aunque el archivo no declare kind, la extensión decide: nunca se pinta como imagen.
  assert.equal(publicationCover(mediaPublication([{ url: video.url }])).kind, 'video')
})

test('un `coverUrl` explícito manda sobre la media del módulo 2', () => {
  assert.deepEqual(publicationCover(mediaPublication([video], { coverUrl: poster.url })), {
    url: poster.url,
    kind: 'image',
  })
})

test('sin `coverUrl` ni media no hay portada (la tarjeta dibuja el marcador)', () => {
  assert.equal(publicationCover(mediaPublication([])), null)
  assert.equal(publicationCover({ id: 'x', name: 'sin media' }), null)
  assert.equal(publicationCover(mediaPublication([{ url: 'javascript:alert(1)' }])), null)
})

test('publicationReferenceMedia filtra a solo archivos con URL http(s)', () => {
  assert.deepEqual(publicationReferenceMedia(mediaPublication([null, {}, video])), [video])
  assert.deepEqual(publicationReferenceMedia({}), [])
})

// Al guardar la media del módulo 2 la app rellena `coverUrl` con el primer archivo.
test('guardar el módulo 2 rellena `coverUrl` solo si aún no hay una', () => {
  const saved = moduleAction(
    newPublication('Media'),
    2,
    { url: 'https://tiktok.com/@ref', files: [video, poster] },
    'complete',
  )
  assert.equal(saved.coverUrl, video.url)

  const kept = moduleAction(
    mediaPublication([video], { coverUrl: poster.url }),
    2,
    { url: 'https://tiktok.com/@ref', files: [video] },
    'complete',
  )
  assert.equal(kept.coverUrl, poster.url)
})

// El formulario siempre envía `coverUrl` (aunque esté vacío): un valor vacío no debe
// borrar la portada derivada de la media.
test('updateModule nunca borra la portada con un `coverUrl` vacío', async () => {
  const writes = []
  const actions = createActions(
    async (uid, channel, collection, id, data) => {
      writes.push(data)
      return data
    },
    async () => ({}),
  )
  const base = mediaPublication([video])
  const next = await actions.updateModule(
    'uid',
    'channel',
    base,
    2,
    base.modules['2'].data,
    'complete',
    {
      coverUrl: '',
    },
  )
  assert.equal(next.coverUrl, video.url)
  assert.equal(writes[0].coverUrl, video.url)

  const explicit = await actions.updateModule(
    'uid',
    'channel',
    base,
    2,
    base.modules['2'].data,
    'complete',
    {
      coverUrl: poster.url,
    },
  )
  assert.equal(explicit.coverUrl, poster.url)
})
