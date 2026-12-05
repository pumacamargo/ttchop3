# Módulo 4: video y carrusel

Fuentes: `/root/cacho/operations/ttchop3-plan.md` (sección «El modulo 4
(Desmenuzar) tiene DOS formas: video y carrusel») y
`/root/cacho/operations/desmenuzado-carrusel.md`, Fase 1. Ambos documentos
están en vps-tools; el repo y las pruebas se ejecutaron en vps-projects.

## Contrato editable

`modules['3'].data.type === 'carousel'` muestra el campo JSON `carousel` y
`limits`. `video`, `other` y publicaciones antiguas sin tipo conservan exactamente
los campos de video: `shots`, `lines`, `transcription`, `editPlan`, `limits`.
No se cambia el CSS ni se convierte o elimina el análisis al cambiar el tipo.
Los datos de la forma oculta se preservan al guardar.

La plantilla completa está declarada en `src/lib/fields.js`:

```text
modules['4'].data.carousel = {
  format: {
    contentSlideCount, width, height,
    backgroundRepetition,
    commonTextStyle: {
      typography, size, lineSpacing, color, box, shadow, alignment, blockPosition
    },
    extras, ignoredSlides
  },
  slides: [{
    number, narrativeRole,
    background: { description, repetition },
    text: { original, translation },
    style: {
      typography, size, lineSpacing, color, box, shadow, alignment, blockPosition
    },
    details
  }],
  narrativeArc: { sequence, hook, closing }
}
```

Roles indicados junto al editor: `hook / definicion / mecanismo / tesis / juicio /
consecuencia / consejo / mandato / reencuadre / cierre-CTA`.
La traducción es de revisión, no una afirmación de traducción verificada.
`width` y `height` son los píxeles reales medidos de la referencia, no los defaults
del módulo 3. La plantilla usa cero/vacío para no inventar mediciones ni análisis.
Los campos de estilo permiten registrar caja/sin caja, sombra, orientación vertical,
alineación, interlineado y posición del bloque; `extras`/`details` recogen contador,
atribución, flechas u otros elementos del runbook.

El resultado sigue siendo JSON editable a mano, igual que las tomas. No se genera
ni analiza media automáticamente y no se llama a proveedores con créditos.

## Completar e inputs

Se conserva la política de producto mínimo del editor: video requiere alguna toma
con descripción; carrusel requiere algún slide con `text.original` no vacío.
Un número de slide, rol, traducción sola o plantilla vacía no cuentan como producto.
No se impone que cada campo de medición sea obligatorio: se puede documentar una
medida desconocida en `limits`, sin inventarla. Completar sigue exigiendo referencia;
omitir el módulo opcional sigue exigiendo aportar su producto.

Los módulos 5 y 7 siguen exigiendo tomas reales para grabar/relacionar: un análisis
de carrusel no pasa por una lista de tomas por accidente.

## Verificación ejecutada

- `npm test`: 51 aprobadas, 0 fallos, 1 omitida (reglas, requiere emulador).
  Incluye 5 pruebas nuevas para selección de forma, plantilla, producto/inputs,
  edición, duplicado, coexistencia y compatibilidad de video.
- `npm run build`, `npm run format:check`, `git diff --check`: aprobados.
  Vite avisa del chunk de Workspace >500 kB; no bloquea la build.
- `npm run test:live`: aprobado primero contra preview y después contra
  `https://ttchop3.web.app`. Usa cuentas y publicaciones QA desechables.
  Guardó/completó carrusel, recargó y verificó contenido/estado; corrigió
  `text.original` a `QA: texto corregido a mano`, guardó/recargó y verificó
  la corrección. Volvió a video, verificó los cuatro campos originales,
  guardó/recargó completo y volvió a carrusel para confirmar datos preservados.
- La misma suite verificó tres niveles, menús/pipeline, identidad (cuatro subidas
  reales, reemplazo/baja y persistencia), badges, iniciales, galería/visor,
  reproducción de video, otros formularios, duplicado, conflictos e idiomas.
- `node qa/routing.mjs`: aprobado contra Hosting; 13 rutas, refresh en 4
  viewports, atrás/adelante, móvil, pestaña nueva, login profundo, IDs inválidos
  o eliminados, idioma. 117 registros de URL/captura.
- QA verificó eliminación de sus cuentas, canales, publicaciones y archivos.
  Nunca usó el canal Totocha ni la publicación `SA0O17MKD3Q2TSE53C`.
- Deploy autorizado: exclusivamente
  `firebase deploy --project ttchop3 --only hosting --non-interactive`.
  Sin cambios/despliegues de reglas, Storage ni otros proyectos.

Capturas del Hosting publicado en vps-projects:

```text
/root/.cache/ttchop3-carousel/carousel-375x667.png
/root/.cache/ttchop3-carousel/carousel-1440x900.png
/root/.cache/ttchop3-carousel/carousel-1280x578.png
/root/.cache/ttchop3-carousel/video-375x667.png
/root/.cache/ttchop3-carousel/video-1440x900.png
/root/.cache/ttchop3-carousel/video-1280x578.png
/root/.cache/ttchop3-carousel/carousel-manual-correction.png
/root/.cache/ttchop3-carousel/results.json
```

También se guardaron versiones `*-full.png` para ver el formulario entero.
Las capturas usan fixtures sintéticos identificados como QA, no análisis inventados
de la publicación real. Pendiente únicamente la revisión/llenado real del supervisor.
