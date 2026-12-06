import { referenceCloseness } from './reference-closeness.js'
import { imageTextMode, identitySlots } from './image-generation.js'
import { imageModel, videoModel } from './model-preference.js'
import { accountUrl } from './account-url.js'
import { channelConcept } from './concept.js'
export { identitySlots } from './image-generation.js'
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
export const maxImageBytes = 5 * 1024 * 1024

// Retire legacy text on the next save, preserving uploaded references and files.
// `referenceAccounts` is retired too: reference accounts live in the channel's
// `references` sub-collection, never on the channel document.
export function channelRecord(data) {
  const { logo: legacyLogo, referenceAccounts: legacyReferenceAccounts, ...channel } = data
  if (!['tiktok', 'youtube', 'instagram'].includes(channel.platform || 'tiktok'))
    throw new Error('Invalid platform')
  return {
    ...channel,
    imageTextMode: imageTextMode(channel.imageTextMode),
    referenceClosenessPercent: referenceCloseness(channel.referenceClosenessPercent),
    imageModel: imageModel(channel.imageModel),
    videoModel: videoModel(channel.videoModel),
    accountUrl: accountUrl(channel.accountUrl),
    concept: channelConcept(channel.concept),
    platform: channel.platform || 'tiktok',
    identity: { assets: channel.identity?.assets || {} },
  }
}

export function validateImage(file) {
  if (!imageTypes.includes(file.type)) return 'type'
  if (!file.size || file.size > maxImageBytes) return 'size'
  return null
}

// No blob/data URLs or file bytes ever enter Firestore. Paths are scoped to the owner.
export function imageReference(file, uid, channelId, slot, id, enabled) {
  if (!identitySlots.includes(slot) || validateImage(file)) throw new Error('Invalid image')
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[file.type]
  return {
    name: file.name.slice(0, 200),
    contentType: file.type,
    size: file.size,
    storagePath: `users/${uid}/channels/${channelId}/identity/${slot}/${id}.${extension}`,
    status: enabled ? 'pending' : 'storage-unavailable',
    downloadUrl: '',
  }
}

export async function uploadIdentityFiles(assets, files, upload) {
  const next = { ...assets }
  for (const [slot, file] of Object.entries(files)) {
    if (!file || !next[slot]) continue
    try {
      next[slot] = { ...next[slot], ...(await upload(next[slot], file)), status: 'ready' }
    } catch (error) {
      next[slot] = {
        ...next[slot],
        status: 'error',
        errorCode: error.code || 'storage/unknown',
      }
    }
  }
  return next
}
