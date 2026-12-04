import { newPublication, duplicatePublication, moduleAction } from './project.js'
import { defaults } from './fields.js'

// Dependency-injected persistence: usable by the web UI or an authenticated agent.
// This records work; it never runs the production/generation pipeline.
export function createActions(save) {
  return {
    async createPublication(uid, channel, name) {
      const project = newPublication(name)
      project.modules['3'].data = { ...defaults, name }
      return save(uid, channel, 'publications', null, project)
    },
    async duplicatePublication(uid, channel, source, suffix) {
      return save(uid, channel, 'publications', null, duplicatePublication(source, suffix))
    },
    async updateModule(uid, channel, project, n, data, status, meta = {}) {
      // Explicit allowlist keeps publication state/results out of generic metadata patches.
      const next = moduleAction(project, n, data, status)
      for (const key of ['notes', 'coverUrl', 'status']) if (key in meta) next[key] = meta[key]
      if (next.published) next.status = 'published'
      else if (next.status === 'published') next.status = 'idea'
      await save(uid, channel, 'publications', project.id, next, project.updatedAt)
      return next
    },
  }
}
