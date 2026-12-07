# Módulo 4 (Desmenuzar): HTML del desmenuzado

El módulo 4 acepta el HTML del desmenuzado de **dos formas** y lo muestra como un
**link visible en la zona del texto del desmenuzado** (debajo de la transcripción) en
la vista standard.

## Formas aceptadas

- **Subir el archivo `.html`**: se guarda en Storage dentro de la carpeta de *esa*
  publicación y *ese* módulo, y su URL de descarga queda en los datos del módulo:
  `modules['4'].data.html = { url, name, size }` (nombre y tamaño como en la media
  del módulo 2). Se puede **reemplazar** (subir de nuevo) y **quitar**.
- **Pegar un link** que ya exista: se guarda igual, con `name` vacío y `size` 0.

La ruta de Storage es siempre
`users/{uid}/channels/{channelId}/publications/{publicationId}/modules/4/{uuid}.html`.
El `4` está fijo en el helper a propósito: nunca se reusa la carpeta de otro módulo
(reusarla invalidaría su token y rompería su media con 403).

También se lee una forma legada `htmlUrl` / `htmlName` / `htmlSize` por si un
productor pegó el link directo en los datos; el campo nuevo no pisa nada — si un
desmenuzado ya traía un link como texto en las **notas**, esas notas quedan intactas.

## Vista standard

En la página de publicación, la sección del módulo 4 pinta la tira de tomas
(miniaturas de `data.shots`, videos como GIF) y, en la **zona del texto** del
desmenuzado —debajo de la transcripción (o de los renglones del carrusel)—, una línea
chiquita y clicable ("Ver el desmenuzado" / "View breakdown" / "分析を見る", en los
tres idiomas) que abre el HTML. Si el módulo no tiene HTML **no se pinta nada** (sin
huecos vacíos); si no hay transcripción pero sí HTML, el link se pinta igual en esa
zona. Ya no se duplica junto a la tira de tomas: el único enlace vive junto al texto,
donde el productor lo lee.

## Reglas de Storage

`storage.rules` permite ahora `contentType == 'text/html'` (además de `image/*` y
`video/*`) para el propietario, mismo límite de 200 MB. Fue la única regla que se
desplegó (`firebase deploy --only storage`); sigue siendo solo la carpeta del dueño.

## Archivos

- `src/lib/module-html.js`: lógica pura (validar `.html`, construir la referencia de
  Storage, resolver el HTML guardado) + textos de los tres idiomas (testeado).
- `src/components/ModuleHtmlField.jsx`: el widget del editor (subir / pegar link /
  reemplazar / quitar).
- `src/components/ModuleSection.jsx`: pinta el link en la zona del texto del desmenuzado.
- `src/components/module-view.css`: estilos del link y del widget (móvil primero).
- `src/pages/Workspace.jsx`: monta `ModuleHtmlField` en el editor del módulo 4.
- `src/lib/identity-storage.js`: `uploadStorageAsset` genérico (la subida de HTML lo
  reusa); `identityStorageEnabled`/`storageEnabled`.
- `qa/module4-html.mjs`: verificación en vivo (link pegado + archivo subido).

## Verificación ejecutada

- `npm test`: 155 pruebas (154 pasan, 1 de reglas omitida por requerir emulador),
  incluye `tests/module-html.test.js` (se guarda: validación + ruta de Storage) y una
  prueba en `tests/module-content.test.js` de que el link se expone a la vista y se
  **pinta en la zona del texto** (después de la transcripción, fuera de la tira de tomas).
- `npm run format:check` y `npm run build` limpios.
- `qa/module4-html.mjs` contra Hosting desplegado: cuenta desechable, dos
  publicaciones (link pegado **con** transcripción y archivo subido **sin** ella).
  Verifica que el link queda en el href de la vista, que se pinta en `.module-default`
  (fuera de `.module-media-row`) y, con transcripción, **después** del párrafo; que el
  archivo subido es una URL de Storage con `/modules/4/` y `.html`, que el documento se
  sirve (HTTP 200 con su contenido) y captura a 375×667 sin overflow. Capturas en
  `/root/.cache/ttchop3-module4-html/`: `editor-link-375x667.png`,
  `view-transcript-link-375x667.png`, `editor-upload-375x667.png`,
  `view-no-transcript-link-375x667.png`, `results.json`.
- Limpieza: la cuenta desechable, su canal y sus publicaciones (Firestore) se borran;
  el script borra también los objetos de Storage de uids muertos. Al terminar quedan
  0 documentos huérfanos y 0 archivos huérfanos, solo las cuentas vivas.

## Decisiones tomadas

- El HTML se guarda como **objeto** `data.html = { url, name, size }` (agrupa la
  metadata como `files` del módulo 2) en vez de campos planos.
- El widget va dentro del editor avanzado del módulo 4 (no como campo JSON) para
  manejar la subida real sin chocar con el editor de JSON.
- El link del desmenuzado vive en la **zona del texto** (debajo de la transcripción /
  renglones del carrusel), donde el productor lo lee, como línea chiquita; se quitó el
  duplicado que antes iba junto a la tira de tomas para no repetir el mismo enlace.
- No se borran objetos históricos al reemplazar; un reemplazo sube un archivo nuevo.
