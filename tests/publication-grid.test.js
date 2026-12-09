import test from 'node:test'
import assert from 'node:assert/strict'
import {
  publicationBadge,
  publicationProgress,
  publicationThumb,
  previewMaxBytes,
  publicationReferenceMedia,
  publicationFinished,
  publicationGroups,
  publicationRecorded,
  publicationStage,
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
test('una publicación sin `coverUrl` usa la media del módulo 2', () => {
  const publication = mediaPublication([video, poster])
  assert.deepEqual(publicationThumb(publication), { url: video.url, kind: 'video' })
  // Dentro del mismo módulo el video GANA a la imagen: el thumbnail tiene que moverse.
  assert.deepEqual(publicationThumb(mediaPublication([poster, video])), {
    url: video.url,
    kind: 'video',
  })
})

// La media de video se marca como `video` para que la vista pinte `<video>` y no un
// `<img>` que no dibujaría nada.
test('la portada derivada de un video se marca kind `video`', () => {
  assert.equal(publicationThumb(mediaPublication([video])).kind, 'video')
  // Aunque el archivo no declare kind, la extensión decide: nunca se pinta como imagen.
  assert.equal(publicationThumb(mediaPublication([{ url: video.url }])).kind, 'video')
})

// Cambio de regla (Arturo, 2026-12-08): el thumbnail debe MOVERSE. El póster fijo
// (`coverUrl`) ya no manda sobre la media: queda solo como último recurso, cuando la
// publicación no tiene ningún video (por eso antes “solo algunos se movían”).
test('la media en movimiento gana al póster fijo', () => {
  assert.deepEqual(publicationThumb(mediaPublication([video], { coverUrl: poster.url })), {
    url: video.url,
    kind: 'video',
  })
})

test('sin media en ningún módulo el thumbnail es el póster', () => {
  assert.deepEqual(publicationThumb({ id: 'x', modules: {}, coverUrl: poster.url }), {
    url: poster.url,
    kind: 'image',
  })
})

test('el thumbnail sirve el video del módulo MÁS AVANZADO', () => {
  const montaje =
    'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/m13.mp4?alt=media'
  const post =
    'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/m14.mp4?alt=media'
  const conMontaje = {
    id: 'p',
    coverUrl: poster.url,
    modules: { 2: { data: { files: [video] } }, 13: { data: { path: montaje } } },
  }
  assert.deepEqual(publicationThumb(conMontaje), { url: montaje, kind: 'video' })
  const conPost = {
    ...conMontaje,
    modules: { ...conMontaje.modules, 14: { data: { path: post } } },
  }
  assert.deepEqual(publicationThumb(conPost), { url: post, kind: 'video' })
})

test('un carrusel muestra sus imágenes del módulo 12', () => {
  const item = {
    id: 'c',
    modules: { 3: { data: { type: 'carousel' } }, 12: { data: { images: [imageUrl] } } },
  }
  assert.deepEqual(publicationThumb(item), { url: imageUrl, kind: 'image' })
})

test('sin `coverUrl` ni media no hay portada (la tarjeta dibuja el marcador)', () => {
  assert.equal(publicationThumb(mediaPublication([])), null)
  assert.equal(publicationThumb({ id: 'x', name: 'sin media' }), null)
  assert.equal(publicationThumb(mediaPublication([{ url: 'javascript:alert(1)' }])), null)
})

test('una publicación que sólo tiene el desmenuzado enseña sus cuadros (no la tarjeta en blanco)', () => {
  const frame =
    'https://lemonsushi.com/uploads/vps2/creators-research/32_gyro-ball-elcapitanc1_mx/shots/s01.gif'
  const conDesmenuzado = {
    id: 'tiktok-7714187206834900232',
    modules: {
      4: {
        status: 'complete',
        data: {
          shots: [
            { number: 1, frames: [frame] },
            { number: 2, frames: ['https://lemonsushi.com/x/shots/s02.gif'] },
          ],
        },
      },
    },
  }
  assert.deepEqual(publicationThumb(conDesmenuzado), { url: frame, kind: 'image' })
  // si hay tomas pero sin cuadros, sigue sin portada
  assert.equal(
    publicationThumb({ id: 'y', modules: { 4: { data: { shots: [{ number: 1 }] } } } }),
    null,
  )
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

// --- Terminada / sin terminar (pedido de Arturo, 2026-12-08) ------------------
// Terminada = tiene media (13/14 en video, 12 o las láminas del 4 en carrusel)
// **y** copy (título o descripción del 15). Falta una de las dos: sin terminar.
const videoUrl =
  'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/v.mp4?alt=media'
const imageUrl =
  'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/s1.jpg?alt=media'
const pub = (modules) => ({ id: 'p', modules })

test('un video con montaje y título está terminado', () => {
  const item = pub({
    3: { data: { type: 'video' } },
    13: { data: { path: videoUrl } },
    15: { data: { title: '毛深い胸もこれ1台' } },
  })
  assert.equal(publicationFinished(item), true)
})

test('un video con montaje pero sin copy no está terminado', () => {
  const item = pub({ 13: { data: { path: videoUrl } }, 15: { data: { title: '  ' } } })
  assert.equal(publicationFinished(item), false)
})

test('un video con copy pero sin montaje no está terminado', () => {
  const item = pub({ 13: { data: {} }, 15: { data: { description: 'texto' } } })
  assert.equal(publicationFinished(item), false)
})

test('el post del módulo 14 también cuenta como media', () => {
  const item = pub({ 14: { data: { path: videoUrl } }, 15: { data: { title: 't' } } })
  assert.equal(publicationFinished(item), true)
})

test('un carrusel con imágenes y descripción está terminado', () => {
  const item = pub({
    3: { data: { type: 'carousel' } },
    12: { data: { images: [imageUrl] } },
    15: { data: { description: 'descripción larga' } },
  })
  assert.equal(publicationFinished(item), true)
})

test('un carrusel con las láminas en el módulo 4 está terminado', () => {
  const item = pub({
    3: { data: { type: 'carousel' } },
    4: { data: { carousel: { slides: [{ url: imageUrl }] } } },
    15: { data: { title: 't' } },
  })
  assert.equal(publicationFinished(item), true)
})

test('un carrusel con imágenes pero sin copy no está terminado', () => {
  const item = pub({ 3: { data: { type: 'carousel' } }, 12: { data: { path: imageUrl } } })
  assert.equal(publicationFinished(item), false)
})

test('una publicación sin `modules` no está terminada y no truena', () => {
  assert.equal(publicationFinished({ id: 'legacy', name: 'Sin módulos' }), false)
  assert.equal(publicationFinished({}), false)
})

test('los grupos van desmenuzados → grabados → terminados (pedido de Arturo)', () => {
  const desmenuzado = pub({ 4: { data: { shots: [{ number: 1 }] } } })
  const grabado = pub({ 5: { data: { recordings: [{ path: 'https://x/y.mp4' }] } } })
  const terminado = pub({ 13: { data: { path: videoUrl } }, 15: { data: { title: 't' } } })
  const terminadoYGrabado = pub({
    5: { data: { recordings: [{ path: 'https://x/z.mp4' }] } },
    13: { data: { path: videoUrl } },
    15: { data: { title: 't' } },
  })
  const grupos = publicationGroups([terminado, grabado, desmenuzado, terminadoYGrabado], {
    brokenDown: 'Desmenuzados',
    recorded: 'Grabados',
    finished: 'Terminados',
  })
  assert.deepEqual(
    grupos.map((g) => g.id),
    ['brokenDown', 'recorded', 'finished'],
  )
  assert.deepEqual(grupos[0].items, [desmenuzado])
  assert.deepEqual(grupos[1].items, [grabado])
  // lo terminado manda aunque tenga grabaciones
  assert.deepEqual(grupos[2].items, [terminado, terminadoYGrabado])
  assert.deepEqual(
    grupos.map((g) => g.label),
    ['Desmenuzados', 'Grabados', 'Terminados'],
  )
})

test('una grabación sin URL no convierte el caso en grabado', () => {
  assert.equal(publicationRecorded(pub({ 5: { data: { recordings: [{ path: '' }] } } })), false)
  assert.equal(
    publicationRecorded(pub({ 5: { data: { recordings: ['javascript:alert(1)'] } } })),
    false,
  )
  assert.equal(
    publicationStage(pub({ 5: { data: { recordings: [{ path: 'https://x/y.mp4' }] } } })),
    'recorded',
  )
  assert.equal(publicationStage(pub({ 4: { data: { shots: [{ number: 1 }] } } })), 'brokenDown')
  assert.equal(publicationStage({ id: 'nuevo', name: 'sin módulos' }), 'brokenDown')
})

test('los grupos vacíos se descartan y una lista vacía no produce grupos', () => {
  const terminada = pub({ 13: { data: { path: videoUrl } }, 15: { data: { title: 't' } } })
  assert.deepEqual(
    publicationGroups([terminada]).map((g) => g.id),
    ['finished'],
  )
  assert.deepEqual(publicationGroups([]), [])
  assert.deepEqual(publicationGroups(undefined), [])
})

// El thumbnail no puede tardar en cargar: el clip ligero (`previewUrl`) manda, y un
// video pesado del montaje NO se usa mientras haya póster (Arturo, 2026-12-08).
test('el clip ligero (`previewUrl`) manda sobre la media del caso', () => {
  const preview =
    'https://firebasestorage.googleapis.com/v0/b/ttchop3.firebasestorage.app/o/preview.mp4?alt=media'
  const item = {
    id: 'p',
    previewUrl: preview,
    coverUrl: poster.url,
    modules: { 13: { data: { path: video.url, bytes: 37114200 } }, 15: { data: { title: 't' } } },
  }
  assert.deepEqual(publicationThumb(item), { url: preview, kind: 'video' })
})

test('un montaje pesado no se baja en la rejilla: mientras no haya clip, se ve el póster', () => {
  const item = {
    id: 'p',
    coverUrl: poster.url,
    modules: { 13: { data: { path: video.url, bytes: previewMaxBytes + 1 } } },
  }
  assert.deepEqual(publicationThumb(item), { url: poster.url, kind: 'image' })
})

test('un video ligero sí se reproduce aunque no haya clip', () => {
  const item = {
    id: 'p',
    coverUrl: poster.url,
    modules: { 13: { data: { path: video.url, bytes: 900 * 1024 } } },
  }
  assert.deepEqual(publicationThumb(item), { url: video.url, kind: 'video' })
})

test('sin póster, un video pesado se usa como último recurso', () => {
  const item = { id: 'p', modules: { 13: { data: { path: video.url, bytes: 37114200 } } } }
  assert.deepEqual(publicationThumb(item), { url: video.url, kind: 'video' })
})
