// Public profile URL of the channel's own account on its platform.
// Soft-validated by design: a blank value is allowed and only absolute http(s)
// URLs are accepted. No network calls, no platform-specific parsing.
export function isValidAccountUrl(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    return ['http:', 'https:'].includes(new URL(trimmed).protocol)
  } catch {
    return false
  }
}

// Storage policy for the channel whitelist: keep the trimmed http(s) URL and
// store null for blank input. Invalid values never persist as junk.
export function accountUrl(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return isValidAccountUrl(trimmed) ? trimmed : null
}
