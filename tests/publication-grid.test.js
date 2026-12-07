import test from 'node:test'
import assert from 'node:assert/strict'
import { publicationBadge, publicationProgress } from '../src/lib/publication-grid.js'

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
