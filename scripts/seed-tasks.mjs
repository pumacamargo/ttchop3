#!/usr/bin/env node
// Las primeras tareas de Arturo (pedido del 2026-12-06) en sus canales reales.
//
// POR QUE EXISTE ESTE SCRIPT
// La seccion `Tasks` guarda una lista de pendientes DENTRO de cada canal:
// users/{uid}/channels/{cid}/tasks/{tid}. Las primeras tareas son de Totocha,
// Hamaca Azul y Hamaca Shop y las pidio Arturo, asi que se cargan una sola vez
// aqui en vez de escribirlas a mano desde la interfaz.
//
// El script escribe SOLO lo que falta: cada tarea lleva un id fijo y se crea con
// `currentDocument.exists=false`, de modo que volver a correrlo nunca sobrescribe
// una tarea que Arturo ya haya marcado como hecha ni edite. Las tareas de un mismo
// slot llevan `createdAt` escalonado, para que el orden de la lista sea el de este
// archivo (la app ordena por slot y despues por fecha de creacion).
//
// USO
//   node scripts/seed-tasks.mjs --dry-run   # solo lista lo que haria
//   node scripts/seed-tasks.mjs             # crea las tareas que falten
//
// No contiene secretos: usa el token OAuth de la sesion local de `firebase login`
// (qa/admin.mjs lo refresca solo). No lee `.env`, no imprime tokens y no toca
// ninguna otra coleccion ni canal.
import { taskRecord } from '../src/lib/tasks.js'
import { adminAccessToken } from '../qa/admin.mjs'
import { encode } from './project-action.mjs'

