import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  productFields,
  productMessages,
  clipboardText,
  shortTitle,
  titleLimit,
  productRecord,
  parseProductId,
  normalizeIdea,
  normalizeIdeas,
  addIdea,
  updateIdea,
  removeIdea,
  mergeProduct,
  topProducts,
  setTop,
  moveTop,
  rotateTop,
  shuffled,
  randomTopProducts,
} from '../src/lib/products.js'
import {
  productFields as extensionFields,
  productDocument,
  productImportPatch,
  productDocId,
  productPatchFields,
  toFirestoreFields,
  channelFromDocument,
  parseProductId as extensionParseProductId,
} from '../extension/product-doc.js'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

// A product document as stored in the channel's `products` sub-collection.
const product = (overrides = {}) => ({
  id: 'p_1',
  url: 'https://www.tiktok.com/shop/pdp/1729000000000000001',
  productId: '1729000000000000001',
  name: 'Hamaca de viaje',
  price: '¥2,980',
  image: 'https://example.com/hamaca.jpg',
  savedAt: '2026-12-06T10:00:00.000Z',
  savedBy: 'arturo@example.com',
  top: false,
  topOrder: 0,
  ideas: [],
  ...overrides,
})

test('the product id is read from any TikTok Shop link shape', () => {
  assert.equal(
    parseProductId('https://shop.tiktok.com/jp/pdp/1729000000000000001'),
    '1729000000000000001',
  )
  assert.equal(
    parseProductId('https://www.tiktok.com/shop/product/1729000000000000001'),
    '1729000000000000001',
  )
  assert.equal(
    parseProductId('https://www.tiktok.com/x?product_id=1729000000000000001'),
    '1729000000000000001',
  )
  assert.equal(parseProductId('1729000000000000001'), '1729000000000000001')
  // Fichas japonesas: el enlace lleva la babosa del título antes del id.
  assert.equal(
    parseProductId('https://shop.tiktok.com/jp/pdp/enchenal-lab-menzu-shieba/1733606417301014304'),
    '1733606417301014304',
  )
  assert.equal(
    parseProductId('https://shop.tiktok.com/jp/pdp/irodori-plus-ragumatto/1734373200317089338'),
    '1734373200317089338',
  )
  for (const empty of ['', '   ', 'https://www.tiktok.com/@someone', null, 42, undefined, '12'])
    assert.equal(parseProductId(empty), '')
})

test('a product record carries exactly the agreed fields, and validates its inputs', () => {
  const record = productRecord(
    { url: 'https://www.tiktok.com/shop/pdp/1729', name: '  Hamaca  ', price: ' ¥2,980 ' },
    { savedBy: 'arturo@example.com', now: '2026-12-06T00:00:00.000Z' },
  )
  assert.deepEqual(Object.keys(record).sort(), [...productFields].sort())
  assert.equal(record.name, 'Hamaca')
  assert.equal(record.price, '¥2,980')
  assert.equal(record.productId, '1729')
  assert.equal(record.image, '')
  assert.equal(record.savedAt, '2026-12-06T00:00:00.000Z')
  assert.equal(record.savedBy, 'arturo@example.com')
  assert.equal(record.top, false)
  assert.equal(record.topOrder, 0)
  assert.deepEqual(record.ideas, [])
  assert.throws(() => productRecord({ url: 'https://x.io/pdp/1' }, {}), /name/)
  assert.throws(() => productRecord({ name: 'X', url: 'javascript:alert(1)' }, {}), /http/)
})

test('ideas are added, edited and deleted without losing the note date', () => {
  let ideas = addIdea([], '  video de 3 tomas  ', '2026-12-06T00:00:00.000Z')
  assert.deepEqual(ideas, [{ text: 'video de 3 tomas', at: '2026-12-06T00:00:00.000Z' }])
  assert.throws(() => addIdea(ideas, '   '), /Empty/)
  ideas = updateIdea(ideas, 0, 'video de 5 tomas')
  assert.deepEqual(ideas, [{ text: 'video de 5 tomas', at: '2026-12-06T00:00:00.000Z' }])
  assert.throws(() => updateIdea(ideas, 3, 'x'), /Unknown/)
  assert.throws(() => updateIdea(ideas, 0, '  '), /Empty/)
  ideas = addIdea(ideas, 'segunda idea', '2026-12-06T01:00:00.000Z')
  assert.equal(ideas.length, 2)
  assert.deepEqual(
    removeIdea(ideas, 0).map((idea) => idea.text),
    ['segunda idea'],
  )
  // An unknown position is a no-op, never a crash.
  assert.equal(removeIdea(ideas, 9).length, 2)
  assert.deepEqual(normalizeIdeas('nope'), [])
  assert.deepEqual(normalizeIdeas([null, 42, { text: '  ' }]), [])
  assert.equal(normalizeIdea({ text: 'x' }).at, null)
})

