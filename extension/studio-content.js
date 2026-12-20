// ttchop3 — Content script aislado para TikTok Studio (https://www.tiktok.com/tiktokstudio/*).
//
// FASE 1 (solo capturar): escucha lo que captura studio-interceptor.js (world MAIN) via
// postMessage y guarda el PAYLOAD CRUDO tal cual en chrome.storage.local bajo la clave
// `studioSamples`. NO escribe en Firestore, NO mapea campos a un modelo, NO toca publicaciones
// ni métricas de ttchop3. El objetivo es juntar muestras para ver la forma real del JSON.
//
// Cada muestra: { capturadoEn (ISO), cuenta (handle si se pudo saber), url (location.href),
//                 endpoint (URL del endpoint interceptado), crudo (JSON tal cual / truncado) }
// Tope: las últimas 50 capturas, sin duplicados (por endpoint + itemId, o por hash del crudo).

const STUDIO_SAMPLES_KEY = 'studioSamples';
const STUDIO_MAX_SAMPLES = 50;
const STUDIO_MAX_BYTES = 200 * 1024; // ~200 KB: si el crudo pesa más, se guarda truncado
const STUDIO_TRUNCATED_SLICE = 5000; // primeros ~5000 caracteres en la muestra truncada

// --- Handle de TikTok: pista opcional que acompaña cada captura --------------------------
// Cascada: a) tráfico de la API (studio-interceptor.js) → b) estado embebido en el HTML.
// Si ninguna encuentra nada, la captura se guarda igual con cuenta = ''.
let detectedHandle = null;

function normalizeHandle(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
}

function isPlausibleHandle(value) {
  return typeof value === 'string' && /^(?=.*[a-zA-Z])[a-zA-Z0-9_.]{2,24}$/.test(value);
}

// Copia deliberada de la búsqueda acotada de studio-interceptor.js: corre en el mundo aislado
// (no comparte variables con el mundo MAIN), así que no hay forma de reusar la función.
function findHandleInObject(obj, budget) {
  if (!obj || typeof obj !== 'object' || budget.count <= 0) return null;
  budget.count--;

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length && i < 20; i++) {
      const foundInArray = findHandleInObject(obj[i], budget);
      if (foundInArray) return foundInArray;
      if (budget.count <= 0) return null;
    }
    return null;
  }

  const directKeys = ['unique_id', 'uniqueId', 'username'];
  for (const k of directKeys) {
    if (isPlausibleHandle(obj[k])) return obj[k];
  }

  for (const key in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const val = obj[key];
    if (val && typeof val === 'object') {
      const found = findHandleInObject(val, budget);
      if (found) return found;
    }
    if (budget.count <= 0) return null;
  }
  return null;
}

// Paso b): TikTok mete el estado inicial de la página en un <script> con el JSON completo.
function extractHandleFromEmbeddedState() {
  try {
    const selectors = [
      '#__UNIVERSAL_DATA_FOR_REHYDRATION__',
      'script[id*="UNIVERSAL_DATA"]',
      'script#__NEXT_DATA__',
      'script[id*="NEXT_DATA"]',
    ];
    for (const selector of selectors) {
      const script = document.querySelector(selector);
      if (script && script.textContent) {
        const data = JSON.parse(script.textContent);
        const handle = findHandleInObject(data, { count: 800 });
        if (handle) return handle;
      }
    }
  } catch (e) {
    // La página sigue funcionando igual si esto falla.
  }
  return null;
}

function setDetectedHandle(rawHandle) {
  const normalized = normalizeHandle(rawHandle);
  if (!normalized || normalized === detectedHandle) return;
  detectedHandle = normalized;
}

// --- Serialización segura y utilidades de tamaño -----------------------------------------

// JSON.stringify seguro: nunca lanza (payloads con referencias circulares o BigInt se degradan).
function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch (e) {
    try {
      return JSON.stringify(value, () => undefined); // reemplaza valores problemáticos
    } catch (e2) {
      return '';
    }
  }
}

function byteSize(str) {
  try {
    return new Blob([str]).size;
  } catch (e) {
    return str.length; // aproximación si Blob no está disponible
  }
}

