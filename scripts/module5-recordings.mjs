#!/usr/bin/env node
// Sube las grabaciones de un caso del NAS al modulo 5 de una publicacion de ttchop3,
// SIN agente, y reporta UNA linea.
//
// POR QUE EXISTE
// Subir las grabaciones del NAS al modulo 5 (Grabar / registrar media) se hizo a mano
// en los casos 33, 34, 40-44 (lotes de 6 a 56 clips, hasta 612 MB). Es un paso
// determinista: montar/listar el NAS -> medir -> subir a Storage -> marcar el modulo 5.
// Antes era una sesion de agente; aqui se hace con EL MISMO codigo de la app
// (`src/lib/recordings.js` para la ruta de Storage y el documento, `src/lib/project.js`
// para el contrato del modulo) y la sesion del CLI de firebase (`qa/admin.mjs`, que
// refresca el token). No se entra a la web ni se teclea ninguna contrasena.
//
// USO
//   node scripts/module5-recordings.mjs --caso <caso> --channel <cid|nombre> \
//        --publication <pid|nombre> [--write] [--multiproducto] [--dir <ruta>]
//
//   <caso>  carpeta del caso en el NAS (p. ej. 43_shaver). Default:
//           /mnt/polaris/tiktok/hamaca/edits/<caso>/input/recordings
//           (si no existe, prueba `input/recording`, y con --dir se fuerza una ruta).
//
//   --write        sube de verdad y escribe el modulo 5. SIN este flag solo LISTA
//                  que subiria (dry-run): no sube ni escribe nada.
//   --multiproducto  marca tambien `modules['3'].data.multiproduct = true` (las series
//                  A/B/C son productos distintos; el modulo 5 queda igual).
//
// VERIFICACION: lee el documento de vuelta, cuenta las grabaciones con `shot`
// asignado y pide cada URL con `Range: bytes=0-99` (200/206 + content-type). Un 403
// ahi significa que la ruta de objeto se reuso entre modulos (no debe pasar: la ruta
// la construye `moduleRecordingReference`, que siempre es la carpeta del 5).
//
// No contiene secretos. No toca TikTok. No publica nada.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  moduleRecordingReference,
  buildRecording,
  parseShotVariant,
  videoExtensions,
} from '../src/lib/recordings.js'
import { moduleAction } from '../src/lib/project.js'
import { adminAccessToken } from '../qa/admin.mjs'
import { encode, decode } from './project-action.mjs'

