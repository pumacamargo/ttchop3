// Visual-only module toggles for the publication page.
//
// They live in localStorage, keyed per publication, and never touch Firestore or
// the real module state. They only decide which module sections the page renders.
const prefix = 'ttchop3:content-modules:'
export function toggleStorageKey(publicationId) {
  return `${prefix}${publicationId}`
}
const clean = (ids) =>
  [...new Set(ids.filter((n) => Number.isInteger(n) && n >= 1 && n <= 17))].sort((a, b) => a - b)
// Every publication starts with no module toggled on.
export function readToggles(publicationId) {
  if (!publicationId) return []
  try {
    const raw = localStorage.getItem(toggleStorageKey(publicationId))
    const value = raw ? JSON.parse(raw) : []
    return Array.isArray(value) ? clean(value) : []
  } catch {
    return []
  }
}
export function writeToggles(publicationId, ids) {
  const next = clean(ids)
  if (!publicationId) return next
  try {
    if (next.length) localStorage.setItem(toggleStorageKey(publicationId), JSON.stringify(next))
    else localStorage.removeItem(toggleStorageKey(publicationId))
  } catch {
    /* Storage unavailable: toggles stay in memory for the session. */
  }
  return next
}
export function toggleModule(publicationId, id) {
  const current = readToggles(publicationId)
  return writeToggles(
    publicationId,
    current.includes(id) ? current.filter((n) => n !== id) : [...current, id],
  )
}
