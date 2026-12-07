# Productos por canal: top, ideas y extensión de Chrome

La sección `Products` del canal dejó de ser un `SOON`: ahora guarda los productos de TikTok Shop,
la **lista de productos top** en la que el usuario se enfoca y las **ideas de videos** de cada
producto. Los productos viven **en el canal**, no en una colección global.

## Dirección y pantalla

| Dirección | Pantalla |
| --- | --- |
| `/channel/<id>/products` | Sección `Products` del canal (antes `SOON`) |

El menú del canal ya listaba `Products`; ahora abre su propia pantalla, igual que
`Reference accounts` e `Identity`. La sección se ve bien a 375×667: una columna, filas que
envuelven, campos a todo el ancho y áreas tocables de 44 px.

## Forma del documento

```
users/{uid}/channels/{cid}/products/{pid}
  { url, productId, name, price, image, savedAt, savedBy,
    top: false, topOrder: 0, ideas: [ { text, at } ] }
```

- `productId` — id numérico derivado de `/pdp/{id}`, `/product/{id}` o `?product_id=`.
- `savedAt` — ISO; `savedBy` — el correo del usuario que guardó el producto.
- `top` / `topOrder` — la lista de foco. `topOrder` se renumera `0..n-1` sobre los marcados;
  los no marcados quedan en `0`.
- `ideas` — notas con su fecha. No llevan id propio: la lista solo tiene `{ text, at }`, así que
  la UI direcciona cada idea por su **posición**.

La forma es un contrato compartido por tres lugares, y los tres se mantienen iguales:

| Lugar | Archivo |
| --- | --- |
| La app (y su UI) | `src/lib/products.js` |
| La extensión de Chrome | `extension/product-doc.js` |
| Las reglas | `firestore.rules` (`match /products/{pid}`) |

`tests/products.test.js` compara las dos implementaciones de JavaScript campo por campo (y la
tabla de `parseProductId`), para que una importación y un alta manual produzcan el mismo
documento.

## Qué se puede hacer en la sección

- **Agregar un producto a mano** pegando la URL del producto (nombre, precio e imagen
  opcionales). Es el camino de prueba y el respaldo de la extensión.
- **Marcar/desmarcar top**, **subir/bajar** un producto del top y **rotar el foco**: rotar manda
  el primero al final para que el siguiente tome el foco, sin borrar nada.
- **Ideas por producto**: escribir una idea (se guarda con su fecha), listarla, editarla y
  borrarla.
- **Eliminar** un producto del canal.

Cada escritura pasa por `src/lib/data.js` (`save`/`remove`) y por los helpers de
`src/lib/products.js`, así que la forma del documento cuadra con lo que valida `firestore.rules`.
`save` **no** agrega `updatedAt` a los productos: el documento conserva exactamente los diez
campos (su marca de tiempo es `savedAt`).

Las listas se escriben completas: al marcar, ordenar o rotar solo se reescriben los productos cuyo
`top`/`topOrder` cambió (no se toca ningún otro documento). Editar una idea reescribe **el
producto entero** partiendo del documento guardado, para no perder su url, precio, imagen ni su
marca de top.

## Nombres largos y espacio en móvil

Los nombres de TikTok Shop son texto de búsqueda, no un titular: el de la base de ttchop
(`XREAL xbx a01+ … ROG対応`) mide **128 caracteres**. La lista de top y las tarjetas muestran un
titular recortado y **nunca pierden el nombre completo**.

- `shortTitle(name, max = titleLimit)` en `src/lib/products.js` recorta a `titleLimit = 60`
  caracteres. El corte cae en el último separador dentro del presupuesto (`、`, `。`, `，`, `／`,
  `,`, espacio, `（`, `）`, `「`, `」`, `・`, `-`…), para no partir una palabra japonesa por la
  mitad; si el nombre es un solo token sin separadores se aplica el límite duro. La elipsis es `…`.
- Sobre ese recorte, CSS limita el titular a **dos líneas** (`-webkit-line-clamp: 2` con
  `overflow-wrap: anywhere`), que es lo que de verdad decide el tamaño a 375 px: sesenta
  caracteres de japonés no caben en dos líneas, así que el presupuesto de caracteres es el techo
  del DOM y las dos líneas, el del dibujo.
- **El nombre completo no se pierde**: el titular lleva `title` (tooltip en escritorio) y, cuando
  está recortado, *es* un botón de 44 px: al tocarlo se despliega el nombre entero y se cierra con
  otro toque (`aria-expanded`, `aria-label` con «Ver nombre completo» / «Show full name» /
  「商品名をすべて表示」). El texto ayuda de la sección lo dice en los tres idiomas.

