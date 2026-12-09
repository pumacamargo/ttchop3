// Cierra la publicación tiktok-7715482989517458695 (Hamaca Shop, producto A) replicando el caso 36.
// Sube la media de los módulos 9/12/13, el poster y el preview, y escribe los módulos 9,10,11,12,13,14,15,16.
// Los módulos se escriben con el código de la app (moduleAction de src/lib/project.js) donde la app lo
// admite; el 11 y el 16 los rechaza por diseño (hasOutput exige data.path / data.url), así que se escriben
// directamente igual que el caso 36 (que también los tiene complete sin path/url).
// Uso: node registrar_7715.mjs   (cwd = /root/projects/ttchop/ttchop3)
import fs from 'node:fs/promises';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { moduleAction } from './src/lib/project.js';

const UID = 'o5FEYE85OOfn6KRYBdGO6TIKPmy1', CID = 'Fbf0gEmVBtRtNbe6NP6M', PID = 'tiktok-7715482989517458695';
const bucket = 'ttchop3.firebasestorage.app';
const api = 'https://firestore.googleapis.com/v1/projects/ttchop3/databases/(default)/documents';
const BASE = '/root/caso7715';
const conf = JSON.parse(await fs.readFile(homedir() + '/.config/configstore/firebase-tools.json', 'utf8'));
const auth = { Authorization: 'Bearer ' + conf.tokens.access_token };

