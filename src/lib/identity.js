import { referenceCloseness } from './reference-closeness.js'
import { imageTextMode, identitySlots } from './image-generation.js'
import { imageModel, videoModel } from './model-preference.js'
import { accountUrl } from './account-url.js'
import { channelConcept } from './concept.js'
import { thumbnailPath, thumbnailContentType } from './thumbnail.js'
export { identitySlots } from './image-generation.js'
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp']
export const maxImageBytes = 5 * 1024 * 1024
// Slots painted as a small avatar in lists get a stored thumbnail; the rest are
// only ever shown full size in the identity form.
export const thumbnailSlots = ['logo']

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
  const storagePath = `users/${uid}/channels/${channelId}/identity/${slot}/${id}.${extension}`
  return {
    name: file.name.slice(0, 200),
    contentType: file.type,
    size: file.size,
    storagePath,
    status: enabled ? 'pending' : 'storage-unavailable',
    downloadUrl: '',
    ...(thumbnailSlots.includes(slot)
      ? { thumbStoragePath: thumbnailPath(storagePath), thumbUrl: '' }
      : {}),
  }
}

// Uploads the original and, for the avatar slot, the small thumbnail built by the
// caller. A thumbnail is only an optimization: its failure never fails the asset,
// and the list falls back to the original.
export async function uploadIdentityFiles(assets, files, upload, buildThumbnail) {
  const next = { ...assets }
  for (const [slot, file] of Object.entries(files)) {
    if (!file || !next[slot]) continue
    try {
      const asset = { ...next[slot], ...(await upload(next[slot], file)), status: 'ready' }
      if (buildThumbnail && asset.thumbStoragePath) {
        try {
          const blob = await buildThumbnail(file)
          if (blob)
            asset.thumbUrl = (
              await upload(
                { storagePath: asset.thumbStoragePath, contentType: thumbnailContentType },
                blob,
              )
            ).downloadUrl
        } catch (error) {
          asset.thumbErrorCode = error.code || 'thumbnail/unknown'
        }
      }
      next[slot] = asset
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
