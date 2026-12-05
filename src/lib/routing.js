// URL paths, not component state, identify the three workspace levels.
const dashboardSections = new Set(['channels', 'tasks', 'analytics', 'settings'])
const channelSections = new Set([
  'publications',
  'references',
  'products',
  'tasks',
  'identity',
  'settings',
])
const validId = (id) => id && id !== '.' && id !== '..' && !/[\/\u0000-\u001f]/u.test(id)

export function parseRoute(pathname) {
  let parts
  try {
    parts = pathname.split('/').slice(1).map(decodeURIComponent)
  } catch {
    return { invalid: true }
  }
  if (parts.length === 1 && parts[0] === '')
    return { section: 'dashboard', channel: '', selected: '' }
  if (parts.length === 1 && dashboardSections.has(parts[0]))
    return { section: parts[0], channel: '', selected: '' }
  if (parts[0] !== 'channel' || !validId(parts[1])) return { invalid: true }
  const channel = parts[1]
  if (parts.length === 2) return { section: 'overview', channel, selected: '' }
  if (parts.length === 3 && channelSections.has(parts[2]))
    return { section: parts[2], channel, selected: '' }
  if (parts.length === 4 && parts[2] === 'publication' && validId(parts[3]))
    return { section: 'overview', channel, selected: parts[3] }
  return { invalid: true }
}

export function routePath({ section = 'overview', channel = '', selected = '' } = {}) {
  if (!channel) return section === 'overview' || section === 'dashboard' ? '/' : `/${section}`
  const root = `/channel/${encodeURIComponent(channel)}`
  return selected
    ? `${root}/publication/${encodeURIComponent(selected)}`
    : section === 'overview' || section === 'channel'
      ? root
      : `${root}/${section}`
}

export const routeMessages = {
  en: {
    missing:
      'This channel or publication no longer exists or is unavailable. You have returned to the dashboard.',
    invalid: 'This address is not available. You have returned to the dashboard.',
    soon: 'This section is not available yet.',
  },
  es: {
    missing: 'Este canal o publicación ya no existe o no está disponible. Volviste al dashboard.',
    invalid: 'Esta dirección no está disponible. Volviste al dashboard.',
    soon: 'Esta sección todavía no está disponible.',
  },
  ja: {
    missing: 'このチャンネルまたは投稿は削除されたか利用できません。ダッシュボードに戻りました。',
    invalid: 'このアドレスは利用できません。ダッシュボードに戻りました。',
    soon: 'このセクションはまだ利用できません。',
  },
}
