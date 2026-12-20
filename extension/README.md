# TTChop3 — Extensión de Chrome

Extensión Manifest V3 **sin build step** que guarda un producto de TikTok Shop en el **canal
que elijas** de [ttchop3](https://ttchop3.web.app). El producto queda en la sección
`Products` de ese canal, donde vive la lista de **productos top** y las **ideas de videos**.

Escribe al proyecto Firebase `ttchop3` con **tu propia sesión**: usa el mismo `idToken` y las
mismas `firestore.rules` que la webapp. No hay credenciales de administrador en ninguna parte.

## Instalación (modo desarrollador)

1. Abrir `chrome://extensions` en Chrome de escritorio.
2. Activar **Modo de desarrollador** (arriba a la derecha).
3. **Cargar descomprimida** → seleccionar esta carpeta (`extension/`).
4. Click en el ícono de la extensión → iniciar sesión con tu correo y contraseña de ttchop3.

Después de editar cualquier archivo hay que darle **recargar** en `chrome://extensions` y
refrescar la pestaña de TikTok. Solo funciona en Chrome de escritorio: las extensiones no
corren en Chrome Android/iOS.

## Iniciar sesión

El popup pide **correo y contraseña** y hace `accounts:signInWithPassword` contra Firebase Auth
(el mismo flujo de la webapp). La extensión guarda en `chrome.storage.local` el `idToken`, el
`refreshToken` y su expiración — **nunca la contraseña**. El `idToken` dura una hora y se
refresca solo contra `securetoken.googleapis.com` cuando le quedan menos de 60 segundos.

Tras iniciar sesión el popup lista **tus canales** (leídos de
`users/{uid}/channels`), para que sepas en cuál vas a guardar.

## Uso: guardar un producto

1. Navegar a la página del producto en TikTok Shop.
2. Aparece el botón flotante **“+ Guardar en TTChop3”** abajo a la derecha.
3. Click → el selector **“Guardar en el canal…”** lista tus canales. No hay ningún canal
   preseleccionado y no se recuerda el último: elige uno y confirma con **“Guardar
   producto”** (el botón sigue deshabilitado hasta que elijas).
4. El producto se escribe en `users/{uid}/channels/{cid}/products/{pid}` y el aviso dice en qué
   canal quedó.

**Elegir canal es obligatorio y explícito, siempre**: el selector se abre en cada guardado,
ningún canal viene preseleccionado y no se recuerda el último usado, así que el botón de
guardar sigue deshabilitado hasta que elijas uno. Cancelarlo no guarda nada. Si todavía no
tienes canales, la extensión avisa y no escribe.

Volver a importar el **mismo producto** al mismo canal no lo duplica: actualiza nombre, precio e
imagen del documento que ya existe y **conserva** su marca de top, su orden y sus ideas.

## Qué guarda (forma exacta del documento)

```
users/{uid}/channels/{cid}/products/{pid}
  { url, productId, name, price, image, savedAt, savedBy,
    top: false, topOrder: 0, ideas: [] }
```

- `url` — URL canónica del producto (sin query ni fragmento).
- `productId` — id numérico, tomado de `/pdp/{id}`, `/product/{id}` o `?product_id=`.
- `savedBy` — el correo del usuario que lo guardó.
- `top` / `topOrder` / `ideas` — los administra la webapp; una importación nunca los toca.

La extensión y la webapp comparten esta forma: la app la define en `src/lib/products.js`, la
extensión en `product-doc.js`, y `tests/products.test.js` compara las dos implementaciones campo
por campo. `firestore.rules` valida que cada escritura traiga el documento completo.

## Uso: subir las métricas de TikTok Studio

La captura cruda de TikTok Studio (fase 1) vive en `chrome.storage.local` bajo la clave
`studioSamples`. El popup muestra cuántas capturas hay y permite descargarlas como JSON o
vaciarlas.

Para volcarlas a ttchop3:

1. Abrir TikTok Studio (`tiktok.com/tiktokstudio`) y dejar que capture la lista de videos.
2. Click en el ícono de la extensión → elegir el **canal** en la lista (ninguno viene
   preseleccionado: el radio hay que marcarlo).
3. Click en **“Subir a TTChop3”**. El popup reporta cuántos videos subió, cuántas
   publicaciones actualizó y cuántos videos quedaron **sin ficha** (sin publicación cuyo
   `postId` coincida con el `item_id`), además de los errores por video sin abortar el lote.

### Qué escribe (forma exacta)

Empareja cada video con su publicación por `postId` (`publications.postId === item_list[].item_id`)
y hace un **PATCH parcial** (`updateMask`) sobre `users/{uid}/channels/{cid}/publications/{pid}`,
sin pisar el resto del documento (nombre, módulos, estado, notas…):

```json
{ "fields": {
  "postUrl":    { "stringValue": "https://www.tiktok.com/@<cuenta>/video/<item_id>" },
  "postId":     { "stringValue": "<item_id>" },
  "published":  { "booleanValue": true },
  "publishedAt":{ "stringValue": "<ISO de post_time>" },
  "metrics":    { "arrayValue": { "values": [
    { "mapValue": { "fields": {
      "capturedAt":  { "stringValue": "<ISO de la captura>" },
      "source":      { "stringValue": "tiktok-studio" },
      "publishedAt": { "stringValue": "<ISO del post>" },
      "durationS":   { "doubleValue": 36.167 },
      "views":       { "integerValue": "2379" },
      "likes":       { "integerValue": "0" },
      "comments":    { "integerValue": "0" },
      "shares":      { "integerValue": "0" },
      "favorites":   { "integerValue": "0" }
    } } }
  ] } }
} }
```

`durationS` va en segundos con decimales (`duration` de TikTok viene en milisegundos); los
contadores son enteros aunque TikTok los mande como string. `metrics` es un array: un elemento por
captura, y volver a subir la misma captura no lo duplica (se compara por `capturedAt` + `source`).
Un video sin publicación se cuenta como «sin ficha» y **nunca** se crea un documento.

`firestore.rules` ya permite este `update`: para el propietario solo exige que el documento
resultante siga trayendo `schemaVersion`, `name`, `modules`, `status`, `createdAt`, `updatedAt`,
`notes`, `coverUrl`, `published` y `metrics`, que la publicación ya tiene — un PATCH parcial no
los quita. No hubo que cambiar las reglas.

## Archivos

| Archivo                         | Rol                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| `_locales/<lang>/messages.json` | Textos de la interfaz en inglés, español y japonés                                           |
| `manifest.json`                 | Manifest V3: permisos, service worker de tipo módulo, content script                         |
| `background.js`                 | Service worker: sesión (login/refresh/logout), lista de canales, escritura del producto      |
| `product-doc.js`                | Forma del documento y traducción a la API REST de Firestore (probado con `node --test`)      |
| `content.js`                    | Botón en la página del producto, lectura del producto, selector de canal, avisos             |
| `content.css`                   | Estilos del botón, del selector y de los avisos (`all: initial`, no hereda el CSS de TikTok) |
| `popup.html` / `popup.js`       | Inicio de sesión, lista + selector de canales, capturas de Studio y botón «Subir a TTChop3»  |
| `studio-interceptor.js`         | (fase 1) Parchea `fetch`/`XHR` de TikTok Studio y reenvía `item_list` por `postMessage`       |
| `studio-content.js`             | (fase 1) Guarda las capturas crudas en `chrome.storage.local` (`studioSamples`)              |
| `studio-upload.js`              | (fase 2) Deduplica capturas, arma `metrics` y tipa el PATCH REST de Firestore                |
| `firebase-config.js`            | Configuración web pública del proyecto `ttchop3`                                             |

`firebase-config.js` lleva solo la **apiKey web**, que es pública por diseño (viaja también en el
bundle de la webapp). Se regenera desde el `.env` del repo con `npm run extension:config`, que no
imprime el valor. No se agrega ninguna otra credencial: ni cuenta de servicio, ni token de
administrador, ni la contraseña del usuario.

## Idiomas

La extensión está en **inglés, español y japonés**, con el mecanismo estándar de Chrome: los
textos viven en `_locales/en|es|ja/messages.json` y el `manifest.json` declara
`"default_locale": "en"`. El popup y el botón de la página toman cada cadena de
`chrome.i18n.getMessage(...)` (no hay textos sueltos en el JS) y **Chrome elige el idioma
según el navegador**: no hay selector propio. `tests/extension-i18n.test.js` comprueba que
los tres `messages.json` existen, que tienen exactamente las mismas claves y que ninguna
clave usada por el código falta en algún idioma.

## Limitaciones conocidas

- Solo Chrome de escritorio.
- La lectura del **precio** es best-effort: TikTok cambia su maquetación seguido. Si no se
  encuentra, el producto se guarda igual con el precio vacío (se puede completar en la webapp).
- Si TikTok pide captcha, hay que resolverlo como usuario normal: es tu sesión real.
- No publica nada ni llama servicios de generación: solo registra el producto.

## Verificación en vivo

`node qa/extension.mjs` (en la raíz del repo) carga esta carpeta **descomprimida** en un Chromium
real y comprueba el camino completo: inicio de sesión por el popup (y que la contraseña no queda
guardada), lista de canales del usuario, guardado REST con los diez campos del documento,
reimportación que conserva `top`/`topOrder`/`ideas`, el botón y el selector de canal del content
script sobre una página de producto, y el cierre de sesión. Crea una cuenta y un canal
desechables y los borra al terminar.
