# ttchop3

Webapp de registro de contenido para TikTok Shop. React 19 + Vite + Firebase 12.
Sitio: https://ttchop3.web.app

## Estado

- Fase 1 terminada: registro y login por correo/contraseña, persistencia local de sesión,
  protección de todas las rutas SPA, correo visible, logout y panel de 17 módulos.
- Fase 2 implementada en su núcleo: usuarios, canales con identidad visual, referencias
  con tags, publicaciones y sus módulos, creación/edición/baja/duplicado, historial de
  guardados y reglas por propietario. No se declara cerrada la fase completa: falta la
  subida de portadas y la aceptación con contenido real de Arturo.
- Productos por canal: la sección `Products` (antes `SOON`) guarda los productos de
  TikTok Shop, la lista de **productos top** (marcar, ordenar y rotar el foco) y las
  **ideas de videos** de cada producto. Ver `docs/products.md`. La extensión de Chrome
  del repo (`extension/`) importa el producto desde su página y elige el canal destino.
- Tareas: la sección `Tasks` (antes `SOON`) es una lista de pendientes que Arturo marca a
  mano —título, cuándo toca (mañana / tarde / noche) y el estado del día con su fecha—. Ya no
  es un `SOON` en ningún nivel: funciona en el canal y, en el dashboard, reúne las listas de
  todos los canales en una **lista compacta agrupada por momento** —un renglón por tarea, el canal
  como prefijo, las hechas tachadas y atenuadas— **arriba de `Analytics`**, marcando y moviendo de
  momento contra la misma fuente. Cada tarea vuelve a estar pendiente al día siguiente. Ver
  `docs/tasks.md`. No
  genera, edita ni publica nada.
- Inglés por defecto; selector persistente de español y japonés en toda la interfaz nueva.
- No genera, descarga, edita ni publica media; solo registra metadatos y trabajo existente.
  No integra Kalodata ni llama servicios de generación. Los videos permanecen en el NAS.

## Desarrollo y pruebas

Node >=22.12, npm y configuración local de Firebase. Nunca imprimir, copiar ni versionar
el `.env` real; Vite lo lee al construir. Solo se versiona `.env.example` sin valores reales.
El inicializador rechaza cualquier projectId distinto de `ttchop3`.

```sh
npm ci
npm run dev
npm test
npm run build
npm run format:check
```

La extensión de Chrome vive en `extension/` (Manifest V3, sin build step). Su
`firebase-config.js` se regenera desde el `.env` local con `npm run extension:config`, que
no imprime el valor; ver `extension/README.md`.

Reglas: requiere Firebase CLI y Java 21. Usa exclusivamente un proyecto demo sin recursos
reales. La prueba de reglas se omite en `npm test` y se ejecuta con el comando separado:

```sh
npm run test:rules
```

Navegador real contra el sitio desplegado (crea y elimina cuentas y metadatos desechables):

```sh
npx playwright install chromium
npm run test:live
```

La sección de productos, la de tareas y la extensión tienen además su propia prueba en vivo,
ejecutable sola: `node qa/products.mjs` (sección de productos a 375×667), `node qa/tasks.mjs`
(tareas del canal a 375×667, incluida una tarea marcada como hecha) y
`node qa/dashboard-tasks.mjs` (tareas del dashboard como lista compacta agrupada por momento,
arriba de `Analytics`, a 375×667), `node qa/tasks-compact.mjs` (mide el alto del bloque a 375×667
con doce tareas (3 de mañana, 6 de tarde, 3 de noche) en los tres momentos) y
`node qa/extension.mjs` (carga la extensión descomprimida en un Chromium real, entra
por el popup y guarda un producto).

`qa/live.mjs` mantiene contraseñas y tokens solo en memoria; no guarda sesiones ni traces.
Las capturas de escritorio/móvil se escriben fuera del repo en `/root/.cache/ttchop3-*-qa.png`
en el servidor de trabajo. `QA_PHASE=1` limita la prueba a Auth; `QA_URL` permite probar otro
origen del mismo proyecto. No ejecutar contra datos reales: las pruebas usan cuentas
exclusivas `ttchop3-qa-<uuid>@example.com`.

## Esquema y acciones

```text
users/{uid}
  channels/{channelId}                    name, platform, imageTextMode, identity {assets {logo, colors, style, typography}}
    references/{referenceId}              url, platform, tags[]
    tasks/{taskId}                        title, slot (morning|afternoon|evening|''), lastDoneAt, createdAt, updatedAt
    products/{productId}                  url, productId, name, price, image, savedAt, savedBy, top, topOrder, ideas[]
    publications/{publicationId}          schemaVersion=1, datos generales y modules['1'..'17']
      revisions/{revisionId}              snapshot, actorUid, savedAt
```

