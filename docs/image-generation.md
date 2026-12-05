# Identidad del canal como entrada de generación y quién pone el texto

## Qué resuelve

La identidad visual del canal (logo, color, estilo y tipografía) deja de ser un adorno: sus
imágenes son la **entrada** de cada generación de IA. Sin ellas la IA no sabe qué está haciendo
ni en qué estilo, y produce arte genérico que no es del canal.

Además se agrega un parámetro de canal, ajustable por contenido, que dice **quién pone el texto
del slide**: la IA (imagen completa) o el post (solo el fondo).

## Contrato de datos

Cambio retrocompatible: no hay migración ni reescritura de publicaciones existentes.

- Canal: `imageTextMode` en el documento del canal.
- Contenido: `modules['12'].data.imageTextMode` en la publicación y sus revisiones.
- Valores: `'complete'` (la IA crea la imagen completa, con el texto del slide) o
  `'background-only'` (la IA crea solo el fondo; el texto se agrega después, en el post).
  `null` o campo ausente significa **sin definir**, nunca una decisión implícita. La UI muestra
  la opción neutra "Sin definir / Not set / 未設定".
- Validación compartida (canal y acciones de módulo) rechaza cualquier otro valor; deja pasar
  `null`/`''`.
- Al crear, las acciones web y CLI leen el canal del servidor y copian su `imageTextMode` (y su
  `referenceClosenessPercent`) al contenido. La copia es **independiente**: cambiar el contenido
  no toca el canal, y cambiar el canal solo afecta a futuros contenidos. Duplicar conserva el
  valor del contenido.
- Para **Totocha**: la IA genera todo (`imageTextMode = 'complete'`). Lo fija el supervisor.

### Imágenes de referencia del canal (entrada de generación)

- Fuente: `channel.identity.assets.{logo,colors,style,typography}.downloadUrl` (Storage).
- El módulo 12 las **muestra al lado** con su miniatura y su URL a la vista/copiable, y avisa
  claro cuando el canal no tiene ninguna subida.
- `imageGenerationInput(channel, data)` resuelve, **en cada lectura**, las referencias actuales
  del canal (nunca una copia obsoleta) y el modo de texto efectivo (contenido → canal).
- Solo se aceptan URLs `http:`/`https:`; se descartan valores vacíos o de otro esquema.
- Este módulo **registra inputs; no llama a ningún servicio de IA** y no gasta créditos.

## Etiquetas honestas

Las etiquetas y la ayuda están en inglés (por defecto), español y japonés, y explican la
diferencia: si es "solo el fondo", el texto se agrega en el post. La ayuda del canal aclara que
solo es punto de partida para contenido nuevo; la del contenido, que su valor manda.

## Verificación ejecutada

- `npm test`: 61 pruebas aprobadas, 0 fallidas, 1 omitida (la de reglas).
- `npm run format:check`: aprobado.
- `npm run build`: aprobado (se mantiene el aviso de chunks de más de 500 kB).
- `QA_URL=http://127.0.0.1:4176 node qa/image-generation-live.mjs`: aprobado contra build preview.
- `npm run build && firebase deploy --project ttchop3 --only hosting --non-interactive`: aprobado.
- `QA_URL=https://ttchop3.web.app node qa/image-generation-live.mjs`: aprobado contra Hosting.

`qa/image-generation-live.mjs` usa solo una cuenta QA desechable y comprueba, con lecturas REST
posteriores a las escrituras:

1. Canal sin definir: la opción mostrada es la neutra "Not set" (no un valor inventado).
2. Se suben 4 imágenes de identidad reales; el módulo 12 las muestra con su URL de Storage.
3. Canal en `complete`; el contenido nuevo hereda `complete` (UI y documento Firestore).
4. Contenido cambiado a `background-only`; el canal sigue en `complete`.
5. Refresh conserva el valor del contenido.
6. Otro contenido nuevo vuelve a heredar `complete` del canal.
7. Capturas y sin overflow en 375x667 y 1440x900.

## Evidencia fuera del repositorio (vps-projects)

Directorio: `/root/.cache/ttchop3-image-generation-qa/`

- `module12-desktop-1440x900.png` — módulo 12 con las imágenes de referencia del canal al lado.
- `module12-mobile-375x667.png`
- `channel-desktop-1440x900.png` — parámetro en la identidad del canal (junto a la cercanía).
- `channel-mobile-375x667.png`

Los datos QA, revisiones y cuentas se eliminan al terminar. No se accede a Totocha ni se invocan
generadores ni servicios de créditos. No se lee/imprime `.env`.
