# Toggles de módulos y página de publicación

La página de publicación dejó de mostrar un solo módulo seleccionado. Ahora el menú lateral
tiene un **toggle visual por módulo** y la página renderiza **todos los módulos encendidos**, en
orden, con el **Overview al final**.

## Menú lateral

- Cada uno de los 17 módulos lleva un **checkbox/switch en el título** (`input[type=checkbox]`
  dentro de `.module-toggle`, con su etiqueta accesible `N. Nombre`).
- El toggle es **solo visual**: no guarda, no borra, no cambia el estado real del módulo y **no
  toca Firestore**. Se recuerda en `localStorage` por publicación
  (`ttchop3:content-modules:<publicationId>`), vía `src/lib/module-toggles.js`.
- **Arrancan todos apagados.** El `Overview` sigue en el menú (ancla de la página).
- Tocar el **nombre** de un módulo baja (scroll) a su sección. Si está apagado, no pasa nada.
- `Optional/Required · Draft/Complete` y `Missing inputs` no cambian.

## Página de publicación

1. **Media** (la galería) arriba, igual que antes.
2. Los **módulos con el toggle prendido**, todos seguidos, en orden 1..17 (si solo hay uno, solo
   se ve ese; si están los 17, se ven los 17).
3. **Overview al final**, con su Duplicate / Delete.

Cada módulo tiene dos vistas:

- **Default**: una lista corta con lo esencial (ver abajo).
- **Avanzada**: todo lo técnico dentro de `<details class="module-advanced">`, **colapsado por
  defecto**. Contiene el editor real del módulo (campos, parámetros, avisos, guardado).

### Vista default por módulo

| # | Módulo | Vista default |
|---|--------|---------------|
| 1 | Buscar media | lista de urls/links propuestos |
| 2 | Descargar media | miniaturas de la media descargada (videos como GIF) |
| 3 | Organizar media | media type, resolution, language |
| 4 | Desmenuzar media | miniaturas por shot + párrafo del script |
| 5 | Grabar / registrar media | miniaturas por shot |
| 6 | Definir producto | miniatura del producto |
| 7 | Relacionar grabaciones | miniaturas de las relaciones, lado a lado |
| 8 | Crear script / concepto | párrafo del script |
| 9 | Voice over | reproductor de audio |
| 10 | Música | reproductor de audio |
| 11 | Overlays | miniaturas |
| 12 | Imágenes | miniaturas |
| 13 | Crear media | miniatura de video + comando ffmpeg (texto, envuelto, sin recortes) |
| 14 | Crear post | miniatura de video |
| 15 | Título y descripción | texto de título y/o descripción |
| 16 | Estado y URL | estado y URL en texto |
| 17 | Auditar resultados | parámetros rápidos (módulos completos, estado, URL) |

### Regla de la media

Toda la media va en **miniaturas**; los **videos** como **GIF**: un
`<video muted loop playsInline preload="metadata">` a tamaño miniatura que solo se reproduce
cuando entra en viewport (`IntersectionObserver`) y se pausa al salir. Al darle **click** se abre
el **mismo visor/zoom** del módulo 12 (`MediaViewer`). No hay pipeline nuevo de GIF/WebP.

## Archivos

- `src/lib/module-toggles.js`: lectura/escritura de toggles en `localStorage` (puro, testeado).
- `src/lib/module-content.js`: resumen de cada módulo para la vista default (puro, testeado).
- `src/components/ModuleSection.jsx`: cabecera + vista default + `<details>` avanzado.
- `src/components/ModuleMedia.jsx`: miniaturas con video-as-GIF y zoom.
- `src/components/media-viewer.jsx`: visor compartido (galería y módulos).
- `src/components/module-view.css`: estilos de las secciones y miniaturas.
- `src/pages/Workspace.jsx`: menú con toggles, render de módulos encendidos, Overview al final.
- `src/navigation.css`: estilos del toggle y orden de las tarjetas.

## Verificación

- `npm test` (incluye `tests/module-toggles.test.js` y `tests/module-content.test.js`),
  `npm run build` y `npm run format:check` correctos.
- `qa/live.mjs` completo, más `qa/content-modules.mjs` (nuevo), `qa/routing.mjs`,
  `qa/channel-content.mjs`, `qa/image-generation-live.mjs` y `qa/model-preference-live.mjs`.
- `qa/session.mjs` expone `focusModule(page, n)`: enciende exactamente un módulo, abre su editor
  avanzado y devuelve la sección, para que los QA sigan teniendo un único editor en pantalla.
- Capturas del rediseño (móvil y escritorio) en
  `/root/.cache/ttchop3-content-modules/`: menú con toggles, un módulo, varios módulos y la
  vista avanzada colapsada/abierta.
- Sin cambios en `src/lib/identity*.js`, `image-generation.js`, la numeración de módulos ni el
  flujo de crear/seleccionar/entrar/volver. Sin cambios de reglas, Storage ni Functions.
