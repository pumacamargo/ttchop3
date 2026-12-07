# Miniaturas ligeras: portada fija en publicaciones y miniatura en canales

Objetivo: que las listas abran rápido. Una **lista de publicaciones** y una **lista de
canales** deben bajar **decenas de KB**, no MB. Dos piezas:

## 1. Publicaciones: la portada de un video es una foto fija

Antes la portada (`coverUrl`) se llenaba con el **primer archivo** del módulo 2 y, si era
un video, la tarjeta lo **reproducía** (bajaba el `.mp4`, MB). Ahora:

- Al **guardar** el módulo 2, si el primer archivo es un **video**, la app le saca el
  **primer cuadro** en el navegador, lo encoge a **720 px de ancho** y lo guarda como
  **WebP** (decenas de KB, no MB). Ese póster pasa a `coverUrl`.
- Si el primer archivo es una **imagen**, se usa **tal cual** (ya es ligera).
- El póster se guarda en la carpeta de **esa** publicación:
  `users/{uid}/channels/{channelId}/publications/{publicationId}/poster/poster.webp`.
  Nunca la carpeta de un módulo (reusarla invalidaría su token y dejaría su media rota
  con 403).

La tarjeta usa el póster (`<img>`). Si **no hay** póster, cae al **primer archivo**
como respaldo (eso ya funcionaba y **se conserva**): si el respaldo es un video, se
sigue reproduciendo — es la red de seguridad, no el camino normal. Si el navegador no
puede sacar el cuadro (video sin CORS, error de Storage), no se sube nada y queda el
respaldo.

## 2. Canales: la lista usa la miniatura ligera

La lista/tarjeta de canales (`ChannelLogo`) y la **vista previa de la identidad** pintan
la **miniatura** (`thumbUrl`, pocos KB) y **no** el logo original (hasta 1.5 MB). Si no
hay miniatura, caen al original. Un canal de prueba tenía **1.5 MB** de logo contra
**~2 KB** de miniatura.

## Archivos

- `src/lib/poster.js`: lógica pura (ruta del póster, ancho/tipo, "¿el primer archivo es
  video?") + `publicationPoster` (inyectable y testeable) + `posterFromVideoUrl`
  (canvas, solo navegador).
- `src/pages/Workspace.jsx`: al guardar el módulo 2 genera y sube el póster; `ChannelLogo`
  usa `channelLogoSource`.
- `src/lib/thumbnail.js`: `channelLogoSource(channel)` (miniatura primero).
- `src/components/ChannelIdentityForm.jsx`: la vista previa usa `avatarSource` (miniatura).
- `tests/poster.test.js`, `tests/thumbnail.test.js`: pruebas del póster y de la miniatura.

No se tocaron las reglas: el póster es `image/webp` bajo la carpeta del dueño
(`storage.rules` ya lo permite) y `coverUrl` ya existía en el modelo.

## Verificación ejecutada

- `npm test`: 161 pruebas (160 pasan, 1 de reglas omitida por requerir emulador),
  incluye `tests/poster.test.js` y la prueba de miniatura de canal.
- `npm run format:check` y `npm run build` limpios.
- `qa/poster.mjs` contra Hosting desplegado (cuenta desechable, borrada al final):
  - **Publicaciones**: módulo 2 con un video de 1 506 080 B de primero. Antes la
    tarjeta bajaba el video (**~1471 KB**); ahora baja el póster WebP (**26 868 B ≈
    26 KB**) y lo pinta como **foto fija** (`<img>`, sin `<video>`). **−98 %.**
  - **Canales**: logo de 2 190 259 B contra miniatura de **1 588 B ≈ 1.6 KB**.
    **−100 %.** La lista y la vista previa usan la miniatura (`-thumb.webp`).
  - Capturas a 375×667 en `/root/.cache/ttchop3-poster/`:
    `publication-list-375x667.png`, `channel-list-375x667.png` (+ `report.json`).

## Decisiones tomadas

- El póster se genera **en el navegador** (canvas + `crossOrigin='anonymous'`) al guardar
  el módulo 2, reusando la subida de Storage ya existente; sin backend ni créditos.
- La ruta vive en `.../publications/{id}/poster/poster.webp`, distinta de las carpetas de
  módulo, para no pisar media de otro módulo.
- Se conserva el respaldo (primer archivo, incluso video): la tarjeta nunca queda en blanco.
- Se respeta una `coverUrl` fijada a mano: el póster solo se genera cuando el campo viene
  vacío.
