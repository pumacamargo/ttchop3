# Corrección del scroll del panel izquierdo

El `nav` podía reducirse a 60 px: canales, cabecera y cuenta consumían casi toda
la altura. El test de regresión reproduce el problema antes del cambio (solo tres
módulos completos a 1280×500) y exige al menos cuatro completos después.

## Cambio acotado

- Solo `src/styles.css`: navegación de escritorio con base/mínimo útil de 276 px,
  adaptable por debajo de 500 px de alto para no desbordar ventanas apaisadas.
- Los controles de canal pueden ceder espacio y tienen overflow propio; la cuenta
  mantiene su altura y nunca comparte el scroll de módulos.
- Se extiende el layout compacto de controles a escritorios de hasta 700 px de
  alto y se ajustan espacios de módulos en la columna estrecha (640–1000 px).
- No se cambia `src/ttchop2-style.css`, la lógica de la aplicación ni el drawer móvil.

## Verificación

`qa/sidebar.mjs`, integrado en `npm run test:live`, usa la interfaz auténtica con
cuentas y publicaciones QA desechables, no una réplica del sidebar. Comprueba:

- 1280×500, 1280×578, 1280×700, 1280×900, 1280×1080, 1920×1080 y 640×578.
- Cuatro módulos completos como mínimo en escritorio; a 1280×578, 4 completos,
  con navegación de 276 px y contenido de 1347 px.
- Scroll real por rueda, acceso al módulo 17 y regreso al 3, estado activo,
  17 iconos, 8 badges, Missing Inputs y cuenta dentro de la ventana sin solaparse.
- Drawer móvil 390×844, selección/cierre y Escape. La suite responsive existente
  también prueba móvil vertical y apaisado, tablets y escritorio.

Resultados sobre el build y sobre https://ttchop3.web.app después del deploy:

- `npm run build`: correcto (2238 módulos).
- `npm test`: 22 aprobadas, 0 fallos; 1 prueba de emulador omitida por diseño.
- `npm run format:check` y `git diff --check`: correctos.
- `QA_URL=https://ttchop3.web.app QA_EVIDENCE_DIR=/root/.cache/ttchop3-sidebar-hosting npm run test:live`:
  correcto; también pasan autenticación, datos, aislamiento, conflictos y limpieza
  verificada de todas las cuentas/metadatos QA.
- Despliegue autorizado exclusivamente con
  `firebase deploy --project ttchop3 --only hosting --non-interactive`.

Capturas finales en vps-projects: `/root/.cache/ttchop3-sidebar-hosting/`.
Copia para revisión en vps-tools: `/root/ttchop3-sidebar-evidence/`.

- `sidebar-1280x578.png`
- `sidebar-1280x900.png`
- `sidebar-1920x1080.png`
- `sidebar-390x844.png`
- `sidebar.json` contiene las mediciones de todas las dimensiones nuevas.

No se leyó/imprimió el `.env`, no se cambiaron reglas ni Storage y no se tocaron
otros proyectos/repos. No hubo generación ni consumo de créditos de media.
Los pendientes funcionales de fases anteriores no forman parte de este arreglo.
