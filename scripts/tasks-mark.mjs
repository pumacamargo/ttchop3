#!/usr/bin/env node
// Marca (o desmarca) la tarea de un canal de ttchop3 SIN agente.
//
// POR QUE EXISTE
// El checklist de ttchop3 vive dentro del canal:
//   users/{uid}/channels/{cid}/tasks/{tid}
//   { title, slot, lastDoneAt, createdAt, updatedAt }
// Marcar una tarea «hecha hoy» era una sesion de agente que costaba decenas de
// llamadas API. Es un paso determinista (una escritura y una lectura de vuelta),
// asi que se hace aqui, con EL MISMO registro que usa la app (`src/lib/tasks.js`)
// para no romper el contrato que valida `firestore.rules`.
//
// REGLA DE ARTURO SOBRE LAS DIARIAS
// Una tarea diaria NO se queda hecha: `doneToday` compara el dia LOCAL del tick
// con hoy, asi que al dia siguiente vuelve a estar pendiente. Eso es lo normal,
// NO un error: el script lo lee de vuelta y lo reporta tal cual.
//
// USO
//   node scripts/tasks-mark.mjs <canal> <tarea> [--dry-run] [--unmark]
//
//   <canal>  id del canal o parte de su nombre (p. ej. "Totocha")
//   <tarea>  id de la tarea (p. ej. carousel-morning) o su momento
//            (morning / afternoon / evening / daily). Con `daily` se busca la
//            tarea que quedo sin momento (el valor viejo `daily` cae en `slot: ''`).
//
//   --dry-run  calcula el registro nuevo y lo imprime; NO escribe nada.
//   --unmark   deja `lastDoneAt` vacio (la tarea vuelve a estar pendiente).
//
// Marcar es idempotente: si la tarea ya esta hecha hoy no reescribe (correr dos
// veces no la des-marca). Imprime UNA linea con el estado nuevo leido de vuelta.
// No contiene secretos: usa el token OAuth de la sesion local de `firebase login`
// (lo refresca `qa/admin.mjs`). No lee `.env`, no imprime tokens, no toca otra
// coleccion ni otro canal.
import { taskRecord, doneToday, dayKey, taskSlots } from '../src/lib/tasks.js'
import { adminAccessToken } from '../qa/admin.mjs'
import { encode } from './project-action.mjs'

const PROJECT = 'ttchop3'
const UID = process.env.TTCHOP3_UID || 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`
const args = process.argv.slice(2)
const DRY = args.includes('--dry-run')
const UNMARK = args.includes('--unmark')
const positional = args.filter((a) => !a.startsWith('--'))
const [channelArg, taskArg] = positional

function decode(value) {
  if (value === null || value === undefined) return null
  if ('stringValue' in value) return value.stringValue
  if ('booleanValue' in value) return value.booleanValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
  if ('nullValue' in value) return null
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode)
  if ('mapValue' in value)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decode(v)]),
    )
  return null
}
const fields = (doc) =>
  Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, decode(v)]))

async function request(path, { method = 'GET', body } = {}) {
  const token = await adminAccessToken()
  const response = await fetch(`${ROOT}/${path}`.replace(/\/$/, ''), {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { ok: response.ok, status: response.status, text: await response.text() }
}

async function list(path) {
  const r = await request(path)
  if (!r.ok) throw new Error(`Firestore ${r.status}: ${r.text.slice(0, 200)}`)
  return (JSON.parse(r.text).documents || []).map((d) => ({
    id: d.name.split('/').pop(),
    ...fields(d),
  }))
}

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

function fail(message) {
  console.error(`TAREA ERROR: ${message}`)
  process.exit(1)
}

async function main() {
  if (!channelArg || !taskArg)
    fail('uso: node scripts/tasks-mark.mjs <canal> <tarea> [--dry-run] [--unmark]')

  // 1) Canal por id exacto o por parte del nombre.
  const channels = await list(`users/${UID}/channels?pageSize=50`)
  const channel =
    channels.find((c) => c.id === channelArg) ||
    channels.find((c) => norm(c.name).includes(norm(channelArg)))
  if (!channel)
    fail(`no encuentro el canal "${channelArg}" (tengo: ${channels.map((c) => c.name).join(', ')})`)

  // 2) Tarea por id exacto, o por momento. `daily` (modelo viejo) = slot ''.
  const tasks = await list(`users/${UID}/channels/${channel.id}/tasks?pageSize=50`)
  if (!tasks.length) fail(`el canal ${channel.name} no tiene tareas`)
  const wantedSlot = taskArg === 'daily' ? '' : taskArg
  let task = tasks.find((t) => t.id === taskArg)
  if (!task) {
    const matches = tasks.filter(
      (t) => (taskSlots.includes(wantedSlot) || wantedSlot === '') && (t.slot || '') === wantedSlot,
    )
    if (matches.length > 1)
      fail(
        `el momento "${taskArg}" tiene varias tareas en ${channel.name}: ` +
          matches.map((t) => `${t.id} («${t.title}»)`).join(', ') +
          ' — pasa el id',
      )
    task = matches[0]
  }
  if (!task)
    fail(
      `no encuentro la tarea "${taskArg}" en ${channel.name} (ids: ${tasks.map((t) => t.id).join(', ')})`,
    )

  // 3) Registro nuevo con el mismo codigo de la app.
  const now = new Date()
  const alreadyDone = doneToday(task, now)
  const targetLastDoneAt = UNMARK ? '' : alreadyDone ? task.lastDoneAt : now.toISOString()
  const next = taskRecord(
    { ...task, lastDoneAt: targetLastDoneAt, updatedAt: now.toISOString() },
    { now: now.toISOString() },
  )

  const estado = doneToday(next, now) ? 'hecha-hoy' : 'pendiente'
  const cambio = UNMARK
    ? task.lastDoneAt && !next.lastDoneAt
      ? 'desmarcada'
      : 'ya-estaba-pendiente'
    : alreadyDone
      ? 'ya-estaba-hecha'
      : 'marcada'

  if (DRY) {
    console.log(
      `TAREA DRY canal=${channel.name} tarea=${task.id} slot=${task.slot || '(sin momento)'} ` +
        `accion=${cambio} estado=${estado} lastDoneAt=${next.lastDoneAt || '(nunca)'} [no se escribio]`,
    )
    return
  }

  const body = {
    fields: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, encode(v)])),
  }
  const patch = await request(`users/${UID}/channels/${channel.id}/tasks/${task.id}`, {
    method: 'PATCH',
    body,
  })
  if (!patch.ok) fail(`PATCH ${patch.status}: ${patch.text.slice(0, 300)}`)

  // 4) Lectura de vuelta: la unica prueba de que el estado quedo.
  const read = fields(
    JSON.parse((await request(`users/${UID}/channels/${channel.id}/tasks/${task.id}`)).text),
  )
  const fieldsOk = ['title', 'slot', 'lastDoneAt', 'createdAt', 'updatedAt'].every((k) => k in read)
  console.log(
    `TAREA OK canal=${channel.name} tarea=${read.title} id=${task.id} slot=${read.slot || '(sin momento)'} ` +
      `estado=${doneToday(read, new Date()) ? 'hecha-hoy' : 'pendiente'} ` +
      `lastDoneAt=${read.lastDoneAt || '(nunca)'} campos=${fieldsOk ? '5/5' : 'INCOMPLETO'}`,
  )
}

main().catch((error) => fail(error.message))
