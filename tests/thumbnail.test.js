import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avatarSource,
  channelLogoSource,
  thumbnailPath,
  thumbnailPx,
  thumbnailContentType,
  productThumbnailSource,
} from '../src/lib/thumbnail.js'
import { imageReference, uploadIdentityFiles } from '../src/lib/identity.js'

const file = { name: 'brand.png', type: 'image/png', size: 100 }

// Module 6 (Definir producto) paints the stored image small. Only an http(s) URL is
// a thumbnail source; anything else (empty field, NAS path) yields '' so the module
// paints nothing instead of an empty frame.
test('the product thumbnail source accepts only a paint-ready http URL', () => {
  assert.equal(
    productThumbnailSource(' https://storage.example.com/modules/6/p.jpg '),
    'https://storage.example.com/modules/6/p.jpg',
  )
  assert.equal(productThumbnailSource(''), '')
  assert.equal(productThumbnailSource('   '), '')
  assert.equal(productThumbnailSource('NAS/product.png'), '')
  assert.equal(productThumbnailSource('not-a-url'), '')
  assert.equal(productThumbnailSource(undefined), '')
  assert.equal(productThumbnailSource(null), '')
})

test('thumbnail path is the sibling webp of the original upload', () => {
  assert.equal(thumbnailPx, 128)
  assert.equal(thumbnailContentType, 'image/webp')
  assert.equal(
    thumbnailPath('users/u/channels/c/identity/logo/uuid.png'),
    'users/u/channels/c/identity/logo/uuid-thumb.webp',
  )
  assert.equal(
    thumbnailPath('users/u/channels/c/identity/logo/uuid.jpeg'),
    'users/u/channels/c/identity/logo/uuid-thumb.webp',
  )
  assert.equal(thumbnailPath(''), '')
})

test('avatar source prefers the thumbnail and always falls back to the original', () => {
  assert.equal(avatarSource({ thumbUrl: 'small', downloadUrl: 'big' }), 'small')
  assert.equal(avatarSource({ thumbUrl: '', downloadUrl: 'big' }), 'big')
  assert.equal(avatarSource({ downloadUrl: 'big' }), 'big')
  assert.equal(avatarSource({}), '')
  assert.equal(avatarSource(null), '')
})

// La lista y la tarjeta de canales pintan la miniatura ligera (2-7 KB), nunca el
// logo original (hasta 1.5 MB). Un canal sin asset `ready` cae al logo heredado.
test('el logo del canal prefiere la miniatura y no el logo original', () => {
  const ready = {
    identity: {
      assets: { logo: { status: 'ready', thumbUrl: 'thumb', downloadUrl: 'original' } },
    },
  }
  assert.equal(channelLogoSource(ready), 'thumb')
  assert.equal(
    channelLogoSource({
      identity: { assets: { logo: { status: 'ready', downloadUrl: 'original' } } },
    }),
    'original',
  )
  assert.equal(channelLogoSource({ identity: { logo: 'legacy' } }), 'legacy')
  assert.equal(channelLogoSource({ logo: 'legacy-top' }), 'legacy-top')
  assert.equal(channelLogoSource({ identity: { assets: { logo: { status: 'pending' } } } }), '')
  assert.equal(channelLogoSource(null), '')
})

test('the avatar slot carries a thumbnail path; other slots do not', () => {
  const logo = imageReference(file, 'owner', 'channel', 'logo', 'uuid', true)
  assert.equal(logo.storagePath, 'users/owner/channels/channel/identity/logo/uuid.png')
  assert.equal(logo.thumbStoragePath, 'users/owner/channels/channel/identity/logo/uuid-thumb.webp')
  assert.equal(logo.thumbUrl, '')
  assert.equal(
    imageReference(file, 'owner', 'channel', 'colors', 'uuid', true).thumbStoragePath,
    undefined,
  )
})

test('upload stores the thumbnail next to the original without failing the asset', async () => {
  const asset = imageReference(file, 'owner', 'channel', 'logo', 'uuid', true)
  const calls = []
  const result = await uploadIdentityFiles(
    { logo: asset },
    { logo: file },
    async (target, blob) => {
      calls.push({ path: target.storagePath, type: target.contentType, blob })
      return { downloadUrl: `https://example.invalid/${target.storagePath}` }
    },
    async () => 'thumb-bytes',
  )
  assert.equal(result.logo.status, 'ready')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].path, asset.storagePath)
  assert.deepEqual(calls[1], {
    path: asset.thumbStoragePath,
    type: thumbnailContentType,
    blob: 'thumb-bytes',
  })
  assert.equal(result.logo.thumbUrl, `https://example.invalid/${asset.thumbStoragePath}`)

  // A failing thumbnail generator leaves the asset ready and falling back to the
  // original: a list avatar must never end up empty.
  const fallback = await uploadIdentityFiles(
    { logo: asset },
    { logo: file },
    async (target) => ({ downloadUrl: `https://example.invalid/${target.storagePath}` }),
    async () => {
      throw new Error('no canvas')
    },
  )
  assert.equal(fallback.logo.status, 'ready')
  assert.equal(avatarSource(fallback.logo), fallback.logo.downloadUrl)
})
