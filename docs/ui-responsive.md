# Interfaz responsive y estilo visual

## Alcance

Solo presentación de ttchop3. Se revisaron §3 y §4 de
`/root/cacho/operations/ttchop3-plan.md`, el README del proyecto y la referencia
visual de `webapp2`. No se copió código de ttchop2, ni se cambió la capa de datos,
el modelo de módulos, la autenticación o las reglas de Firebase.

## Decisiones

- Desde 640 px: módulos a la izquierda y contenido a la derecha. El panel tiene
  scroll independiente y altura máxima dinámica (`100dvh`), para que los 16 módulos
  sigan accesibles en celulares apaisados con poca altura.
- Bajo 640 px: una columna y navegación de módulos horizontal, sin esconder inputs
  faltantes ni estados. Se decide por ancho disponible, no por tipo de dispositivo.
- Desde 1200 px: referencias y publicaciones comparten una fila. El editor conserva
  todo el ancho del área de contenido. El workspace crece hasta 1600 px.
- Se acerca al lenguaje visual de ttchop2 con fondos oscuros, violeta y turquesa,
  Inter/Outfit, tarjetas redondeadas y controles de al menos 44 px. ttchop3 conserva
  su marca y su estructura de trabajo; no replica las funciones ni la simulación de
  móvil de ttchop2. Las fuentes tienen fallback de sistema si Google Fonts no carga.
- Se mantiene foco visible de teclado y se respeta movimiento reducido.

## Verificación ejecutada

- `npm test`: 19 aprobadas, 0 fallos; 1 prueba de emulador omitida por diseño del
  comando (no se modificaron reglas).
- `npm run build`: correcto, 44 módulos transformados.
- `npm run format:check` y `git diff --check`: correctos.
- `QA_URL=http://127.0.0.1:4173 npm run test:live`: correcto contra el build local.
- Despliegue autorizado: exclusivamente
  `firebase deploy --project ttchop3 --only hosting --non-interactive`.
- `QA_EVIDENCE_DIR=/root/.cache/ttchop3-responsive-live npm run test:live`: correcto
  contra https://ttchop3.web.app después del despliegue. Comprueba el color del nuevo
  tema y la geometría del layout, no solamente que Hosting responda.
- QA existente: login, registro, persistencia, logout, tres idiomas, aislamiento de
  propietarios, referencias, publicaciones, módulos, validación, duplicado, agente
  externo y conflictos. Las cuentas y metadatos desechables se eliminaron y se
  verificó la eliminación. No se llamó a generación de media ni servicios de créditos.
- QA responsive: login y workspace en 360×800, 390×844, 667×375, 844×390, 768×1024,
  1024×768, 1440×900 y 1920×1080. Comprueba ausencia de overflow horizontal, controles
  visibles de al menos 44 px, columnas correctas, acceso al módulo 16 y regreso al
  módulo 3 con edición de texto. Sin errores JavaScript.

Son pruebas reales en Chromium con tamaños de viewport emulados, no en dispositivos
físicos. El helper reutilizable está en `qa/responsive.mjs`, integrado en `test:live`.
No se guardan contraseñas, tokens, sesiones ni traces.

## Capturas

24 PNG de producción (8 de login, 8 del workspace y 8 del editor), más los resultados
geométricos `auth.json` y `workspace.json`:

- vps-projects: `/root/.cache/ttchop3-responsive-live/`
- Copia para Arturo en vps-tools: `/root/ttchop3-ui-evidence/`

Ejemplos:

- `workspace-phone-portrait.png` y `workspace-phone-portrait-editor.png`
- `workspace-phone-landscape.png` y `workspace-phone-landscape-editor.png`
- `workspace-tablet-portrait-editor.png`
- `workspace-desktop.png` y `workspace-desktop-editor.png`

Se inspeccionaron visualmente las capturas de vertical, landscape, tablet y
computadora. Son datos sintéticos de QA, no contenido real del usuario. Las imágenes
quedan fuera del repo público y del Hosting.

## Pendientes

Ningún bloqueo nuevo para estos ajustes. Sigue pendiente la aceptación de Arturo con
su contenido real y los pendientes funcionales previos documentados en
`docs/phase-1-2.md`; este cambio no los declara resueltos. No se leyó ni imprimió el
`.env`; únicamente Vite consumió la configuración existente al construir.
