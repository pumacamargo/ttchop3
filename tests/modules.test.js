import test from 'node:test'
import assert from 'node:assert/strict'
import { moduleNames, requiredModules } from '../src/lib/modules.js'
import { fields, defaults } from '../src/lib/fields.js'
test('all 17 ordered modules have three translations and four required steps', () => {
  for (const names of Object.values(moduleNames)) {
    assert.equal(names.length, 17)
    assert.ok(names.every(Boolean))
  }
  assert.deepEqual(requiredModules, [3, 8, 13, 16])
})

// Arturo (2026-12-08): un caso multiproducto graba tres productos con el mismo video
// base; el interruptor vive en el módulo 3 (parámetros del video) y se pinta como
// casilla, con su ayuda al lado.
test('el módulo 3 trae el interruptor de video multiproducto en los tres idiomas', () => {
  const field = fields[3].find(([key]) => key === 'multiproduct')
  assert.ok(field, 'existe el campo multiproduct')
  assert.equal(field[4], 'boolean')
  assert.ok(field[1] && field[2] && field[3], 'tiene etiqueta en/s/ja')
  assert.equal(defaults.multiproduct, false)
})

test('el tag del producto cabe en cada archivo de media del módulo 2', () => {
  const files = fields[2].find(([key]) => key === 'files')
  assert.ok('tag' in files[5][0], 'el ejemplo de files trae tag')
})