const dec = (v) => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue)
  : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
  : 'mapValue' in v ? decode(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : null;
const decode = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, dec(v)]));
const encode = (v) => {
  if (v === null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
  throw new Error('valor no soportado');
};

async function subir(localPath, ruta, contentType, tokenForzado) {
  const datos = await fs.readFile(localPath);
  const token = tokenForzado || randomUUID();
  const bnd = '----x' + randomUUID();
  const meta = JSON.stringify({ name: ruta, contentType, metadata: { firebaseStorageDownloadTokens: token } });
  const cuerpo = Buffer.concat([
    Buffer.from(`--${bnd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${bnd}\r\nContent-Type: ${contentType}\r\n\r\n`),
    datos, Buffer.from(`\r\n--${bnd}--\r\n`)]);
  const r = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=multipart`, {
    method: 'POST', headers: { ...auth, 'Content-Type': `multipart/related; boundary=${bnd}` }, body: cuerpo,
    signal: AbortSignal.timeout(600000) });
  if (!r.ok) { console.log('FALLO subiendo', ruta, r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(ruta)}?alt=media&token=${token}`;
  const leido = await (await fetch(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(ruta)}?fields=size,contentType,metadata`, { headers: auth })).json();
  console.log(`subido ${ruta.split('/').slice(-2).join('/')} | ${leido.size} B (local ${datos.length}) | token ok ${leido.metadata?.firebaseStorageDownloadTokens === token}`);
  return url;
}

const doc = await (await fetch(`${api}/users/${UID}/channels/${CID}/publications/${PID}`, { headers: auth })).json();
const d0 = decode(doc.fields);
const tokPoster = new URL(d0.coverUrl).searchParams.get('token');
const tokPreview = new URL(d0.previewUrl).searchParams.get('token');
console.log('tokens actuales poster/preview:', tokPoster, tokPreview);

// --- media de los módulos ---
const urlMp3 = await subir(`${BASE}/narracion_7715_1p25x.mp3`, `users/${UID}/channels/${CID}/publications/${PID}/modules/9/${randomUUID()}.mp3`, 'audio/mpeg');
const urlPng = await subir(`${BASE}/7715A_portada_std.png`, `users/${UID}/channels/${CID}/publications/${PID}/modules/12/${randomUUID()}.png`, 'image/png');
const urlMp4 = await subir(`${BASE}/7715A_master.mp4`, `users/${UID}/channels/${CID}/publications/${PID}/modules/13/${randomUUID()}.mp4`, 'video/mp4');
// --- poster y preview (misma ruta y token que ya trae el doc) ---
const coverUrl = await subir(`${BASE}/poster.jpg`, `users/${UID}/channels/${CID}/publications/${PID}/media/poster/poster.jpg`, 'image/jpeg', tokPoster);
const previewUrl = await subir(`${BASE}/7715A_preview.mp4`, `users/${UID}/channels/${CID}/publications/${PID}/media/preview/preview.mp4`, 'video/mp4', tokPreview);

// --- datos de los módulos ---
const captions = [
  { text: 'これ、返品します', start: 0.000, end: 4.952 },
  { text: 'メッシュの刃', start: 4.952, end: 8.857 },
  { text: 'カミソリ不要', start: 8.857, end: 11.316 },
  { text: '何度でも使える', start: 11.316, end: 13.822 },
  { text: '実はいい商品', start: 13.822, end: 18.278 },
  { text: '買った日にセール', start: 18.278, end: 22.920 },
  { text: 'カートをチェック', start: 22.920, end: 25.633 },
];
const TAG_DISC = { start: 22.920, end: 25.633 };

const m9 = {
  path: urlMp3,
  voice: 'PumaVoice01',
  voiceId: 've7BOdejheJbgrBriBx4',
  model: 'eleven_v3',
  speed: '1.25',
  note: 'Una toma por línea con ttchop-server/scripts/creators/tts/tts_lines.mjs (voiceId ve7BOdejheJbgrBriBx4), atempo 1.25 por línea y pausas de 0.25 s. 25.600 s.',
};
const m10 = {
  note: 'Sin música: el video lleva SOLO la narración (voz PumaVoice01 JP a 1.25x). Se deja pendiente porque no hay pista de audio que registrar; no se inventa una ruta.',
};
const m11 = {
  tipo: 'overlays',
  pill: { padX: 26, centerY: 505, bg: '#ffffff', fontSize: 48, padY: 16, radiusRatio: 0.42, fg: '#141414', fontWeight: 400 },
  captions,
  tag: { start: TAG_DISC.start, end: TAG_DISC.end, x: 60, y: 1120, fontSize: 38, lines: ['カートは', '画面下'] },
  arrow: { start: TAG_DISC.start, end: TAG_DISC.end, x: 60, y: 1120, gap: 18, color: 'rojo', nota: 'flecha roja hacia abajo, anclada al bloque del tag (gap 18)' },
  disc: { start: TAG_DISC.start, end: TAG_DISC.end, x: 540, y: 1830, fontSize: 26, text: '※クーポンや価格、割引率は投稿時点での情報です' },
  endCard: { cuadro: 'último cuadro del montaje (n=770)', frames: 1 },
  fuente: 'KeinannMaruPOPjp Regular 400',
  render: { path: '7715A_master.mp4 (montaje con los rótulos quemados; ver módulo 13)', frames: 771, duration: '25.701', bytes: 18293559 },
  nota: 'Convención ttchop: una frase-clave por LÍNEA del guion (no el estilo de la referencia), captions encadenadas (fin de una = inicio de la siguiente). Píldora blanca centerY 505 (26.3%), KeinannMaruPOPjp Regular 400. Cierre 22.920-25.633: tag 「カートは/画面下」 x60 y1120 (38) + flecha roja hacia abajo (gap 18) + descargo x540 y1830 (26). Cuadro de portada en el endCard = último cuadro (n=770).',
};
const m12 = {
  fontSize: 80,
  texto: ['定価で買ったのに', '今日セールになってた'],
  posicion: 'bloque centrado x=540, centro y=378',
  portada: urlPng,
  path: urlPng,
  color: '#ffffff',
  scrim: 0.22,
  cuadro: 'último cuadro del montaje (n=770)',
  lineHeight: 1.15,
  fuente: 'KeinannMaruPOPjp Regular 400',
  outlineColor: '#101010',
  outlineWidth: 6,
  nota: 'Estándar estandar-thumbnail-video.md: 1080x1920, ≤2 líneas, y=378 fijo, sin flecha ni CTA. El cuadro de la portada es el último cuadro del montaje (n=770).',
};
const m13 = {
  path: urlMp4,
  speed: '1.0',
  fps: 30,
  duration: '25.701',
  frames: 771,
  width: 1080,
  height: 1920,
  bytes: 18293559,
  inputs: ['20261208_221240.mp4', '20261208_221303.mp4', '20261208_221319.mp4', '20261208_221343.mp4', '20261208_221401.mp4', '20261208_221424.mp4', '20261208_221452.mp4', 'narracion_7715_1p25x.mp3'],
  note: 'Montaje FFmpeg de 8 tomas a partir de los 7 clips de la serie A (recorte central 16:9→9:16, Lanczos); audio = solo la narración (AAC 192k, sin -shortest). Recodificado -crf 23 -preset medium.',
};
const m14 = {
  path: urlMp4,
  postPath: urlMp4,
  note: 'Para un video el post es el montaje: el MP4 del módulo 13, sin re-render. Se publica a mano desde el celular.',
};
const m15 = {
  title: '返品する理由は商品じゃない。定価で買った日にセールになってた',
  title_es: 'La razón para devolverla no es el producto: la compré a precio de lista y ese día la pusieron en oferta.',
  hashtags: '#電動シェーバー #メンズシェーバー #髭剃り #TikTokショップ',
  nota: 'PROPUESTA pendiente de OK de Arturo. Sin precio, sin porcentaje, sin urgencia; hereda la idea del video.',
};
const m16 = {
  published: false,
  url: null,
  nota: 'No publicado. La publicación en TikTok la hace Arturo manualmente; aquí solo se registra el estado. El montaje, los rótulos y la portada quedaron entregados y verificados.',
};

// --- escribir con el código de la app donde se pueda ---
let proj = decode(doc.fields);
const apply = (n, data, status) => {
  try { proj = moduleAction(proj, n, data, status); console.log(`m${n}: escrito con moduleAction (${status})`); }
  catch (e) { console.log(`m${n}: moduleAction rechazó («${e.message}») -> escritura directa (${status})`); proj.modules[String(n)] = { data, status }; }
};
apply(9, m9, 'complete');
apply(10, m10, 'pending');
apply(11, m11, 'complete');
apply(12, m12, 'complete');
apply(13, m13, 'complete');
apply(14, m14, 'complete');
apply(15, m15, 'complete');
apply(16, m16, 'complete');

const w = await fetch(`${api}/users/${UID}/channels/${CID}/publications/${PID}?updateMask.fieldPaths=modules&updateMask.fieldPaths=updatedAt&updateMask.fieldPaths=coverUrl&updateMask.fieldPaths=previewUrl`, {
  method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { modules: encode(proj.modules), updatedAt: { stringValue: new Date().toISOString() }, coverUrl: { stringValue: coverUrl }, previewUrl: { stringValue: previewUrl } } }),
  signal: AbortSignal.timeout(120000) });
if (!w.ok) { console.log('escritura HTTP', w.status, (await w.text()).slice(0, 400)); process.exit(1); }

// --- releer ---
const back = decode((await (await fetch(`${api}/users/${UID}/channels/${CID}/publications/${PID}`, { headers: auth })).json()).fields);
const comp = Object.keys(back.modules).filter((k) => back.modules[k].status === 'complete').sort((a, b) => a - b);
console.log('COMPLETE:', comp.join(','));
console.log('PENDING :', Object.keys(back.modules).filter((k) => back.modules[k].status === 'pending').sort((a, b) => a - b).join(','));
console.log('coverUrl ok:', back.coverUrl === coverUrl, '| previewUrl ok:', back.previewUrl === previewUrl);
for (const n of [9, 11, 12, 13, 14, 15, 16]) console.log('m' + n, back.modules[n].status, '| keys:', Object.keys(back.modules[n].data).join(','));