La plataforma se hereda de la ruta del canal, sin duplicarla en cada publicación. Solo
TikTok es el valor por defecto para canales nuevos; el formulario de alta e identidad
permite elegir TikTok, YouTube o Instagram. Las referencias también permiten esas plataformas.
Los datos de módulos son mapas extensibles; las listas complejas se editan como JSON con
plantillas. Los parámetros detallados de 1–8 siguen el plan; 9–17 tienen únicamente los
metadatos mínimos de entrada/salida que ya están definidos, sin inventar sus parámetros.

Todos los módulos se pueden abrir para aportar inputs y guardar borradores. Completar
exige input y producto; omitir un opcional exige su producto aportado. 3, 8, 13 y 16 no
se pueden omitir. El panel muestra los faltantes. Un proyecto vacío puede crearse con
nombre y defaults sin completar el módulo 3. El módulo 17 espera datos de la futura
extensión; no se añadió captura manual de métricas.

El módulo 15 (`Title and description`) guarda `title` y `description` del post. La forma
sigue al tipo del contenido (`modules['3'].data.type`): un video pide solo el título con
hashtags; un carrusel añade la descripción larga con hashtags. Se llena a mano con el
formulario o por el agente vía `updateModule`, igual que los demás módulos.

Cada guardado de publicación y su snapshot se escriben atómicamente. La edición comprueba
la revisión anterior para rechazar conflictos; un cambio remoto no descarta silenciosamente
el formulario. El historial es un registro de trabajo para su propietario, no un registro
legal inalterable: el propietario puede borrar sus propios proyectos y revisiones.

`src/lib/actions.js` exporta `createActions(persist)` para UI y agentes. Ofrece crear,
actualizar un módulo y duplicar, sin ejecutar el pipeline. El adaptador web está en
`src/lib/data.js`; el adaptador externo autenticado está en `scripts/project-action.mjs`.
El externo usa Firebase REST con el ID token del usuario y las MISMAS reglas, nunca Admin.
Recibe una petición JSON por stdin y `TTCHOP3_UID`/`TTCHOP3_ID_TOKEN` en el entorno del
proceso (inyectarlos de forma segura, nunca en chat, logs, argumentos ni archivos del repo).
No lee `.env`. Ejemplo de petición sin credenciales:

```json
{"action":"createPublication","channelId":"CHANNEL_ID","name":"Nueva idea"}
```

Ejecutar `node scripts/project-action.mjs` con esa petición por stdin. También admite
`updateModule` (`publicationId`, `module`, `data`, `status`, `meta`) y
`duplicatePublication` (`publicationId`, `suffix` opcional). Comprueba lectura posterior
de la publicación y su revisión antes de devolver `verified:true`. `meta` solo admite
notas, URL de portada y estado de trabajo; no permite inyectar métricas/publicación.
Los ID tokens son temporales; obtenerlos/refrescarlos corresponde al cliente autenticado.

Duplicar copia parámetros, producto, scripts/versiones, desmenuzado, mapas y rutas, no
archivos. Cambia nombre y fechas del proyecto; borra métricas, costos y datos/estado de
publicación de módulos 16/17. No arrastra el historial del proyecto de origen.

## Seguridad y despliegue

Firestore permite únicamente al usuario autenticado leer y escribir su árbol `users/{uid}`.
Valida también plataformas, nombres y estructura/estados de los 17 módulos y, en `products/`
y `tasks/`, el documento completo (el producto y la tarea respectivamente); las rutas no
reconocidas se deniegan. Las reglas no
sustituyen la validación semántica de los módulos, que comparten la UI y las acciones. No hay
roles ni acceso compartido.

Storage ya está habilitado. La identidad visual se define con cuatro imágenes (logo,
colores, estilo, tipografías), sin campos de texto visual. Las referencias subidas se
conservan al cambiar nombre o plataforma. El panel muestra las imágenes guardadas.
Los valores antiguos de colores/tipografías se ignoran al leer; al siguiente guardado
del canal se reemplaza la identidad por `assets`, eliminando los textos obsoletos sin
modificar archivos. El logo antiguo conserva su fallback hasta ese guardado.
La portada sigue por URL/ruta. Esta entrega no cambia infraestructura ni reglas.

El canal guarda además `imageTextMode` (quién pone el texto del slide: la IA en la imagen
completa, o solo el fondo y el texto se agrega en el post), ajustable por contenido con la
misma regla de herencia que `referenceClosenessPercent`. Las imágenes de la identidad del
canal se muestran en el módulo 12 como la entrada de cada generación. Ver `docs/image-generation.md`.

Solo desplegar con autorización, anunciando componentes y fijando el proyecto:

```sh
npm run build
firebase deploy --project ttchop3 --only hosting --non-interactive
```

Cuando la entrega toca `firestore.rules` (por ejemplo, las subcolecciones `products/` y
`tasks/`), el
despliegue va en el mismo paso para no dejar hosting y reglas desincronizados:
`firebase deploy --project ttchop3 --only hosting,firestore:rules --non-interactive`.

## Verificación y pendientes

Ver `docs/phase-1-2.md` para evidencia, decisiones provisionales y pendientes de aceptación.