test('re-importing a product refreshes the page data and keeps the user work', () => {
  const stored = product({ top: true, topOrder: 1, ideas: [{ text: 'idea', at: 'now' }] })
  const next = mergeProduct(stored, {
    name: 'Hamaca XL',
    price: '¥3,500',
    savedAt: '2026-12-07T00:00:00.000Z',
  })
  assert.equal(next.name, 'Hamaca XL')
  assert.equal(next.price, '¥3,500')
  assert.equal(next.savedAt, '2026-12-07T00:00:00.000Z')
  assert.equal(next.top, true)
  assert.equal(next.topOrder, 1)
  assert.deepEqual(next.ideas, stored.ideas)
  // The document id is never part of the stored payload.
  assert.equal('id' in next, false)
})

test('the top list marks, reorders and rotates without deleting anything', () => {
  const products = [
    product({ id: 'a', savedAt: '2026-12-01T00:00:00.000Z' }),
    product({ id: 'b', savedAt: '2026-12-02T00:00:00.000Z' }),
    product({ id: 'c', savedAt: '2026-12-03T00:00:00.000Z' }),
  ]
  assert.deepEqual(topProducts(products), [])
  let next = setTop(products, 'b', true)
  assert.deepEqual(
    topProducts(next).map((item) => [item.id, item.topOrder]),
    [['b', 0]],
  )
  next = setTop(next, 'c', true)
  assert.deepEqual(
    topProducts(next).map((item) => [item.id, item.topOrder]),
    [
      ['b', 0],
      ['c', 1],
    ],
  )
  // Moving swaps neighbours and renumbers the whole list.
  next = moveTop(next, 'c', -1)
  assert.deepEqual(
    topProducts(next).map((item) => item.id),
    ['c', 'b'],
  )
  assert.deepEqual(
    topProducts(next).map((item) => item.topOrder),
    [0, 1],
  )
  // Out-of-range moves are no-ops.
  assert.deepEqual(moveTop(next, 'c', -1), next)
  assert.deepEqual(moveTop(next, 'a', -1), next)
  // Rotating sends the first one to the end: the focus moves on, nothing is lost.
  const rotated = rotateTop(next)
  assert.deepEqual(
    topProducts(rotated).map((item) => item.id),
    ['b', 'c'],
  )
  assert.equal(rotated.length, 3)
  // Unmarking leaves the other marks and orders intact.
  const unmarked = setTop(rotated, 'b', false)
  assert.deepEqual(
    topProducts(unmarked).map((item) => item.id),
    ['c'],
  )
  assert.equal(unmarked.length, 3)
  assert.equal(rotateTop(products), products)
})

test('the top list orders by topOrder and falls back to savedAt for ties', () => {
  const products = [
    product({ id: 'b', top: true, topOrder: 1, savedAt: '2026-12-01T00:00:00.000Z' }),
    product({ id: 'a', top: true, topOrder: 0, savedAt: '2026-12-05T00:00:00.000Z' }),
    product({ id: 'c', top: true, topOrder: 0, savedAt: '2026-12-02T00:00:00.000Z' }),
  ]
  assert.deepEqual(
    topProducts(products).map((item) => item.id),
    ['c', 'a', 'b'],
  )
})

