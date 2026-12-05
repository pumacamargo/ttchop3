# Dashboard compacto: prioridad al móvil

Regla de Arturo: móvil primero; si compite con comodidad de escritorio, gana el celular.
Escritorio debe seguir funcionando bien.

## Alcance

Solo layout del dashboard por debajo de 640px. Sin cambios en los tokens ni en
`src/ttchop2-style.css`, datos, reglas o funciones. Título de 24px, texto introductorio
y descripción de canales ocultos en móvil (conservados en escritorio), padding de 12px,
avatares de 60px y tarjetas de 96px en una fila con scroll horizontal. Nombre debajo
en hasta dos líneas, badge en la esquina y fallback de inicial existentes.
Las vistas de canal/contenido y el pipeline conservan su estructura.

## Evidencia medida en Hosting

Origen: https://ttchop3.web.app. Coordenadas CSS mediante getBoundingClientRect(),
con scroll inicial cero, fuentes cargadas y drawer cerrado.

| Viewport | Primer avatar y | Avatar | Fin de canales y | Inicio analíticas y |
| --- | ---: | --- | ---: | ---: |
| 390×844 | 175.984375 | 60×60 | 362.765625 | 374.765625 |
| 360×640 | 175.984375 | 60×60 | 362.765625 | 374.765625 |
| 1440×900 | 299.03125 | 96×96 | 577.8125 | 597.8125 |
| 1280×578 | 299.03125 | 96×96 | 577.8125 | 597.8125 |

Ambos móviles muestran canales completos y el encabezado de analíticas sin bajar.
En escritorio bajo las analíticas requieren scroll, igual que antes; menú y cuenta
siguen accesibles. Sin overflow horizontal de página en las cuatro dimensiones.

Capturas y JSON en vps-projects: `/root/.cache/ttchop3-compact-hosting/`.
Copia en vps-tools: `/root/ttchop3-mobile-evidence/hosting/`.
Archivos: `compact-390x844.png`, `compact-360x640.png`, `compact-1440x900.png`,
`compact-1280x578.png`, `compact-horizontal-360x640.png`, `compact.json`.

## Pruebas

- `npm test`: 23 pass, 0 fail, 1 omitida (emulador de reglas, no modificado).
- Build, formato y diff sin errores.
- Suite live completa aprobada en preview y después de desplegar solo Hosting.
- Tres niveles y sus menús en 1440×900, 1280×578, 390×844, 360×640, 360×800 y 667×375.
- `qa/dashboard.mjs`: asserts de y<180, 60px, sección completa e inicio de analíticas.
  Seis tarjetas DOM temporales prueban fila horizontal, nombres largos y scroll por foco
  de teclado sin crear datos extra. Las capturas normales usan un canal QA real desechable.
- Suite existente conserva Auth, aislamiento, edición, duplicado, conflictos, idiomas,
  acciones externas y limpieza verificada de datos/cuentas QA.
- Se esperó el cierre del drawer entre viewports para no capturar transiciones.
  Un timeout transitorio de Auth durante preview pasó al repetir; la ejecución completa
  final de preview y la de Hosting pasaron sin errores JavaScript.

No se leyó/imprimió `.env`. Sin créditos de generación ni cambios en otros proyectos.
Analíticas siguen siendo el placeholder del plan, no métricas inventadas.
Pendiente únicamente la aceptación visual de Arturo en su teléfono.
