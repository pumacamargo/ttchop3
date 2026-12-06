import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  deleteDoc,
  getDocs,
  getDocFromServer,
  onSnapshot,
  writeBatch,
  runTransaction,
} from 'firebase/firestore'
import { firebaseApp } from './firebase.js'
import { createActions } from './actions.js'
import { channelRecord } from './identity.js'
const db = getFirestore(firebaseApp)
export async function ensureUser(user) {
  const target = doc(db, 'users', user.uid)
  await runTransaction(db, async (transaction) => {
    if (!(await transaction.get(target)).exists())
      transaction.set(target, { email: user.email, createdAt: new Date().toISOString() })
  })
}
function parts(uid, channel, kind, id) {
  return [
    'users',
    uid,
    'channels',
    ...(channel ? [channel] : []),
    ...(kind ? [kind] : []),
    ...(id ? [id] : []),
  ]
}
export function watch(uid, channel, kind, success, error) {
  return onSnapshot(
    collection(db, ...parts(uid, channel, kind)),
    { includeMetadataChanges: true },
    (snap) =>
      success(
        snap.docs.map((d) => ({ ...d.data(), id: d.id })),
        snap.metadata,
      ),
    error,
  )
}
export async function routeTargetExists(uid, channel, selected = '') {
  const target = selected
    ? doc(db, ...parts(uid, channel, 'publications', selected))
    : doc(db, ...parts(uid, null, null, channel))
  return (await getDocFromServer(target)).exists()
}
export function watchHistory(uid, channel, id, success, error) {
  return onSnapshot(
    collection(db, ...parts(uid, channel, 'publications', id), 'revisions'),
    (snap) =>
      success(
        snap.docs
          .map((d) => ({ ...d.data(), id: d.id }))
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
      ),
    error,
  )
}
export function newChannelId(uid) {
  return doc(collection(db, 'users', uid, 'channels')).id
}
export async function save(uid, channel, kind, id, data, expectedUpdatedAt) {
  const path = parts(uid, channel, kind)
  const { id: ignored, ...clean } = data
  // Publication actions own the revision timestamp; return values and listeners
  // must agree so a successful local save cannot look like a conflicting edit.
  // Products own `savedAt` and keep exactly the field set the extension writes
  // and firestore.rules validates, so no `updatedAt` is stamped on them.
  const value = {
    ...(!channel && !kind ? channelRecord(clean) : clean),
    ...(kind === 'products'
      ? {}
      : { updatedAt: kind === 'publications' ? clean.updatedAt : new Date().toISOString() }),
  }
  if (kind === 'publications') {
    const target = id ? doc(db, ...path, id) : doc(collection(db, ...path))
    const revision = doc(collection(target, 'revisions'))
    await runTransaction(db, async (transaction) => {
      if (id) {
        const current = await transaction.get(target)
        if (
          !current.exists() ||
          (expectedUpdatedAt && current.data().updatedAt !== expectedUpdatedAt)
        )
          throw new Error('conflict')
      }
      transaction.set(target, value)
      transaction.set(revision, { savedAt: value.updatedAt, actorUid: uid, snapshot: value })
    })
    return target.id
  }
  if (id) {
    await setDoc(doc(db, ...path, id), value)
    return id
  }
  return (await addDoc(collection(db, ...path), value)).id
}
async function deleteCollection(ref) {
  const snap = await getDocs(ref)
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = writeBatch(db)
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
    await batch.commit()
  }
}
export async function remove(uid, channel, kind, id) {
  const target = doc(db, ...parts(uid, channel, kind, id))
  if (kind === 'publications') await deleteCollection(collection(target, 'revisions'))
  await deleteDoc(target)
}
export async function removeChannel(uid, id) {
  // Delete parents last so an interrupted operation can be safely retried.
  const publications = await getDocs(collection(db, ...parts(uid, id, 'publications')))
  for (const publication of publications.docs) await remove(uid, id, 'publications', publication.id)
  await deleteCollection(collection(db, ...parts(uid, id, 'references')))
  await remove(uid, null, null, id)
}
// Agent-callable recording actions use the caller's Auth session and owner rules.
// This is an SDK boundary, not a public HTTP endpoint or a module executor.
export const actions = createActions(save, async (uid, channel) => {
  const snapshot = await getDocFromServer(doc(db, 'users', uid, 'channels', channel))
  if (!snapshot.exists()) throw new Error('Missing channel')
  return snapshot.data()
})
