# Switch compacto y menú de publicación denso

Corrección sobre el rediseño de toggles (`4526764` + `da01ed1`): el switch se veía como una
pastilla enorme, estirada a lo alto del renglón y con el círculo pegado a la esquina superior
izquierda, y el menú desperdiciaba altura (sólo cabían unos pocos módulos).

## Fallo 1 — el switch se veía mal

El `input[type=checkbox]` de `.module-toggle` heredaba el estilo global de controles de
`src/styles.css` (`button, input, select, textarea { min-height: 44px; padding: .65rem .85rem;
border: 1px }`) y la etiqueta heredaba `label { margin: 1.2rem 0 }`. Con eso la pastilla medía
**34×44 px** (el `min-height` 44 le ganaba al `height: 20`), arrastraba borde y padding, y el
círculo `::after` quedaba arriba a la izquierda. El CSS del switch ahora es explícito y gana por
especificidad:

- `.shell nav .module-toggle input`: `width: 40px; height: 22px; min-height: 0; padding: 0;
  border: 0; box-sizing: border-box` → pastilla normal de **40×22 px**.
- Círculo de `18px` a 2 px: a la izquierda apagado (fondo `#3a3a44`) y a la derecha con
  `translateX(18px)` prendido (fondo `var(--accent)`).
- `.shell nav .module-toggle` (la etiqueta): `margin: 0; min-height: 44px; width: 46px;
  align-self: center` → el **área tocable** sigue siendo de 44 px de alto, pero el **dibujo** es
  una pastilla chica **centrada verticalmente** y nunca se estira a la altura del renglón.

## Fallo 2 — optimizar el espacio

Se compacta **sólo** la fila de módulos de la página de publicación (`.shell nav .module-row`),
sin tocar los menús de dashboard/canal:

- fila: `align-items: center` (el switch queda a la altura del título) y `margin: 1px 0`;
- botón del nombre: `padding: 3px 8px`, `font-size: 13px`, `line-height: 1.2`, `min-height: 0`;
- icono a 17 px; la línea `Obligatorio/Opcional · Estado` pegada al título (10 px, sin margen);
- `metadata badge` y `Missing inputs` más chicos y sin margen extra.

No se pierde nada: número, título, estado y missing inputs siguen en la fila.

## Medición (Playwright, `qa/menu-compact.mjs`, cuentas desechables)

Módulos **completamente visibles** en la primera pantalla y al menos a medio ver; fila y switch:

| Vista | Métrica | Antes | Después |
| --- | --- | ---: | ---: |
| 375×667 | módulos completos | 2 | **5** |
| 375×667 | módulos ≥50% visibles | 3 | **5** |
| 375×667 | alto de fila | 90–94 px | 44–56 px |
| 1440×900 | módulos completos | 4 | **8** |
| 1440×900 | módulos ≥50% visibles | 5 | **9** |
| cualquiera | alto del menú (17 filas) | 1864 px | **1033 px** |
| 375×667 | switch | 34×44 px, círculo arriba-izq. | **40×22 px**, centrado |
| 375×667 | área tocable del switch | 44×44 px | 46×44 px |

En móvil pasan de 2 a 5 módulos completos (2.5×) y en escritorio de 4 a 8 (el doble), con el
switch en su color de acento (`#a855f7`) y el círculo a la derecha cuando está prendido.

## Verificación

- `npm test`: 78 aprobadas, 0 fallos (1 de emulador omitida por diseño); `npm run format:check`
  y `npm run build` correctos.
- `qa/live.mjs` completo contra un preview local del build: niveles, módulos, medios, carrusel,
  identidad, aislamiento, conflictos y limpieza verificada de todas las cuentas/metadatos QA.
- `qa/menu-compact.mjs` contra el build local y contra https://ttchop3.web.app tras el deploy.
- Despliegue autorizado exclusivamente con
  `firebase deploy --project ttchop3 --only hosting --non-interactive`.

Capturas antes/después (fuera del repo, en vps-projects): `/root/.cache/ttchop3-menu-before/`
y `/root/.cache/ttchop3-menu-after/` (`before-*`/`after-*` en 375×667 y 1440×900, más el estado
prendido en `after-phone-menu-on.png`). Copia para revisión en vps-tools:
`/root/ttchop3-menu-evidence/`.

## Fuera de esta tarea

No se toca la lógica del switch (localStorage por publicación, arranca apagado, nunca
Firestore), ni el resto de la página (Media arriba, módulos apilados, Overview al final, vistas
default/avanzada, scroll al tocar el nombre), ni las libs de identidad, la numeración de módulos
ni los datos de Arturo. Sin cambios de reglas, Storage ni Functions.
