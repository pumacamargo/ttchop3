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
      for (const path of ['users/alice/channels', `${base}/references`, `${base}/publications`]) {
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
      await assertSucceeds(deleteDoc(doc(a, `${base}/references/ref`)))
      await assertSucceeds(deleteDoc(doc(a, `${base}/publications/pub`)))
      await assertSucceeds(deleteDoc(doc(a, base)))
    } finally {
      await env.cleanup()
    }
  },
)
