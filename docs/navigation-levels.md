# Navegación en tres niveles

La entrada es el dashboard, no el pipeline. Se conserva `ttchop2-style.css` sin cambios;
`src/navigation.css` contiene únicamente las adaptaciones estructurales nuevas.

- Dashboard: tarjetas de canales (logo o inicial, nombre debajo y badge de plataforma),
  arriba de una reserva explícita para analíticas aún no definidas. Sin métricas ficticias.
- Canal: identidad, referencias, publicaciones y creación de contenido. Productos y tasks
  son reservas informativas, no implementaciones nuevas.
- Contenido: resumen, duplicar/eliminar, editor e historial existentes; únicamente aquí
  aparecen los 17 módulos con Optional/Required, estado y Missing Inputs.
- Cada nivel tiene su menú. Las entradas sin pantalla están deshabilitadas con SOON
  (traducido a español y japonés). Las entradas disponibles navegan a secciones existentes.
- Regreso explícito al dashboard y desde contenido al canal. Se mantiene el drawer móvil,
  Escape, bloqueo de fondo y navegación de teclado.

## Verificación ejecutada

- `npm test`: 23 aprobadas, 0 fallos, 1 prueba de emulador omitida por diseño.
- `npm run build`, `npm run format:check`, `git diff --check`: correctos.
- `npm run test:live`: correcto contra preview local y contra https://ttchop3.web.app.
  Conserva las pruebas de autenticación, aislamiento, edición de metadatos, validación,
  acciones externas, duplicado, conflictos y traducciones. Limpia y verifica la eliminación
  de cuentas y metadatos QA desechables.
- `qa/hierarchy.mjs` sustituye la integración anterior de `qa/sidebar.mjs` y `qa/visual.mjs`
  en la suite live: prueba los tres niveles a 1440×900, 1280×578, 390×844, 360×800 y 667×375.
  Exige ausencia del pipeline fuera del contenido, 17 módulos dentro, badges de futuros
  menús, controles sin corte horizontal, cuenta dentro de la ventana y scroll independiente
  con rueda hasta el módulo 17. También prueba logo cargado y fallback por imagen inaccesible.
- Continúan las ocho dimensiones de `qa/responsive.mjs` para auth y edición de contenido.
- Deploy autorizado exclusivamente con
  `firebase deploy --project ttchop3 --only hosting --non-interactive`.
  La suite completa se repitió después del deploy y pasó sin errores JavaScript.

## Capturas

En vps-projects: `/root/.cache/ttchop3-hierarchy-hosting/`.
Copia en vps-tools: `/root/ttchop3-navigation-evidence/`.

Para cada prefijo `dashboard`, `channel`, `content`:

- `<prefijo>-1440x900.png`
- `<prefijo>-1280x578.png`
- `<prefijo>-390x844.png` (drawer abierto para mostrar el menú)
- `<prefijo>-390x844-page.png` (contenido sin drawer)

También se guardan las otras dimensiones, `dashboard-logo-1440x900.png` y las mediciones
`hierarchy.json`. Todas las capturas usan exclusivamente contenido QA desechable.

## Pendientes fuera de esta tarea

Definir analíticas y menús finales; implementar tasks/productos/extensión y las pantallas
marcadas SOON conforme al plan. No se añadió generación ni se consumieron créditos de media.
No se leyó/imprimió `.env`, ni se cambiaron reglas, Storage, Functions u otros repos/proyectos.
