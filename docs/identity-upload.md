# Identidad visual por upload

El canal conserva los textos `identity.logo`, `identity.colors` y `identity.typography`.
Ahora también tiene `identity.assets.{logo,colors,style,typography}`. Cada referencia guarda:

- `name`, `contentType`, `size`: metadatos de la selección.
- `storagePath`: ruta prevista `users/{uid}/channels/{channelId}/identity/{slot}/{uuid}.{ext}`.
- `status`: `storage-unavailable`, `pending`, `ready` o `error`.
- `downloadUrl`: vacío hasta que Firebase confirme la subida y devuelva una URL.
- `thumbStoragePath` y `thumbUrl`: solo en el slot `logo`. Ruta y URL de la miniatura
  cuadrada de 128 px (`.../{uuid}-thumb.webp`) que pinta el avatar en las listas.
- `errorCode`: código técnico si falla una subida habilitada.

## Miniaturas de avatar (lista de canales)

La lista de canales y el encabezado pintan el logo a 40–96 px, pero antes cargaban el
original (hasta 5 MiB) solo para el avatar. Al guardar, el navegador reduce el logo con
un `canvas` a 128×128 WebP centrado (`src/lib/thumbnail.js`, sin backend) y sube esa
miniatura junto al original; la lista usa `thumbUrl` y cae a `downloadUrl` si falta o
falló, así que un avatar nunca queda vacío. Los logos subidos antes de este cambio se
completan la primera vez que se ven: la app lee el original con el SDK de Storage (lectura
autenticada del propietario) y guarda su miniatura una sola vez por sesión.

Leer el original en el navegador requiere CORS en el bucket. La configuración vive en
`storage.cors.json` y NO la gestiona `firebase deploy`; se aplica aparte (API JSON de
Storage o `gsutil cors set`). Sin ella, la lectura cross-origin del original falla y la
miniatura no se puede generar en el navegador.

La selección y la vista previa son locales hasta pulsar Guardar. PNG, JPEG y WebP,
no vacíos, máximo 5 MiB por imagen; SVG no se acepta. El formulario permite cambiar y
quitar cada imagen, bloquea controles mientras guarda/sube y conserva los textos.
Las referencias quedan en el documento del canal para futuros pasos de diseño; no se
implementó generación ni ejecución de módulos.

## Estado sin bucket

La subida requiere opt-in explícito. Sin él no se llama a Storage: Firestore guarda
solo metadatos, ruta prevista y `storage-unavailable`. El aviso aclara que NO se ha
almacenado el archivo. Las vistas previas usan object URLs que se liberan al cambiar
la imagen o salir. No se guardan blobs, base64 ni archivos dentro de Firestore.
Al volver a editar se informa que hay que seleccionar de nuevo el archivo original.
Quitar una imagen elimina su referencia al guardar; no borra objetos históricos de Storage.

## Qué falta para una subida real

Arturo debe aprobar región y facturación y crear/activar el bucket de Storage del
proyecto `ttchop3`. No se hizo ninguna de esas operaciones en esta entrega.

Una vez aprovisionado, configurar fuera del repo:

- `VITE_FIREBASE_STORAGE_BUCKET`: nombre exacto del bucket de `ttchop3`.
- `VITE_FIREBASE_STORAGE_ENABLED=true`: habilita el adaptador de subida.

Verificar/aplicar las reglas de Storage por propietario al bucket como parte de su
configuración, con autorización separada. El archivo `storage.rules` ya existía con
reglas por propietario; esta entrega NO lo modificó ni lo desplegó. No se debe abrir
el bucket al público para resolver errores de permisos. Reconstruir y desplegar Hosting
para incorporar la configuración Vite. No hace falta cambiar código de la interfaz.
Después, seleccionar otra vez los archivos pendientes y guardar. Verificar la subida
real, permisos entre usuarios y persistencia de las imágenes antes de dar Storage por listo.

El adaptador usa Firebase Storage resumable, limita la espera de cada subida a 30 s
y registra los fallos sin impedir el uso de los campos de texto. Si la escritura final
a Firestore falla después de subir, el archivo puede quedar huérfano: el formulario
muestra el error de guardado y no declara el archivo listo en el canal.

## Verificación

- `npm test`: validación, referencias sin bytes, transición ready/error con adaptador
  de prueba, preservación de referencias existentes y configuración sin bucket.
- `npm run test:rules`: aislamiento Firestore con proyecto demo local, sin desplegar reglas.
- `npm run test:live`: cuentas y canales desechables, validación de archivos, cuatro vistas
  previas decodificadas, cambiar/quitar, lectura exacta de referencias y estado desde
  Firestore, borrado persistente, textos anteriores y regresión completa de jerarquía,
  menús, pipeline, badge e inicial. No utiliza datos de Arturo ni ejecuta generación.
- Capturas en vps-projects: `/root/.cache/ttchop3-identity/`, incluyendo las dimensiones
  375×667, 390×844 y 1440×900. Las `identity-*` son de página completa, `preview-*`
  y `form-top-*` tienen el tamaño exacto de viewport.

La prueba previa de infraestructura afirmaba que el archivo Storage estaba cerrado en
su totalidad, aunque sus reglas existentes ya permitían acceso por propietario. Se
actualizó la aserción a la política existente; no se cambió la política ni se desplegó.
La subida real a Firebase sigue sin verificarse: no existe bucket autorizado.