test('the channel strip shuffles only the top products and never the input', () => {
  const products = [
    product({ id: 'a', top: true, topOrder: 0 }),
    product({ id: 'b' }),
    product({ id: 'c', top: true, topOrder: 1 }),
    product({ id: 'd', top: true, topOrder: 2 }),
  ]
  // Only the top products, never the rest.
  assert.deepEqual(
    randomTopProducts(products, () => 0.5)
      .map((item) => item.id)
      .sort(),
    ['a', 'c', 'd'],
  )
  // A fixed random source gives a fixed permutation: the row is really shuffled
  // (it is not left in the stored order) yet stays reproducible for the test.
  assert.deepEqual(
    randomTopProducts(products, () => 0).map((item) => item.id),
    ['c', 'd', 'a'],
  )
  // The stored list and the products array are untouched.
  assert.deepEqual(
    products.map((item) => item.id),
    ['a', 'b', 'c', 'd'],
  )
  assert.deepEqual(
    topProducts(products).map((item) => item.id),
    ['a', 'c', 'd'],
  )
  // Degenerate inputs are safe: nothing marked, one marked, an empty list.
  assert.deepEqual(
    randomTopProducts([], () => 0),
    [],
  )
  assert.deepEqual(
    shuffled([], () => 0),
    [],
  )
  const single = [product({ id: 'solo', top: true, topOrder: 0 })]
  assert.deepEqual(
    randomTopProducts(single, () => 0).map((item) => item.id),
    ['solo'],
  )
})

test('a long TikTok Shop name is shortened on a separator, never mid-token', () => {
  const long =
    'XREAL xbx a01+ 最新ARグラス、62g最軽量クラス、HDR10、スマートグラス、ゲーミングモニター、120Hz対応、3D映画、147インチ、50°広視野角、iPhone 17/16/15／Switch／Mac／Steam Deck／ROG対応'
  assert.ok(long.length > titleLimit, 'the sample is really longer than the budget')
  const short = shortTitle(long)
  // The cut lands on the last `、` inside the budget and the name keeps its head.
  assert.equal(
    short,
    'XREAL xbx a01+ 最新ARグラス、62g最軽量クラス、HDR10、スマートグラス、ゲーミングモニター…',
  )
  assert.ok(short.length <= titleLimit + 1)
  assert.ok(long.startsWith(short.slice(0, -1)))
  // The ellipsis never sits right after a separator nor in the middle of a token.
  assert.doesNotMatch(short, /[、。，,・／/（）【】「」\s]…$/)
  // A name that fits comes back untouched: no ellipsis, nothing trimmed.
  assert.equal(shortTitle('Hamaca de viaje'), 'Hamaca de viaje')
  assert.equal(shortTitle('a'.repeat(titleLimit)), 'a'.repeat(titleLimit))
  // One endless token has no separator to cut at, so the hard budget applies.
  assert.equal(shortTitle('x'.repeat(120)), `${'x'.repeat(titleLimit)}…`)
  // Collapsed whitespace: a scraped name never carries a newline into the card.
  assert.equal(shortTitle('  a\n b  '), 'a b')
  for (const empty of [null, undefined, 42, {}, '', '   ']) assert.equal(shortTitle(empty), '')
})

test('every product label exists in the three languages', () => {
  const keys = Object.keys(productMessages.en).sort()
  for (const lang of ['en', 'es', 'ja']) {
    assert.deepEqual(Object.keys(productMessages[lang]).sort(), keys)
    for (const value of Object.values(productMessages[lang]))
      assert.ok(typeof value === 'string' && value.trim(), `${lang}: ${value}`)
  }
  assert.equal(productMessages.en.topTitle, 'Top products')
  assert.equal(productMessages.es.topTitle, 'Productos top')
  assert.equal(productMessages.ja.topTitle, 'トップ商品')
})

test('the tapped product name copies the numeric product id, with the document id as a fallback', () => {
  assert.equal(clipboardText(product()), '1729000000000000001')
  // The id travels trimmed, and a product without one falls back to its document id
  // so the tap always has something to put on the clipboard.
  assert.equal(
    clipboardText({ productId: '  1729000000000000001  ', id: 'p_x' }),
    '1729000000000000001',
  )
  assert.equal(clipboardText({ productId: '', id: 'p_1' }), 'p_1')
  assert.equal(clipboardText({ productId: null, id: 7 }), '7')
  for (const empty of [{}, null, undefined]) assert.equal(clipboardText(empty), '')
  assert.equal(clipboardText(), '')
})