Decisiones tomadas aquí (no venían en el pedido):

| Decisión | Por qué |
| --- | --- |
| Dos líneas en la lista de top y en las tarjetas (en vez de una sola línea con elipsis) | El nombre completo queda a un toque y dos líneas se leen mejor que una; el alto extra no desborda ni empuja los controles |
| Botón de 44 px para desplegar | Es la medida de todos los controles táctiles del repo; el titular desplegado no necesita un icono extra |
| Recorte en el DOM **y** `line-clamp` en CSS | El recorte es verificable en `npm test` y el `line-clamp` garantiza las dos líneas aunque el dominio (japonés) cambie |

Medido en vivo a 375×667 con el nombre de 128 caracteres: alto del titular ≤ 56 px (dos líneas),
botones de acción dentro del ancho, `documentElement.scrollWidth <= innerWidth` y, al desplegar,
el nombre completo sin desbordes.

## Extensión de Chrome

Ver `extension/README.md`. Resumen:

- Manifest V3 sin build step; se carga como “descomprimida”.
- El usuario escribe correo y contraseña **en el popup**; la extensión hace
  `accounts:signInWithPassword` contra Firebase Auth y guarda **solo** el `idToken` y el
  `refreshToken` en `chrome.storage.local` (la contraseña nunca se guarda). El `idToken` se
  refresca solo antes de la hora.
- En la página del producto de TikTok Shop aparece el botón **“+ Guardar en TTChop3”**; al
  pulsarlo se abre el selector **“Guardar en el canal…”** con los canales del usuario
  autenticado. Nunca hay canal preseleccionado ni se recuerda el último: el botón de
  guardar sigue deshabilitado hasta que elijas uno. Cancelar no guarda nada.
- El producto se escribe en `users/{uid}/channels/{cid}/products/{pid}` con la misma sesión y las
  mismas reglas que la webapp: no hay credenciales de administrador.
- Volver a importar el mismo producto al mismo canal **actualiza** nombre/precio/imagen y
  **conserva** `top`, `topOrder` e `ideas`.
- `firebase-config.js` lleva solo la apiKey web (pública por diseño, igual que en el bundle de la
  app) y se regenera con `npm run extension:config` desde el `.env`. No se versiona ninguna otra
  credencial.

## Reglas y despliegue

`firestore.rules` gana `match /products/{pid}` dentro de `channels`: solo el propietario lee y
borra, y toda escritura exige el documento completo (url http(s), nombre no vacío, `savedAt`,
`savedBy`, `top` booleano, `topOrder` entero, `ideas` lista) y que el canal exista.

El despliegue va en un solo paso, para no dejar el hosting y las reglas desincronizados:

```sh
npm run build
firebase deploy --project ttchop3 --only hosting,firestore:rules --non-interactive
```

## Pruebas y evidencia

| Comando | Qué comprueba |
| --- | --- |
| `npm test` | `tests/products.test.js`: la forma del documento, las ideas, el top, el recorte de nombres largos (`shortTitle`) y la coincidencia app/extensión |
| `npm run test:rules` | Emulador: la regla de `products/` acepta el documento completo y rechaza lo incompleto, y aísla a otros usuarios |
| `node qa/products.mjs` | En vivo contra el hosting: alta (dos productos y uno con un nombre japonés de 128 caracteres), top (marcar/ordenar/rotar), orden persistido tras recargar, ideas (escribir/editar/borrar), titular recortado de dos líneas y desplegable, y 375×667 sin desbordes (más una captura a 1280×578) |
| `node qa/extension.mjs` | En vivo: la extensión se carga descomprimida, el popup inicia sesión (sin guardar la contraseña), lee los canales, guarda el producto con los diez campos, reimporta conservando top/ideas y el content script guarda desde la página |
| `npm run test:live` | La regresión completa del workspace, que incluye `verifyProducts` |

Las capturas de `node qa/products.mjs` quedan fuera del repo, en
`/root/.cache/ttchop3-products/` (en vps-projects): `products-375x667.png` y
`products-ideas-375x667.png`, más las del nombre largo `products-long-title-375x667.png` (lista de
top), `products-long-title-card-375x667.png` (tarjeta), `products-long-title-expanded-375x667.png`
(desplegado) y `products-long-title-1280x578.png` (escritorio).
