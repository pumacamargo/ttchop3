# Interfaz responsive: reutilización del estilo de ttchop2

## Alcance y procedencia

Se reutiliza directamente la capa de presentación de `webapp2`, no su lógica.
`src/ttchop2-style.css` contiene los tokens originales de `webapp2/src/index.css`
y sus reglas de scrollbar, glass cards, menú lateral, badges, formularios y botones.
Se preservan los valores originales; Prettier normaliza únicamente el formato.
El isotipo cian/magenta de `webapp2/public/logo/logo-mark.png` se reutiliza como
`public/logo-mark.png`, acompañado de un wordmark ttchop3 con degradado.
No se modificó webapp2 ni sus recursos Firebase. No se leyó ni imprimió `.env`.

`src/styles.css` adapta ese sistema al layout propio de ttchop3:

- Sidebar persistente desde 640 px, scroll independiente y cuenta/logout al fondo.
- Drawer móvil de 280 px, backdrop, cierre con Escape y restauración/retención del
  foco. El contenido de fondo queda `inert` mientras está abierto.
- Los 16 módulos tienen iconos de línea Lucide. El activo conserva barra cian y
  superficie violeta con degradado. Módulos 9–16 llevan badge de solo metadatos;
  eso no significa generación habilitada.
- Biblioteca de tarjetas con portada grande, título, fecha, estado, progreso y
  selección accesible mediante `aria-pressed`. Fallback si la imagen falla.
- Publicaciones antes de referencias/administración; dos columnas de portadas en
  móvil y columnas fluidas en escritorio, sin simular un teléfono en el centro.
- Controles táctiles >=44 px, foco visible, movimiento reducido y aviso de guardado
  temporal para que no tape permanentemente el contenido.

La autenticación, las operaciones de datos y el modelo de módulos siguen siendo
los de ttchop3. No se copian páginas, servicios ni llamadas Firebase de ttchop2.

## Verificación real

Sobre el build local servido en `http://127.0.0.1:4173` en vps-projects:

- `npm test`: 22 aprobadas, 0 fallos, 1 prueba de emulador omitida por diseño.
- `npm run build`: correcto, 2238 módulos transformados.
- `npm run format:check` y `git diff --check`: correctos.
- `QA_URL=http://127.0.0.1:4173 QA_EVIDENCE_DIR=/root/.cache/ttchop3-style-reuse npm run test:live`:
  correcto. Registro/login/logout/persistencia, tres idiomas, aislamiento por
  propietario, referencias, publicaciones, edición, validación, duplicación,
  acciones externas y conflictos de edición.
- Login y workspace en 360×800, 390×844, 667×375, 844×390, 768×1024, 1024×768,
  1440×900 y 1920×1080. Sin overflow horizontal; controles visibles y >=44 px;
  acceso al módulo 16 y regreso al 3 con edición de texto.
- Galería en 1440×1000, 390×844 y 844×390 con tres publicaciones QA realmente
  persistidas y portadas cargadas. Se comprueban tokens originales en estilos
  computados, 16 iconos, 8 badges, selección activa, logo cargado y cierre/foco
  del drawer. Capturas revisadas visualmente, incluyendo comparación móvil.
- Se verificó la eliminación de cuentas y metadatos desechables al terminar.
  No se llamaron servicios de generación ni se gastaron créditos.

## Evidencia y límites

Capturas originales del build: vps-projects `/root/.cache/ttchop3-style-reuse/`.
Copia y comparativas: vps-tools `/root/ttchop3-style-evidence/`:

- `comparativa-movil-menu.png`: referencia de Arturo vs. drawer del build local.
  La referencia se recorta para excluir la barra del navegador, sin reconstruir UI.
- `comparativa-escritorio-login.png` y `comparativa-movil-login.png`: login público
  de ttchop2 en vivo vs. login del build local de ttchop3.
- `ttchop3-desktop-content.png`, `ttchop3-mobile-content.png`,
  `ttchop3-mobile-menu.png`, `ttchop3-landscape-content.png`.
- `ttchop3-style-build.tar.gz`: build comprobado, sin archivos `.env`.

Se visitó `https://ttchop2.web.app`, pero el navegador no tiene sesión ni login
almacenado. El vault devolvió `prompt_unavailable` en esta ejecución sin usuario
interactivo. No se crearon cuentas ni se accedió a datos de ese proyecto. Por tanto,
queda pendiente navegar su interior y comparar menú/tarjetas autenticados en vivo
sobre escritorio; no se presenta el login como equivalente a esa aceptación.

No se desplegó este rediseño: la autorización explícita de Hosting no pudo
recogerse en esta ejecución (`clarify: undelivered`). La URL pública
`https://ttchop3.web.app` sigue con la versión anterior hasta autorizar exclusivamente
`firebase deploy --project ttchop3 --only hosting --non-interactive`.
No se necesitan cambios de reglas, Storage ni otros proyectos.

Siguen vigentes los pendientes funcionales de `docs/phase-1-2.md` y la aceptación
con contenido real de Arturo. Este trabajo no los declara resueltos.