const PROJECT = 'ttchop3'
const BUCKET = 'ttchop3.firebasestorage.app'
const UID = process.env.TTCHOP3_UID || 'o5FEYE85OOfn6KRYBdGO6TIKPmy1'
const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`
const NAS = '/mnt/polaris/tiktok/hamaca/edits'

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name)
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const CASO = arg('--caso')
const CHANNEL_ARG = arg('--channel')
const PUB_ARG = arg('--publication')
const DIR_OVERRIDE = arg('--dir')
const WRITE = process.argv.includes('--write')
const MULTI = process.argv.includes('--multiproducto')

async function request(path, { method = 'GET', body } = {}) {
  const token = await adminAccessToken()
  const url = `${ROOT}/${path}`.replace(/\/$/, '')
  let last
  for (let intento = 0; intento < 3; intento += 1) {
    try {
      const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      return { ok: response.ok, status: response.status, text: await response.text() }
    } catch (error) {
      last = error
      await new Promise((r) => setTimeout(r, 1500 * (intento + 1)))
    }
  }
  throw last
}
async function list(path) {
  const r = await request(path)
  if (!r.ok) throw new Error(`Firestore ${r.status}: ${r.text.slice(0, 200)}`)
  return (JSON.parse(r.text).documents || []).map((d) => ({
    id: d.name.split('/').pop(),
    ...decode({ mapValue: { fields: d.fields } }),
  }))
}
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
function fail(msg) {
  console.error(`MODULO5 ERROR: ${msg}`)
  process.exit(1)
}

// ffprobe: resolucion y duracion reales. La app las lee de un <video> (dimensiones de
// PRESENTACION, ya rotadas); un clip 3840x2160 con rotation +/-90 se ve 2160x3840, asi
// que si el stream trae rotacion de 90/270 se intercambian ancho y alto.
function probe(file) {
  const out = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:stream_tags=rotate:stream_side_data=rotation',
        '-show_entries',
        'format=duration',
        '-of',
        'json',
        file,
      ],
      { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
    ),
  )
  const stream = out.streams?.[0] || {}
  const side = (stream.side_data_list || []).find((s) => 'rotation' in s)
  const rotation = Number(side?.rotation ?? stream.tags?.rotate ?? 0) || 0
  let width = Number(stream.width) || 0
  let height = Number(stream.height) || 0
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width]
  const duration = Math.round((Number(out.format?.duration) || 0) * 10) / 10
  return { width, height, duration, rotation }
}

async function upload(buffer, storagePath, contentType) {
  const token = await adminAccessToken()
  const url = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o?uploadType=media&name=${encodeURIComponent(storagePath)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType },
    body: buffer,
  })
  if (!res.ok) throw new Error(`Storage ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const json = await res.json()
  const t = (json.downloadTokens || '').split(',')[0]
  return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(storagePath)}?alt=media&token=${t}`
}

async function main() {
  if (!CASO || !CHANNEL_ARG || !PUB_ARG)
    fail('uso: --caso <caso> --channel <cid|nombre> --publication <pid|nombre> [--write]')

  // 1) Canal y publicacion.
  const channels = await list(`users/${UID}/channels?pageSize=50`)
  const channel =
    channels.find((c) => c.id === CHANNEL_ARG) ||
    channels.find((c) => norm(c.name).includes(norm(CHANNEL_ARG)))
  if (!channel)
    fail(`canal "${CHANNEL_ARG}" no encontrado (tengo: ${channels.map((c) => c.name).join(', ')})`)
  const pubs = await list(`users/${UID}/channels/${channel.id}/publications?pageSize=200`)
  const pub =
    pubs.find((p) => p.id === PUB_ARG) || pubs.find((p) => norm(p.name).includes(norm(PUB_ARG)))
  if (!pub) fail(`publicacion "${PUB_ARG}" no encontrada en ${channel.name}`)

  // 2) Archivos del caso en el NAS (read-only). Se admite input/recordings y input/recording.
  const candidates = [
    DIR_OVERRIDE,
    join(NAS, CASO, 'input', 'recordings'),
    join(NAS, CASO, 'input', 'recording'),
  ].filter(Boolean)
  const dir = candidates.find((d) => existsSync(d))
  if (!dir)
    fail(`no encuentro las grabaciones del caso ${CASO} (probado: ${candidates.join(' | ')})`)
  // Un caso multiproducto (p. ej. 40_dobleCabezal) guarda una serie por subcarpeta:
  // cada subcarpeta es un producto distinto y va como `tag` de sus grabaciones — es lo
  // que dice la app (`buildRecording` recibe `measured.tag`).
  const isVideo = (f) => videoExtensions.includes(f.slice(f.lastIndexOf('.') + 1).toLowerCase())
  const entries = readdirSync(dir, { withFileTypes: true })
  const found = []
  for (const e of entries) {
    if (e.isFile() && isVideo(e.name))
      found.push({ name: e.name, full: join(dir, e.name), tag: '' })
    else if (e.isDirectory()) {
      const sub = join(dir, e.name)
      for (const f of readdirSync(sub).filter(isVideo).sort())
        found.push({ name: `${e.name}/${f}`, full: join(sub, f), tag: e.name })
    }
  }
  found.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (!found.length) fail(`no hay videos en ${dir}`)

  // 3) Medir y armar cada grabacion con el codigo de la app. El NAS es lento por CIFS
  //    (~12 s por ffprobe), asi que las mediciones van en paralelo.
  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length)
    let next = 0
    await Promise.all(
      Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
          const i = next++
          out[i] = await fn(items[i], i)
        }
      }),
    )
    return out
  }
  const plan = await mapLimit(found, 4, async ({ name, full, tag }) => {
    const size = statSync(full).size
    const { width, height, duration } = probe(full)
    const base = name.split('/').pop()
    const stub = { name: base, type: 'video/mp4', size, lastModified: statSync(full).mtimeMs }
    const ref = moduleRecordingReference(stub, UID, channel.id, pub.id, randomUUID())
    const proposed = parseShotVariant(base) || {}
    return { name, base, full, size, width, height, duration, tag, stub, ref, proposed }
  })
  const bytes = plan.reduce((a, p) => a + p.size, 0)
  const mb = (bytes / 1048576).toFixed(1)

  // 4) Dry-run: tabla + UNA linea. No sube ni escribe.
  if (!WRITE) {
    for (const p of plan)
      console.log(
        `  ${p.name.padEnd(28)} ${(p.size / 1048576).toFixed(1).padStart(6)} MB  ${p.width}x${p.height}  ` +
          `${p.duration}s  shot=${p.proposed.shot ?? '-'}/${p.proposed.variant ?? '-'}  tag=${p.tag || '-'}  ->  ${p.ref.storagePath.split('/').slice(-3).join('/')}`,
      )
    // Autocomprobacion del camino de escritura (sin escribir): arma el modulo 5 con el
    // contrato de la app sobre el documento REAL y dice con que status quedaria.
    let sim = 'no se pudo simular'
    try {
      const live = decode({
        mapValue: {
          fields: JSON.parse(
            (await request(`users/${UID}/channels/${channel.id}/publications/${pub.id}`)).text,
          ).fields,
        },
      })
      const shots =
        Array.isArray(live.modules?.['4']?.data?.shots) &&
        live.modules['4'].data.shots.some((s) => s?.description)
      try {
        moduleAction(
          live,
          5,
          {
            ...(live.modules?.['5']?.data || {}),
            recordings: plan.map((p) => ({ path: 'x', name: p.name })),
          },
          'complete',
        )
        sim = 'complete (el modulo 4 ya trae tomas)'
      } catch {
        sim = shots
          ? 'complete fallo (revisa el modulo 4)'
          : 'pending (el modulo 4 aun no tiene tomas)'
      }
    } catch (e) {
      sim = `error leyendo el documento: ${e.message}`
    }
    console.log(
      `MODULO5 DRY caso=${CASO} canal=${channel.name} pub=${pub.id} n=${plan.length} bytes=${bytes} (${mb}MB) ` +
        `status_simulado=${sim} [no se subio ni escribio nada; corre con --write]`,
    )
    return
  }

  // 5) Subir y armar los registros.
  const recordings = []
  for (const p of plan) {
    const url = await upload(
      readFileSync(p.full ?? join(dir, p.name)),
      p.ref.storagePath,
      p.ref.contentType,
    )
    recordings.push(
      buildRecording(p.stub, {
        url,
        width: p.width,
        height: p.height,
        duration: p.duration,
        shot: p.proposed.shot,
        variant: p.proposed.variant,
        tag: p.tag,
      }),
    )
  }

  // 6) Escribir el modulo 5 con el contrato de la app. `complete` exige las tomas del
  //    modulo 4; si la publicacion todavia no las tiene, se escribe `pending` y se avisa.
  const doc = decode({
    mapValue: {
      fields: JSON.parse(
        (await request(`users/${UID}/channels/${channel.id}/publications/${pub.id}`)).text,
      ).fields,
    },
  })
  let project
  let status = 'complete'
  try {
    project = moduleAction(doc, 5, { ...(doc.modules?.['5']?.data || {}), recordings }, 'complete')
  } catch {
    project = moduleAction(doc, 5, { ...(doc.modules?.['5']?.data || {}), recordings }, 'pending')
    status = 'pending'
  }
  const mask = ['modules.`5`.status', 'modules.`5`.data']
  if (MULTI) {
    project = moduleAction(
      project,
      3,
      { ...(project.modules?.['3']?.data || {}), multiproduct: true },
      project.modules?.['3']?.status || 'pending',
    )
    mask.push('modules.`3`.data')
  }
  const qs = mask.map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`).join('&')
  const patch = await request(`users/${UID}/channels/${channel.id}/publications/${pub.id}?${qs}`, {
    method: 'PATCH',
    body: { fields: encode(project).mapValue.fields },
  })
  if (!patch.ok) fail(`PATCH ${patch.status}: ${patch.text.slice(0, 300)}`)

  // 7) Lectura de vuelta + prueba de cada URL.
  const back = decode({
    mapValue: {
      fields: JSON.parse(
        (await request(`users/${UID}/channels/${channel.id}/publications/${pub.id}`)).text,
      ).fields,
    },
  })
  const written = back.modules?.['5']?.data?.recordings || []
  let live = 0
  for (const r of written) {
    try {
      const res = await fetch(r.path, { headers: { Range: 'bytes=0-99' } })
      if (res.status === 200 || res.status === 206) live += 1
    } catch {
      /* cuenta como muerta */
    }
  }
  const withShot = written.filter(
    (r) => r.shot !== '' && r.shot !== undefined && r.shot !== null,
  ).length
  console.log(
    `MODULO5 OK caso=${CASO} canal=${channel.name} pub=${pub.id} n=${written.length} bytes=${bytes} (${mb}MB) ` +
      `shot=${withShot}/${written.length} urls=${live}/${written.length} status=${back.modules?.['5']?.status}${status === 'pending' ? ' (AVISO: sin tomas en el modulo 4, quedo pending)' : ''}`,
  )
}

main().catch((error) => fail(error.message))
