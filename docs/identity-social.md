# Identidad visual y red social

## Cambios

- Identidad sin los tres campos de texto visual: solo nombre, plataforma y cuatro uploads.
- Alta y edición comparten selector TikTok / YouTube / Instagram; TikTok por defecto.
- Etiqueta Platform / Plataforma / プラットフォーム; inglés por defecto como el resto de la app.
- Cada guardado de canal normaliza `identity` a `{ assets }`, sin conservar textos viejos.
  Los valores antiguos se ignoran en el panel y se eliminan al siguiente guardado, no mediante
  una migración global. Los assets y archivos existentes no se modifican por cambiar plataforma.
- Se conserva el fallback de logo antiguo al leer un canal todavía no guardado de nuevo.
- El panel muestra las imágenes subidas. No se modificaron los cuatro controles de upload,
  su adaptador de Storage, las reglas ni la infraestructura.

## Verificación ejecutada

- `npm test`: 28 aprobadas; prueba de reglas separada.
- `npm run test:rules`: aprobada con Firestore Emulator, proyecto demo-ttchop3.
- `npm run build`, `npm run format:check`, `git diff --check`: aprobados.
- Build advierte del chunk de Workspace mayor de 500 kB; no bloquea la compilación.
- Deploy exclusivamente `firebase deploy --project ttchop3 --only hosting --non-interactive`.
- `npm run test:live` contra https://ttchop3.web.app: aprobada. Cuentas desechables,
  sin generación ni consumo de créditos. Prueba cuatro subidas reales, recarga, referencias
  idénticas después de cambiar plataforma, lectura REST exacta de Firestore, tres badges,
  tres idiomas, compatibilidad con textos viejos y validación de archivos.
- Tres niveles y menús: dashboard/canal/contenido; pipeline solo dentro del contenido,
  acceso a los 17 módulos, inicial Q, menús con scroll, logout visible y sin solapamiento.
- Viewports principales: 375x667, 390x844, 1440x900 y 1280x578. Sin overflow horizontal.
  En 375px nombre/selector miden 301x44px; uploads 271x44px. En 390px,
  nombre/selector 316x44px; uploads 286x44px. Medidas del navegador, no estimadas.

## Evidencia fuera del repositorio (vps-projects)

- `/root/.cache/ttchop3-identity-social/selector-{red}-{ancho}x{alto}.png`
- `/root/.cache/ttchop3-identity-social/form-{red}-{ancho}x{alto}.png` (cuatro uploads, página completa)
- `/root/.cache/ttchop3-identity-social/badge-{red}-{ancho}x{alto}.png` (logo y badge)
- Redes: youtube, instagram, tiktok; tamaños: los cuatro indicados arriba.
- `/root/.cache/ttchop3-identity-social/measurements.json`: controles y overflow.
- `/root/.cache/ttchop3-identity-hierarchy/`: capturas y mediciones de los tres niveles.
- `/root/.cache/ttchop3-identity-live.log`: resultado de la verificación en Hosting.

## Pendiente operativo de QA

Storage rechaza DELETE con 403 bajo las reglas actuales (la condición de escritura requiere
request.resource, ausente al borrar). No se cambió ninguna regla ni configuración.
Quedan imágenes pequeñas de QA pendientes de limpieza con permisos administrativos.
La ejecución final elimina/verifica su canal, referencias, publicaciones y usuario Auth;
los intentos interrumpidos durante el desarrollo pueden dejar también datos desechables.
Esto no afecta los canales ni las imágenes de Arturo. No se tocaron sus datos.
