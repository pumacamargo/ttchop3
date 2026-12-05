# Media visible antes de los datos técnicos

La vista de contenido conserva el sistema `ttchop2-style.css`. Después del título
compacto aparece una fila de miniaturas de 80×100, con scroll horizontal en móvil.
El formulario de cualquier módulo queda debajo. No se usa portada, notas ni `path`
como sustituto de media: sin archivos válidos hay un estado vacío explícito.

## Contrato

`modules['2'].data.files` es un campo JSON editable con plantilla en `fields.js`:

```js
files: [{ url, name, kind: 'image' | 'video', width, height, bytes }]
```

`url` contiene la URL de descarga de Storage; dimensiones y bytes son números.
`path` sigue funcionando para los registros anteriores. Un archivo válido también
cuenta como output del módulo 2 y referencia para los siguientes módulos.
No se cambia schemaVersion ni se migran publicaciones automáticamente.

`publicationMedia(modules)` reúne `data.files` de productores declarados en
`mediaProducers` (2, 5, 12, 13). La galería solo recibe `files` y `lang`, sin IDs de
módulo. No se agregaron parámetros aún no definidos a los editores 5/12/13; cuando
produzcan este mismo contrato podrán alimentar la galería sin modificarla.

El visor usa un dialog modal nativo, con foco, fondo inerte y bloqueo de scroll.
Cierra con botón, Escape o clic fuera de la media. El video abre con autoplay,
controles y playsInline; al cerrar se desmonta para detener reproducción. El
navegador conserva sus políticas de autoplay. Los errores muestran texto honesto.

## Verificación ejecutada

- `npm test`: 46 pasan, 1 prueba de reglas omitida por requerir emulador.
- Build, format:check y diff --check correctos. Vite conserva advertencia de chunk >500 kB.
- Suite `test:live` completa contra preview y contra Hosting desplegado: Auth,
  aislamiento, los tres niveles y menús, identidad con uploads reales, badge,
  inicial, módulos, JSON, duplicado, conflictos y layout responsive.
- `qa/routing.mjs` contra Hosting: 13 rutas recargadas en 4 viewports,
  historial, nueva pestaña, destino después de login y rutas inválidas/borradas.
- `qa/media.mjs`, integrado en test:live: guardado y lectura tras reload,
  miniaturas, scroll móvil, imagen grande, tres formas de cerrar y video con
  currentTime avanzando y controles. La captura espera terminar la transición
  del menú lateral después de cambiar de viewport.
- Solo deploy Hosting con proyecto explícito `ttchop3`. No reglas ni functions.

Las capturas de media son de cuentas/publicaciones QA desechables en Hosting real.
Para no modificar Totocha ni dejar archivos de prueba en Storage, los archivos de
media son fixtures explícitos: el logo existente y un patrón de video generado por
ffmpeg, servidos exclusivamente por interceptación Playwright de un dominio
`.invalid`. No representan slides reales ni una prueba de descarga desde Storage.
La app productiva no incluye fixtures ni imágenes de relleno.
La suite elimina los metadatos y cuenta QA y verifica la limpieza. El QA previo de
identidad conserva su limitación documentada: Storage rechaza borrar imágenes QA;
limpiarlas requiere autorización, sin cambiar reglas en esta tarea.

Repetir: `QA_MEDIA_DIR=/root/.cache/ttchop3-media-hosting npm run test:live`.
Requiere Chromium de Playwright y ffmpeg (el clip se genera fuera del repo).
El helper de sesión QA soporta localStorage e IndexedDB después del reload.

### Evidencia en vps-projects

Directorio `/root/.cache/ttchop3-media-hosting/`:
- `content-375x667.png`
- `content-390x844.png`
- `content-1440x900.png`
- `content-1280x578.png`
- `viewer-image-375x667.png`
- `viewer-video-playing-375x667.png`
- `empty-375x667.png`
- `measurements.json`

Medición en móvil: galería y=88 a 241.1875, formulario empieza y=429.
Escritorio: galería y=76.796875 a 237.984375, formulario empieza y=443.796875.
Sin overflow de página en los cuatro tamaños. Última ejecución: video avanza
0.3626 a 0.885 segundos en 500 ms de espera; captura con controles visibles.
Son mediciones de QA, no métricas de negocio.

Logs: `/root/.cache/ttchop3-media-hosting-live.log` y
`/root/.cache/ttchop3-media-routing.log`; evidencia de rutas en
`/root/.cache/ttchop3-media-routing/`.

## Pendiente

El supervisor migrará las URLs en notas de Totocha a `files`. Esta tarea no leyó,
editó, borró ni migró esa publicación. No se leyó ni imprimió `.env`; Vite consume
la configuración local durante el build. No APIs de generación ni créditos.
