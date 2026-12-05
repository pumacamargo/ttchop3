# Menús laterales por nivel y limpieza de la página de canal

Cada nivel del workspace tiene ahora su propio menú lateral y su propia pantalla; ya no se
repiten tarjetas en la página de canal.

## Menús

- Dashboard: `Dashboard · Tasks (SOON) · Analytics · Settings (SOON)`.
- Canal: `Overview · Publications · Reference accounts · Visual identity · Products (SOON) ·
Tasks (SOON) · Settings (SOON)`. `Visual identity` conserva el formulario de identidad y
  `Reference accounts` abre su propia pantalla; `Overview`/`Publications` muestran la lista de
  publicaciones y la fila de datos.
- Publicación (contenido): `Overview` más los 17 módulos. Se quitaron los accesos
  `Files`/`Notes`; los módulos no cambian.

## Página de canal (limpia)

Se quitaron, por redundantes con el menú: la tarjeta `Visual identity` con su botón Edit, la
tarjeta `Reference accounts` con su `<details>`, el desplegable de publicación y las tarjetas
`Products`/`Tasks (SOON)`. Se conservan el botón/formulario **New publication**, las tarjetas
de publicaciones (portada y `N/16`) y la fila de datos. El avatar del canal se movió a la
cabecera de la página para que la imagen de identidad siga visible; la subida, la vista en el
dashboard y el módulo 12 no cambian (`src/lib/identity*.js`, `image-generation.js` intactos).

## Verificación

- `npm test`, `npm run build` y `npm run format:check` correctos.
- `qa/live.mjs` completo (niveles, módulos, aislamiento, conflictos, duplicado) contra un
  preview local del build.
- `qa/channel-content.mjs` (con `QA_CONTENT_COMPACT=1`) y `qa/routing.mjs` correctos.
- `qa/dashboard.mjs`: el umbral del avatar móvil se ajustó a `y<150` porque la pastilla
  compacta de `New channel` en la cabecera (commit `7d091a4`) sube la tarjeta; no es un cambio
  de esta tarea.
- Capturas en vps-projects, fuera del repo: `/root/.cache/ttchop3-menus/` (menús en móvil y
  escritorio), `/root/.cache/ttchop3-hierarchy/` (tres niveles) y
  `/root/.cache/ttchop3-content-after/` (canal limpio).

## Pendientes fuera de esta tarea

Definir Tasks/Products/Settings y analíticas finales. Sin cambios de reglas, Storage,
Functions ni infraestructura.