test('the products screen copies the id on a name tap and labels the button in three languages', () => {
  const section = read('src/components/ProductsSection.jsx')
  assert.match(section, /import \{ copyText \} from '\.\.\/lib\/clipboard\.js'/)
  assert.match(section, /id=\{clipboardText\(product\)\}/)
  assert.match(section, /await copyText\(id\)/)
  assert.match(section, /text\.copyId/)
  for (const lang of ['en', 'es', 'ja']) assert.ok(productMessages[lang].copyId.trim())
})

test('the extension writes the same document the app writes', () => {
  assert.deepEqual([...extensionFields].sort(), [...productFields].sort())
  const scraped = {
    url: 'https://www.tiktok.com/shop/pdp/1729000000000000001',
    name: 'Hamaca de viaje',
    price: '¥2,980',
    image: 'https://example.com/hamaca.jpg',
  }
  const document = productDocument(scraped, {
    savedBy: 'arturo@example.com',
    now: '2026-12-06T00:00:00.000Z',
  })
  assert.deepEqual(Object.keys(document).sort(), [...productFields].sort())
  assert.deepEqual(
    document,
    productRecord(scraped, { savedBy: 'arturo@example.com', now: '2026-12-06T00:00:00.000Z' }),
  )
  assert.throws(() => productDocument(scraped, {}), /signed-in/)
  // A re-import patch never carries the fields the user owns.
  const patch = productImportPatch(scraped, { savedBy: 'a@b.c' })
  assert.deepEqual(Object.keys(patch).sort(), [...productPatchFields].sort())
  assert.equal('top' in patch, false)
  assert.equal('topOrder' in patch, false)
  assert.equal('ideas' in patch, false)
  // The id is stable while the product has a readable id.
  assert.equal(productDocId(document), 'p_1729000000000000001')
  assert.match(
    productDocId({ productId: '' }, () => 0.5),
    /^p_[a-z0-9]+$/,
  )
})

test('both copies of the product id parser agree', () => {
  const samples = [
    'https://shop.tiktok.com/jp/pdp/1729000000000000001',
    'https://www.tiktok.com/shop/product/1729000000000000001',
    'https://www.tiktok.com/x?product_id=1729000000000000001',
    'https://shop.tiktok.com/jp/pdp/derma-u-shanpu/1736519434357933503',
    'https://www.tiktok.com/@a/video/1',
    '1729000000000000001',
    '',
    'nope',
  ]
  for (const sample of samples)
    assert.equal(extensionParseProductId(sample), parseProductId(sample), sample)
})

test('the Firestore payload is typed and the channel reader understands a REST document', () => {
  const fields = toFirestoreFields(
    productDocument(
      { url: 'https://www.tiktok.com/shop/pdp/1729', name: 'X' },
      { savedBy: 'a@b.c', now: '2026-12-06T00:00:00.000Z' },
    ),
  )
  assert.deepEqual(Object.keys(fields).sort(), [...productFields].sort())
  assert.equal(fields.name.stringValue, 'X')
  assert.equal(fields.top.booleanValue, false)
  assert.equal(fields.topOrder.integerValue, '0')
  assert.deepEqual(fields.ideas.arrayValue.values, [])
  assert.equal(
    channelFromDocument({
      name: 'projects/ttchop3/databases/(default)/documents/users/u/channels/7TLUfw9lTfP7PYVUj4ID',
      fields: { name: { stringValue: 'Totocha' }, platform: { stringValue: 'tiktok' } },
    }).name,
    'Totocha',
  )
  assert.equal(channelFromDocument({ name: 'x/channels/cid', fields: {} }).id, 'cid')
})