// Hash no criptográfico (djb2) para deduplicar cuando no hay itemId a mano.
function hashString(str) {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16);
}

// Extrae item_ids del crudo (payload.item_list[] o item_id en la raíz) para deduplicar.
function collectItemIds(crudo) {
  const ids = [];
  try {
    if (crudo && !Array.isArray(crudo) && typeof crudo === 'object') {
      if (Array.isArray(crudo.item_list)) {
        for (const item of crudo.item_list) {
          if (item && item.item_id !== undefined && item.item_id !== null) ids.push(String(item.item_id));
        }
      }
      if (crudo.item_id !== undefined && crudo.item_id !== null) ids.push(String(crudo.item_id));
    }
  } catch (e) {
    // forma inesperada: sin ids, se deduplica por hash.
  }
  return ids;
}

// Clave de deduplicación: endpoint + itemIds (si los hay) o endpoint + hash del crudo.
function sampleKey(endpoint, crudo) {
  const ids = collectItemIds(crudo);
  if (ids.length) return `${endpoint}|ids:${ids.join(',')}`;
  return `${endpoint}|h:${hashString(safeStringify(crudo))}`;
}

// Construye la parte `crudo` de la muestra: el objeto completo si pesa poco, o una versión
// truncada con las claves de primer nivel y una muestra de los primeros caracteres.
function buildCrudo(payload) {
  const json = safeStringify(payload);
  if (byteSize(json) < STUDIO_MAX_BYTES) return payload;
  let claves = [];
  try {
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      claves = Object.keys(payload);
    } else if (Array.isArray(payload)) {
      claves = ['[array]'];
    }
  } catch (e) {
    claves = [];
  }
  return { truncado: true, claves, muestra: json.slice(0, STUDIO_TRUNCATED_SLICE) };
}

// --- Persistencia -------------------------------------------------------------------------

// Cola de escritura: evita condiciones de carrera cuando llegan varios mensajes seguidos.
let writeChain = Promise.resolve();

async function readSamples() {
  try {
    const data = await chrome.storage.local.get(STUDIO_SAMPLES_KEY);
    const samples = data[STUDIO_SAMPLES_KEY];
    return Array.isArray(samples) ? samples : [];
  } catch (e) {
    return [];
  }
}

function storeSample(endpoint, crudo, cuentas) {
  writeChain = writeChain.then(async () => {
    try {
      const samples = await readSamples();
      const key = sampleKey(endpoint, crudo);
      // Dedupe: si ya había una muestra con la misma clave, se descarta la vieja y se pone la nueva al frente.
      const kept = samples.filter((s) => sampleKey(s.endpoint || '', s.crudo) !== key);
      kept.unshift({
        capturadoEn: new Date().toISOString(),
        cuenta: cuentas || '',
        url: location.href,
        endpoint,
        crudo,
      });
      await chrome.storage.local.set({ [STUDIO_SAMPLES_KEY]: kept.slice(0, STUDIO_MAX_SAMPLES) });
    } catch (e) {
      // Nunca romper la página de TikTok por un error de nuestro lado.
    }
  });
  return writeChain;
}

// --- Mensajes del interceptor (world MAIN) -----------------------------------------------

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (!event.data) return;
  try {
    if (event.data.source === 'ttchop-studio') {
      const endpoint = typeof event.data.url === 'string' ? event.data.url : '';
      const crudo = buildCrudo(event.data.payload);
      storeSample(endpoint, crudo, detectedHandle || '');
    } else if (event.data.source === 'ttchop-studio-user') {
      setDetectedHandle(event.data.payload && event.data.payload.handle);
    }
  } catch (e) {
    // Nunca romper la página de TikTok por un error de nuestro lado.
  }
});

function init() {
  // El interceptor pudo haber publicado el handle ANTES de que este listener existiera: se
  // guarda también como atributo del DOM, así que se lee de ahí; si no, del estado embebido.
  const fromApi = normalizeHandle(document.documentElement.getAttribute('data-ttchop-handle'));
  detectedHandle = fromApi || extractHandleFromEmbeddedState();
}

if (document.body) {
  init();
} else {
  document.addEventListener('DOMContentLoaded', init, { once: true });
}
