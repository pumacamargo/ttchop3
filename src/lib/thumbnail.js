// Account avatars are painted at 40-96 px, but the list used to load the original
// logo (up to 5 MB) to paint them, so opening the workspace waited on big images.
// These helpers keep the work in the browser (no backend): a canvas downscale to
// a small square WebP at upload time, and the same downscale for logos stored
// before this change.
export const thumbnailPx = 128
export const thumbnailContentType = 'image/webp'
export const thumbnailQuality = 0.82

// Sibling object path of an uploaded image, e.g. .../logo/uuid.png ->
// .../logo/uuid-thumb.webp. Storage rules already allow it (owner, image/*).
export function thumbnailPath(storagePath) {
  return String(storagePath || '').replace(/\.[a-z0-9]+$/i, '-thumb.webp')
}

// What the list must load: the small thumbnail when present, else the original,
// so a missing or failed thumbnail can never leave an empty avatar.
export function avatarSource(asset) {
  return asset?.thumbUrl || asset?.downloadUrl || ''
}

// The logo a channel list/card paints (40-96 px). A ready asset always prefers its
// stored thumbnail; the legacy `identity.logo` / `logo` string is only a last resort
// so an old document still paints something instead of an empty avatar.
export function channelLogoSource(channel) {
  const logo = channel?.identity?.assets?.logo
  if (logo?.status === 'ready') return avatarSource(logo)
  return channel?.identity?.logo || channel?.logo || ''
}

async function toThumbnailBlob(source, size) {
  if (typeof document === 'undefined') return null
  const bitmap = await createImageBitmap(source)
  try {
    const canvas = document.createElement('canvas')
    const side = Math.min(bitmap.width, bitmap.height)
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    // Center crop to a square so the rounded avatar never stretches the logo.
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    )
    return await new Promise((resolve) =>
      canvas.toBlob(resolve, thumbnailContentType, thumbnailQuality),
    )
  } finally {
    bitmap.close?.()
  }
}

export function thumbnailFromFile(file, size = thumbnailPx) {
  return toThumbnailBlob(file, size)
}

// Same downscale for an image fetched through the Storage SDK (authenticated
// read), used to heal logos stored before thumbnails existed.
export function thumbnailFromBlob(source, size = thumbnailPx) {
  return toThumbnailBlob(source, size)
}
