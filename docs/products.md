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
| `npm test` | `tests/products.test.js`: la forma del documento, las ideas, el top y la coincidencia app/extensión |
| `npm run test:rules` | Emulador: la regla de `products/` acepta el documento completo y rechaza lo incompleto, y aísla a otros usuarios |
| `node qa/products.mjs` | En vivo contra el hosting: alta, top (marcar/ordenar/rotar), orden persistido tras recargar, ideas (escribir/editar/borrar) y 375×667 sin desbordes |
| `node qa/extension.mjs` | En vivo: la extensión se carga descomprimida, el popup inicia sesión (sin guardar la contraseña), lee los canales, guarda el producto con los diez campos, reimporta conservando top/ideas y el content script guarda desde la página |
| `npm run test:live` | La regresión completa del workspace, que incluye `verifyProducts` |

Las capturas de `node qa/products.mjs` quedan fuera del repo, en
`/root/.cache/ttchop3-products/products-375x667.png` y
`/root/.cache/ttchop3-products/products-ideas-375x667.png` (en vps-projects).
