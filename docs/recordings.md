# Módulos 5 y 7 (Grabar / Relacionar): subir los videos grabados

El **módulo 5 (Grabar / registrar media)** ahora **sube** los videos grabados en vez de
que el productor teclee una ruta, y el **módulo 7 (Relacionar grabaciones)** relaciona
esos videos con cada toma —también sin teclear rutas—. Antes los dos campos
(`recordings` y `mapping`) existían pero se llenaban **a mano con una ruta**.

## Módulo 5: subir las grabaciones

- Se pueden subir **varios archivos a la vez** (los shots de una grabación). Cada uno se
  guarda en Storage dentro de la carpeta de **esa** publicación y **ese** módulo:
  `users/{uid}/channels/{channelId}/publications/{publicationId}/modules/5/{uuid}.{ext}`.
  El `5` está fijo en el helper a propósito: nunca se reusa la carpeta de otro módulo
  (reusarla invalidaría su token y rompería su media con 403).
- La app **llena los datos sola**: el `size` sale del archivo, la `resolution` y la
  `duration` se leen del video en el navegador (sin subir nada antes) y la `date` sale
  del propio archivo (`lastModified`, es decir cuándo se grabó).
- **Nombres**: la convención de Arturo es **`01A.mp4`** para el shot 1 variante A. Si el
  nombre la sigue, la app propone `shot` y `variant`; si no, se eligen a mano. Cada fila
  se puede **reemplazar** (subir otro archivo para esa fila) y **quitar**.
- La entrada guardada es exactamente la forma que ya existía:
  `recordings = [{ path, name, shot, variant, date, size, resolution, duration }]`
  (se agregó `name` para poder mostrarlo; `path` es la URL de Storage).
- La vista standard sigue pintando la tira de videos desde `data.recordings`.

## Módulo 7: relacionar las grabaciones con las tomas

- Las grabaciones **vienen del módulo 5**: aparecen como filas, una por grabación, sin
  que se teclee ninguna ruta.
- Cada fila elige su **shot** de una lista (los números de las tomas del módulo 4, más los
  que ya traiga la grabación), y puede nombrar el **archivo final** y quién lo **aprobó**.
- Se conserva la `mapping` guardada: si un `path` ya tenía shot/nombre/aprobador/`corrections`
  a mano, no se pisa. Una entrada cuyo archivo ya no está en el módulo 5 se mantiene
  visible como *mapa guardado* para no perderla.
- Al abrir el módulo 7 con grabaciones del 5 y sin mapa, la fila se siembra con el shot y
  el nombre de la grabación, así guardar no deja el `mapping` vacío.
- La forma guardada sigue siendo `mapping = [{ shot, path, finalName, approvedBy, corrections }]`.

## El editor ya no muestra el JSON crudo en 5 y 7

`fieldsForModule` omite `recordings` (módulo 5) y `mapping` (módulo 7) del editor de JSON:
esas claves las maneja su widget. Así el productor nunca escribe una ruta a mano y el
textarea crudo no puede pisar lo que subió el widget. Es la misma decisión que ya se tomó
con el desmenuzado de carrusel en el módulo 4.

## Storage y NAS

- **Storage**: obligatorio, en la carpeta del dueño
  (`storage.rules` ya permite `video/*` hasta 200 MB para el propietario; **no hizo falta
  cambiar reglas**).
- **NAS**: *no aplica* en esta subida. `ttchop3` es una app 100% de navegador: no tiene
  proceso propio que escriba el sistema de archivos, y el recurso NAS montado en el VPS
  (`//100.91.254.118/Projects` en `/mnt/polaris`) está **montado en solo lectura** (`ro`).
  Por eso la copia al NAS es un extra que hoy **no** se puede hacer desde la app: queda
  solo en Storage. Si más adelante se quiere la copia, hace falta un proceso (p. ej. un
  espejo Storage→NAS en el VPS, tipo `scripts/`), fuera del alcance de este cambio.

## Archivos

- `src/lib/recordings.js`: lógica pura (validar video, parsear `01A.mp4`, construir la
  referencia de Storage del módulo 5, armar la entrada con los datos del archivo, armar
  las filas del módulo 7) + textos de los tres idiomas (testeado).
- `src/components/ModuleRecordingsField.jsx`: el widget del módulo 5 (subir varios,
  reemplazar, quitar, editar shot/variante; lee tamaño/resolución/duración/fecha).
- `src/components/ModuleMappingField.jsx`: el widget del módulo 7 (relaciona cada
  grabación del 5 con su toma).
- `src/components/module-view.css`: estilos de los dos widgets (móvil primero).
- `src/pages/Workspace.jsx`: monta los dos widgets en el editor de sus módulos.
- `src/lib/fields.js`: omite `recordings`/`mapping` del editor de JSON.
- `tests/recordings.test.js`: pruebas de la subida (validación, ruta de Storage del
  módulo 5, y que `size`/`resolution`/`duration`/`date` se llenan solos) y del relacionado.
- `qa/recordings.mjs`: verificación en vivo (sube 3 videos y relaciona; capturas 375×667).
- `qa/live.mjs`: los pasos de los módulos 5 y 7 usan los nuevos widgets.

## Verificación ejecutada

- `npm test`: **170 pruebas (169 pasan, 1 de reglas omitida por requerir emulador)**,
  incluye `tests/recordings.test.js` (validación del video, ruta de Storage del módulo 5,
  y que `size`/`resolution`/`duration`/`date` se llenan solos desde el archivo, más el
  armado del `mapping`). `tests/carousel.test.js` ajustada: los módulos 5 y 7 ya no
  exponen el textarea de JSON crudo.
- `npm run format:check` y `npm run build` limpios.
- `qa/recordings.mjs` contra Hosting desplegado (`https://ttchop3.web.app`): cuenta
  desechable, sube **3 videos** (`01A.mp4`, `01B.mp4`, `02A.mp4`, ffmpeg 320×240) al
  módulo 5 y verifica que la resolución (`320x240`), la duración (`2s`/`5s`/`8s`), el
  tamaño y la fecha se leen del archivo, y que `shot`/`variant` se proponen del nombre;
  en el módulo 7 relaciona las tres grabaciones con sus tomas (select + nombre final +
  aprobador), guarda, recarga y comprueba que el mapa persiste. Capturas a **375×667** sin
  overflow en `/root/.cache/ttchop3-recordings/`: `editor-module5-375x667.png`,
  `view-module5-375x667.png`, `editor-module7-375x667.png`, `view-module7-375x667.png`
  (+ `results.json`).
- **Limpieza**: la cuenta desechable, su canal y sus publicaciones se borran; los 3
  objetos de Storage del uid muerto se borran con `scripts/cleanup-qa-storage.mjs`.
  Estado final: **0 documentos/cuentas huérfanas y 0 archivos huérfanos**, solo la cuenta
  viva de Arturo (`puma.camargo@gmail.com`).