test('firestore.rules validates the whole product document for its owner', () => {
  const rules = read('firestore.rules')
  assert.match(rules, /match \/products\/\{pid\} \{/)
  assert.match(rules, /request\.resource\.data\.top is bool/)
  assert.match(rules, /request\.resource\.data\.topOrder is int/)
  assert.match(rules, /request\.resource\.data\.ideas is list/)
  assert.match(rules, /request\.resource\.data\.savedBy is string/)
  assert.match(rules, /request\.resource\.data\.url\.matches\('https\?:\/\/\.\+'\)/)
  assert.match(rules, /channelExists\(uid,cid\)/)
})

test('the app saves products through its own helpers and never stamps another field', () => {
  const workspace = read('src/pages/Workspace.jsx')
  assert.match(
    workspace,
    /import \{ ProductsSection \} from '\.\.\/components\/ProductsSection\.jsx'/,
  )
  assert.match(workspace, /watch\(user\.uid, channel, 'products', setProducts, fail\)/)
  assert.match(workspace, /channelPanel === 'products'/)
  assert.match(workspace, /\['products', n\.products\]/)
  // Products are no longer a SOON placeholder.
  assert.doesNotMatch(workspace, /\['products', n\.products, true\]/)
  // The document keeps exactly the ten fields: `save` adds no `updatedAt`.
  const data = read('src/lib/data.js')
  assert.match(data, /kind === 'products'\s*\n?\s*\?\s*\{\}/)
})

// La ficha completa (Arturo, 2026-12-09: «tiene que sacar toda la información, como tt2»).
test('la ficha guarda lo que la extensión leyó: vendidos, calificación, reseñas, tienda, descripción e imágenes', () => {
  const scraped = {
    url: 'https://shop.tiktok.com/jp/pdp/1736405219281372416',
    name: 'XREAL xbx a01+ 最新 ARグラス',
    price: '円\n37,380',
    image: 'https://p16-oec.example/main.webp',
    description: '  ARグラス 62g最軽量クラス、HDR10  ',
    images: [
      'https://p16-oec.example/a.webp',
      'https://p16-oec.example/a.webp',
      'https://p16-oec.example/b.webp',
      'javascript:alert(1)',
      '',
    ],
    sold: '4.5K',
    rating: '4.4',
    reviews: '820',
    seller: 'XREAL 公式ショップ',
    scrapedAt: '2026-12-09T05:00:00.000Z',
  }
  const record = productRecord(scraped, { savedBy: 'a@b.c', now: '2026-12-09T00:00:00.000Z' })
  assert.equal(record.description, 'ARグラス 62g最軽量クラス、HDR10')
  assert.deepEqual(record.images, [
    'https://p16-oec.example/a.webp',
    'https://p16-oec.example/b.webp',
  ])
  assert.equal(record.sold, '4.5K')
  assert.equal(record.rating, '4.4')
  assert.equal(record.reviews, '820')
  assert.equal(record.seller, 'XREAL 公式ショップ')
  assert.equal(record.scrapedAt, '2026-12-09T05:00:00.000Z')
  // Nunca se inventa: sin dato en la página, el campo queda vacío.
  const vacio = productRecord({ url: 'https://x.io/pdp/1', name: 'X' }, { savedBy: 'a@b.c' })
  assert.equal(vacio.sold, '')
  assert.equal(vacio.seller, '')
  assert.deepEqual(vacio.images, [])
  // La extensión arma exactamente el mismo documento y el payload REST los lleva tipados.
  const document = productDocument(scraped, { savedBy: 'a@b.c', now: '2026-12-09T00:00:00.000Z' })
  assert.deepEqual(document, record)
  const fields = toFirestoreFields(record)
  assert.equal(fields.sold.stringValue, '4.5K')
  assert.equal(fields.seller.stringValue, 'XREAL 公式ショップ')
  assert.deepEqual(
    fields.images.arrayValue.values.map((v) => v.stringValue),
    record.images,
  )
  // Reimportar refresca el scrape y NUNCA pierde lo que es del usuario.
  const mergeado = mergeProduct(
    { ...record, top: true, topOrder: 3, ideas: [{ text: 'idea', at: '2026-12-01' }] },
    productImportPatch({ ...scraped, sold: '5K' }, { savedBy: 'a@b.c' }),
  )
  assert.equal(mergeado.sold, '5K')
  assert.equal(mergeado.top, true)
  assert.equal(mergeado.topOrder, 3)
  assert.deepEqual(mergeado.ideas, [{ text: 'idea', at: '2026-12-01' }])
})

test('las imágenes de la ficha se deduplican y se cortan en 20', () => {
  const muchas = Array.from({ length: 25 }, (_, i) => `https://p16-oec.example/${i}.webp`)
  const record = productRecord(
    { url: 'https://x.io/pdp/1', name: 'X', images: [...muchas, muchas[0]] },
    { savedBy: 'a@b.c' },
  )
  assert.equal(record.images.length, 20)
  assert.deepEqual(record.images, muchas.slice(0, 20))
})
