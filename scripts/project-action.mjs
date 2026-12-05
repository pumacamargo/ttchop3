import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createActions } from '../src/lib/actions.js'

// Authenticated metadata-only CLI. Credentials come from process environment;
// it never reads .env, uses admin credentials, or prints tokens.
const projectId = 'ttchop3'
const root = `projects/${projectId}/databases/(default)/documents`
const endpoint = 'https://firestore.googleapis.com/v1/'
function identifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new Error('Invalid document identifier')
  return value
}
export function encode(value) {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number' && Number.isFinite(value))
    return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } }
  if (value && typeof value === 'object')
    return {
      mapValue: {
        fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)])),
      },
    }
  throw new Error('Unsupported metadata value')
}
export function decode(value) {
  if ('nullValue' in value) return null
  if ('stringValue' in value) return value.stringValue
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode)
  if ('mapValue' in value)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decode(v)]),
    )
  throw new Error('Unsupported stored metadata')
}
export async function executeAction(input, env = process.env) {
  const uid = identifier(env.TTCHOP3_UID)
  const channel = identifier(input.channelId)
  const token = env.TTCHOP3_ID_TOKEN
  if (!token) throw new Error('TTCHOP3_ID_TOKEN is required')
  const base = `${root}/users/${uid}/channels/${channel}/publications`
  async function request(path, method = 'GET', body) {
    const response = await fetch(endpoint + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) throw new Error(`Firestore request failed (${response.status})`)
    return response.json()
  }
  async function load(id) {
    const result = await request(`${base}/${identifier(id)}`)
    return {
      ...decode({ mapValue: { fields: result.fields } }),
      id,
      serverUpdateTime: result.updateTime,
    }
  }
  const persist = async (owner, cid, kind, id, data, expectedUpdatedAt) => {
    if (owner !== uid || cid !== channel || kind !== 'publications')
      throw new Error('Invalid scope')
    const target = id ? identifier(id) : randomUUID()
    let precondition = { exists: false }
    if (id) {
      const current = await load(id)
      if (expectedUpdatedAt && current.updatedAt !== expectedUpdatedAt)
        throw new Error('Conflicting edit')
      precondition = { updateTime: current.serverUpdateTime }
    }
    const { id: ignored, serverUpdateTime: ignoredTime, ...clean } = data
    const value = { ...clean, updatedAt: new Date().toISOString() }
    const revision = `${base}/${target}/revisions/${randomUUID()}`
    await request(`projects/${projectId}/databases/(default)/documents:commit`, 'POST', {
      writes: [
        {
          update: { name: `${base}/${target}`, fields: encode(value).mapValue.fields },
          currentDocument: precondition,
        },
        {
          update: {
            name: revision,
            fields: encode({ savedAt: value.updatedAt, actorUid: uid, snapshot: value }).mapValue
              .fields,
          },
          currentDocument: { exists: false },
        },
      ],
    })
    const saved = await load(target)
    const history = await request(revision)
    if (saved.updatedAt !== value.updatedAt || !history.fields.snapshot)
      throw new Error('Read-back verification failed')
    return target
  }
  const actions = createActions(persist, async () => {
    const record = await request(`${root}/users/${uid}/channels/${channel}`)
    return decode({ mapValue: { fields: record.fields } })
  })
  let id
  if (input.action === 'createPublication') {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200)
      throw new Error('Name must contain 1–200 characters')
    id = await actions.createPublication(uid, channel, input.name)
  } else if (input.action === 'duplicatePublication')
    id = await actions.duplicatePublication(
      uid,
      channel,
      await load(input.publicationId),
      input.suffix || 'copy',
    )
  else if (input.action === 'updateModule') {
    const current = await load(input.publicationId)
    await actions.updateModule(
      uid,
      channel,
      current,
      input.module,
      input.data,
      input.status || 'pending',
      input.meta || {},
    )
    id = current.id
  } else throw new Error('Unknown recording action')
  return { id, action: input.action, verified: true }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    console.log(JSON.stringify(await executeAction(JSON.parse(readFileSync(0, 'utf8')))))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
