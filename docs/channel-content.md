# Canal: contenido primero

Cambios limitados a layout/espacio de la vista canal. Se conserva el sistema
`ttchop2-style.css`, los tres niveles y el formulario/lógica de subida sin cambios.
Publicaciones en tarjetas compactas; vacío real cuando no existen publicaciones.
La identidad se resume con un logo de 48×48 y badge; sus cuatro imágenes detalladas
solo aparecen al abrir Identity. Estadísticas debajo del contenido y resumen.

## Evidencia

Medición con Playwright, fuentes cargadas, scroll en cero, cuenta QA desechable,
canal con cuatro imágenes realmente subidas. Antes y después contra Hosting real.
Coordenadas CSS en px; estas son mediciones de fixtures QA, no métricas de negocio.

| Viewport | Antes: crear | Antes: primera tarjeta | Después: crear | Después: primera tarjeta/vacío |
| --- | ---: | ---: | ---: | ---: |
| 375×667 | 1509 | 1666.5625 | 88 | 211.5625 |
| 360×640 | 1509 | 1666.5625 | 88 | 211.5625 |
| 390×844 | 1509 | 1666.5625 | 88 | 211.5625 |
| 1440×900 | 1474.40625 | 1575.1875 | 76.796875 | 177.578125 |
| 1280×578 | 1474.40625 | 1575.1875 | 76.796875 | 177.578125 |

Antes no había un estado vacío explícito de publicaciones: se mide el bloque
para crear/seleccionar publicación. Después sí existe, empieza en la misma Y
que la primera tarjeta. En móvil el formulario completo termina en y=203.5625.
Resumen de identidad después: 82 px de alto, logo 48×48, cero previews duplicados.

Capturas en vps-projects, fuera del repo:
- `/root/.cache/ttchop3-content-before/`
- `/root/.cache/ttchop3-content-after/`

En cada directorio: `empty-{ancho}x{alto}.png`, `populated-{ancho}x{alto}.png`,
`measurements.json`; cinco tamaños de la tabla. Detalle de identidad:
`/root/.cache/ttchop3-identity-social/form-tiktok-375x667.png`.

Repetir: `QA_CONTENT_COMPACT=1 QA_CONTENT_DIR=/root/.cache/ttchop3-content-after node qa/channel-content.mjs`.
La prueba crea desde 375×667, comprueba guardado/lectura de la tarjeta y entrada
al pipeline de 17 módulos. Verifica imágenes subidas tras reload, badges de tres
plataformas, idiomas y ausencia de overflow en los cinco tamaños.

Validado: `npm test` (28 pasan, 1 requiere emulador y se omite), build,
format:check, diff --check; suite `test:live` completa contra preview del build,
incluidos tres niveles/menús, módulos, aislamiento, conflictos y duplicado.
Prueba específica contra Hosting después del despliegue. Solo se desplegó Hosting
con `--project ttchop3 --only hosting`; no reglas ni funciones.

Pendientes ajenos al layout: warning de Vite por chunk >500 kB. Las reglas actuales
de Storage rechazan DELETE de imágenes QA (403): cuentas y documentos desechables
se eliminaron, pero sus archivos de prueba requieren limpieza autorizada. No se
cambiaron reglas ni infraestructura para eludirlo. Sin APIs de generación/créditos;
`.env` no leído ni impreso por el agente, únicamente consumido por Vite al construir.
