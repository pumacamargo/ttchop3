import { newPublication, duplicatePublication, moduleAction } from './project.js'
import { defaults } from './fields.js'
import { referenceCloseness } from './reference-closeness.js'
import { imageTextMode } from './image-generation.js'
import { imageModel, videoModel } from './model-preference.js'

// Dependency-injected persistence: usable by the web UI or an authenticated agent.
// This records work; it never runs the production/generation pipeline.
export function createActions(save, loadChannel = async () => ({})) {
  return {
    async createPublication(uid, channel, name) {
      const project = newPublication(name)
      const startingPoint = await loadChannel(uid, channel)
      project.modules['12'].data.imageTextMode = imageTextMode(startingPoint.imageTextMode)
      project.modules['12'].data.imageModel = imageModel(startingPoint.imageModel)
      project.modules['13'].data.videoModel = videoModel(startingPoint.videoModel)
      project.modules['3'].data = {
        ...defaults,
        name,
        referenceClosenessPercent: referenceCloseness(startingPoint.referenceClosenessPercent),
      }
      return save(uid, channel, 'publications', null, project)
    },
    async duplicatePublication(uid, channel, source, suffix) {
      return save(uid, channel, 'publications', null, duplicatePublication(source, suffix))
    },
    async updateModule(uid, channel, project, n, data, status, meta = {}) {
      // Explicit allowlist keeps publication state/results out of generic metadata patches.
      const next = moduleAction(project, n, data, status)
      for (const key of ['notes', 'status']) if (key in meta) next[key] = meta[key]
      // Un `coverUrl` vacío en el formulario no debe borrar la portada derivada de
      // la media del módulo 2: la tarjeta nunca puede quedar en blanco.
      if (meta.coverUrl) next.coverUrl = meta.coverUrl
      if (next.published) next.status = 'published'
      else if (next.status === 'published') next.status = 'idea'
      await save(uid, channel, 'publications', project.id, next, project.updatedAt)
      return next
    },
  }
}
