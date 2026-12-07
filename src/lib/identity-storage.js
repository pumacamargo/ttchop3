import { getStorage, ref, uploadBytesResumable, getDownloadURL, getBlob } from 'firebase/storage'
import { firebaseApp } from './firebase.js'

// Explicit opt-in: a configured bucket name alone does not mean the bucket exists.
export const identityStorageEnabled =
  import.meta.env.VITE_FIREBASE_STORAGE_ENABLED === 'true' &&
  Boolean(firebaseApp.options.storageBucket)

// Generic alias: module 4 uploads the breakdown HTML through the same opt-in gate.
export const storageEnabled = identityStorageEnabled

// Reads an object back with the owner's credentials (the public download URL is
// cross-origin blocked for fetch), used to build a thumbnail for logos stored
// before thumbnails existed.
export function downloadIdentityBlob(storagePath) {
  const storage = getStorage(firebaseApp)
  return getBlob(ref(storage, storagePath))
}

// Uploads resumable with a 30s cap. Used for identity images and, now, the module 4
// breakdown HTML (contentType comes from the asset, so any allowed type works).
export function uploadStorageAsset(asset, file) {
  return new Promise((resolve, reject) => {
    const storage = getStorage(firebaseApp)
    storage.maxOperationRetryTime = 15000
    const target = ref(storage, asset.storagePath)
    const task = uploadBytesResumable(target, file, { contentType: asset.contentType })
    const timer = setTimeout(() => task.cancel(), 30000)
    task.on(
      'state_changed',
      undefined,
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
      async () => {
        clearTimeout(timer)
        try {
          resolve({ downloadUrl: await getDownloadURL(target) })
        } catch (error) {
          reject(error)
        }
      },
    )
  })
}

// Backward-compatible name: the identity form still imports it.
export const uploadIdentityImage = uploadStorageAsset
