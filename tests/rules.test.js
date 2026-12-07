import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc, collection, getDocs, writeBatch } from 'firebase/firestore'
import { newPublication } from '../src/lib/project.js'

// Run only through the dedicated emulator command; never targets production.
test(
  'Firestore isolates anonymous, Alice and Bob across the complete hierarchy',
  { skip: !process.env.FIRESTORE_EMULATOR_HOST },
  async () => {
    const env = await initializeTestEnvironment({
      projectId: 'demo-ttchop3',
      firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    })
    try {
      const a = env.authenticatedContext('alice').firestore(),
        b = env.authenticatedContext('bob').firestore(),
        anon = env.unauthenticatedContext().firestore()
      const base = 'users/alice/channels/channel-a'
      await assertSucceeds(
        setDoc(doc(a, base), {
          name: 'Channel A',
          platform: 'tiktok',
          identity: { logo: '', colors: [], typography: '' },
        }),
      )
      await assertSucceeds(
        setDoc(doc(a, `${base}/references/ref`), {
          url: 'https://youtube.com/@reference',
          platform: 'youtube',
          tags: ['hair'],
        }),
      )
      await assertSucceeds(setDoc(doc(a, `${base}/publications/pub`), newPublication('Project')))
      const revisionPath = `${base}/publications/pub/revisions/revision-a`
      const snapshot = (await getDoc(doc(a, `${base}/publications/pub`))).data()
      await assertSucceeds(
        setDoc(doc(a, revisionPath), { actorUid: 'alice', savedAt: 'now', snapshot }),
      )
      await assertFails(
        setDoc(doc(a, revisionPath), { actorUid: 'alice', savedAt: 'changed', snapshot }),
      )
      await assertFails(
        setDoc(doc(a, `${base}/publications/pub/revisions/fake`), {
          actorUid: 'bob',
          savedAt: 'now',
          snapshot,
        }),
      )
      const created = newPublication('Atomic')
      const batch = writeBatch(a)
      batch.set(doc(a, `${base}/publications/atomic`), created)
      batch.set(doc(a, `${base}/publications/atomic/revisions/first`), {
        actorUid: 'alice',
        savedAt: created.updatedAt,
        snapshot: created,
      })
      await assertSucceeds(batch.commit())
      for (const bad of [null, { status: 'skipped', data: {} }, { status: 'nonsense', data: {} }]) {
        const malformed = newPublication('Malformed')
        malformed.modules['3'] = bad
        await assertFails(setDoc(doc(a, `${base}/publications/bad`), malformed))
      }
      for (const path of [
        'users/alice',
        base,
        `${base}/references/ref`,
        `${base}/publications/pub`,
        revisionPath,
      ]) {
        await assertSucceeds(getDoc(doc(a, path)))
        for (const db of [b, anon]) {
          await assertFails(getDoc(doc(db, path)))
          await assertFails(setDoc(doc(db, path), { name: 'Intrusion' }))
          await assertFails(deleteDoc(doc(db, path)))
        }
      }
      for (const path of [
        'users/alice/channels',
        `${base}/references`,
        `${base}/publications`,
        `${base}/tasks`,
      ]) {
        await assertSucceeds(getDocs(collection(a, path)))
        for (const db of [b, anon]) await assertFails(getDocs(collection(db, path)))
      }
      await assertFails(
        setDoc(doc(a, 'users/alice/channels/missing/publications/pub'), newPublication('Orphan')),
      )
      await assertFails(
        setDoc(doc(a, `${base}/references/bad`), {
          url: 'javascript:alert(1)',
          platform: 'tiktok',
          tags: [],
        }),
      )
      await assertFails(setDoc(doc(a, 'unrecognized/document'), { name: 'x' }))
      // Products: the whole document is validated, and only its owner reaches it.
      const product = {
        url: 'https://www.tiktok.com/shop/pdp/1729000000000000001',
        productId: '1729000000000000001',
        name: 'Hamaca de viaje',
        price: '¥2,980',
        image: 'https://example.com/hamaca.jpg',
        savedAt: '2026-12-06T00:00:00.000Z',
        savedBy: 'alice@example.com',
        top: true,
        topOrder: 0,
        ideas: [{ text: 'Tres tomas', at: '2026-12-06T00:00:00.000Z' }],
      }
      await assertSucceeds(setDoc(doc(a, `${base}/products/prod-1`), product))
      await assertSucceeds(getDoc(doc(a, `${base}/products/prod-1`)))
      for (const broken of [
        { ...product, top: 'yes' },
        { ...product, topOrder: '1' },
        { ...product, ideas: 'none' },
        { ...product, savedBy: '' },
        { ...product, savedAt: '' },
        { ...product, name: '' },
        { ...product, url: 'javascript:alert(1)' },
      ])
        await assertFails(setDoc(doc(a, `${base}/products/bad`), broken))
      const withoutTop = { ...product }
      delete withoutTop.top
      await assertFails(setDoc(doc(a, `${base}/products/bad`), withoutTop))
      await assertFails(setDoc(doc(a, 'users/alice/channels/missing/products/prod-1'), product))
      for (const db of [b, anon]) {
        await assertFails(getDoc(doc(db, `${base}/products/prod-1`)))
        await assertFails(setDoc(doc(db, `${base}/products/prod-1`), product))
        await assertFails(deleteDoc(doc(db, `${base}/products/prod-1`)))
      }
      // Tasks: the whole checklist document is validated, and only its owner
      // reaches it.
      const task = {
        title: 'Carrusel de la mañana',
        slot: 'morning',
        lastDoneAt: '2026-12-06T09:00:00.000Z',
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T09:00:00.000Z',
      }
      await assertSucceeds(setDoc(doc(a, `${base}/tasks/task-1`), task))
      await assertSucceeds(getDoc(doc(a, `${base}/tasks/task-1`)))
      await assertSucceeds(setDoc(doc(a, `${base}/tasks/task-1`), { ...task, lastDoneAt: '' }))
      // Every moment the app can write is accepted: the three of the day and the
      // empty "sin momento".
      for (const slot of ['morning', 'afternoon', 'evening', ''])
        await assertSucceeds(setDoc(doc(a, `${base}/tasks/task-1`), { ...task, slot }))
      for (const broken of [
        { ...task, slot: 'midnight' },
        { ...task, slot: 'daily' },
        { ...task, title: '' },
        { ...task, lastDoneAt: 0 },
        { ...task, createdAt: '' },
        { ...task, updatedAt: '' },
      ])
        await assertFails(setDoc(doc(a, `${base}/tasks/bad`), broken))
      const withoutSlot = { ...task }
      delete withoutSlot.slot
      await assertFails(setDoc(doc(a, `${base}/tasks/bad`), withoutSlot))
      await assertFails(setDoc(doc(a, 'users/alice/channels/missing/tasks/task-1'), task))
      for (const db of [b, anon]) {
        await assertFails(getDoc(doc(db, `${base}/tasks/task-1`)))
        await assertFails(setDoc(doc(db, `${base}/tasks/task-1`), task))
        await assertFails(deleteDoc(doc(db, `${base}/tasks/task-1`)))
      }
      await assertSucceeds(deleteDoc(doc(a, `${base}/products/prod-1`)))
      await assertSucceeds(deleteDoc(doc(a, `${base}/tasks/task-1`)))
      await assertSucceeds(deleteDoc(doc(a, `${base}/references/ref`)))
      await assertSucceeds(deleteDoc(doc(a, `${base}/publications/pub`)))
      await assertSucceeds(deleteDoc(doc(a, base)))
    } finally {
      await env.cleanup()
    }
  },
)