const PROJECT = 'ttchop3'
const DRY = process.argv.includes('--dry-run')
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`

// Canal, nombre esperado y sus tareas, en el orden en que deben verse. Los dos
// primeros canales son los carruseles (manana y tarde); Hamaca Shop lleva cinco
// tareas repartidas entre manana y tarde, con los tres videos como tareas
// separadas. Los momentos son los que Arturo dejo puestos (2026-12-06).
const plan = [
  {
    channel: '7TLUfw9lTfP7PYVUj4ID',
    name: 'Totocha',
    tasks: [
      ['carousel-morning', 'Carrusel de la mañana', 'morning'],
      ['carousel-afternoon', 'Carrusel de la tarde', 'afternoon'],
    ],
  },
  {
    channel: 'myBVTyPzu5Z5Rg0OKyOg',
    name: 'Hamaca Azul',
    tasks: [
      ['carousel-morning', 'Carrusel de la mañana', 'morning'],
      ['review-comments', 'Revisar los comentarios', 'morning'],
      ['carousel-afternoon', 'Carrusel de la tarde', 'afternoon'],
    ],
  },
  {
    channel: 'Fbf0gEmVBtRtNbe6NP6M',
    name: 'Hamaca Shop',
    tasks: [
      [
        'video-breakdown',
        'Tener listo un desmenuzado de 4 videos que estén listos para grabar antes de llegar a casa',
        'afternoon',
      ],
      ['publish-video-1', 'Editar y publicar video 1', 'afternoon'],
      ['publish-video-2', 'Editar y publicar video 2', 'afternoon'],
      ['publish-video-3', 'Editar y publicar video 3', 'afternoon'],
      ['kalodata-top', 'Revisar los videos más vendidos en Kalodata', 'morning'],
    ],
  },
]

async function request(path, { method = 'GET', body } = {}) {
  const token = await adminAccessToken()
  const response = await fetch(`${ROOT}/${path}`.replace(/\/$/, ''), {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { ok: response.ok, status: response.status, text: await response.text() }
}

// El uid del propietario de los tres canales: una consulta de grupo de coleccion
// sobre `channels` (una sola pasada, sin tocar nada) y se cruza con los ids que
// este script ya conoce.
async function ownerUid() {
  const result = await request(':runQuery', {
    method: 'POST',
    body: {
      structuredQuery: {
        from: [{ collectionId: 'channels', allDescendants: true }],
        limit: 300,
      },
    },
  })
  if (!result.ok) throw new Error(`La consulta de canales fallo (${result.status}): ${result.text}`)
  const rows = JSON.parse(result.text)
    .map((row) => row.document)
    .filter(Boolean)
    .map((document) => ({
      path: document.name.split('/documents/')[1],
      name: document.fields?.name?.stringValue ?? '',
    }))
  const uids = new Set()
  for (const entry of plan) {
    const found = rows.find((row) => row.path.endsWith(`/channels/${entry.channel}`))
    if (!found) throw new Error(`No se encontro el canal ${entry.name} (${entry.channel})`)
    if (found.name !== entry.name)
      throw new Error(`El canal ${entry.channel} se llama "${found.name}", no "${entry.name}"`)
    uids.add(found.path.split('/')[1])
  }
  if (uids.size !== 1) throw new Error(`Los canales pertenecen a mas de un usuario: ${[...uids]}`)
  return [...uids][0]
}

const uid = await ownerUid()
console.log(`Propietario: ${uid}${DRY ? ' (dry-run)' : ''}`)
let created = 0
let existing = 0
// El orden de este archivo es el orden de la lista: un segundo de diferencia
// entre tareas basta para que `createdAt` desempate siempre igual.
const base = Date.now()
for (const entry of plan) {
  console.log(`\n${entry.name} (${entry.channel})`)
  for (const [index, [id, title, slot]] of entry.tasks.entries()) {
    const record = taskRecord({ title, slot }, { now: new Date(base + index * 1000).toISOString() })
    const target = `users/${uid}/channels/${entry.channel}/tasks/${id}`
    if (DRY) {
      console.log(`  + ${slot.padEnd(9)} ${record.title}`)
      continue
    }
    const result = await request(`${target}?currentDocument.exists=false`, {
      method: 'PATCH',
      body: { fields: encode(record).mapValue.fields },
    })
    if (result.ok) {
      created += 1
      console.log(`  + ${slot.padEnd(9)} ${record.title}`)
    } else if (result.status === 400 || result.status === 409) {
      existing += 1
      console.log(`  = ${slot.padEnd(9)} ${record.title} (ya existia, sin cambios)`)
    } else {
      throw new Error(`No se pudo crear ${target} (${result.status}): ${result.text}`)
    }
  }
}

// Lectura posterior: se listan las tareas de cada canal y se comprueba que cada
// una quedo con su slot y su titulo. Sin esta comprobacion el script solo podria
// afirmar que las escrituras no fallaron. Se omite en dry-run: ahi no se escribio
// nada.
for (const entry of DRY ? [] : plan) {
  const listed = await request(`users/${uid}/channels/${entry.channel}/tasks?pageSize=100`)
  if (!listed.ok) throw new Error(`No se pudieron leer las tareas (${listed.status})`)
  const documents = JSON.parse(listed.text).documents ?? []
  const seen = documents.map((document) => ({
    id: document.name.split('/tasks/')[1],
    title: document.fields?.title?.stringValue ?? '',
    slot: document.fields?.slot?.stringValue ?? '',
    lastDoneAt: document.fields?.lastDoneAt?.stringValue ?? '',
  }))
  for (const [id, title, slot] of entry.tasks) {
    const found = seen.find((item) => item.id === id)
    if (!found || found.title !== title || found.slot !== slot)
      throw new Error(`Verificacion fallida para ${entry.name}/${id}: ${JSON.stringify(found)}`)
  }
  console.log(`\nVerificado ${entry.name}: ${seen.length} tareas`)
  for (const item of seen) console.log(`  ${item.slot.padEnd(9)} ${item.title}`)
}
console.log(
  `\n${DRY ? 'Dry-run' : `Creadas ${created}, ya existian ${existing}`}: ${plan.reduce((total, entry) => total + entry.tasks.length, 0)} tareas en ${plan.length} canales`,
)
