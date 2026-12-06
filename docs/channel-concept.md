# Concepto del canal

## Contrato de datos

- Canal: `concept` en el documento del canal. Texto libre multilínea con las condiciones
  permanentes que el agente debe respetar al escribir el guion o proponer ideas para ese canal
  (p. ej. «siempre agregar un CTA si no hay uno», «quitar la publicidad al final y poner un CTA»).
- Normalización al guardar: se recorta el espacio sobrante y el vacío se guarda como `null`,
  nunca como texto residual. La UI limita a 2000 caracteres (`maxLength`), pero el normalizador
  no trunca ni rechaza el texto del usuario.
- Es una instrucción editorial humana: no se parsea, mide ni puntúa automáticamente. No hay
  migración masiva ni actualización de publicaciones existentes.
- Se guarda en el mismo payload del canal que `name`, `platform`, `accountUrl`,
  `referenceClosenessPercent`, `imageTextMode`, `imageModel`, `videoModel`, `identity` y
  `referenceAccounts`. El guardado reemplaza el documento completo, así que el formulario envía
  todos los campos: agregar el concepto no puede llevarse ninguno de los demás.
- Control: `<textarea name="concept">` con etiqueta y ayuda localizadas en inglés, español y
  japonés (Channel concept / Concepto del canal / チャンネルのコンセプト). Ocupa el ancho completo
  de la rejilla de campos en escritorio y no desborda en móvil.
- Sin cambios de CSS estructural, reglas de Firestore ni infraestructura; se reutiliza el estilo
  actual del formulario de identidad visual.

## Verificación ejecutada

- `npm test`: 90 pruebas aprobadas, 1 omitida (la de reglas, que requiere emulador).
  Incluye `tests/concept.test.js` (normalización, copia en los tres idiomas y round-trip de
  guardar/recargar/reabrir que conserva el valor y no pierde los demás campos).
- `npm run build` y `npx prettier --check`: aprobados.
- E2E contra build preview (`vite preview`, proyecto Firebase `ttchop3`, cuenta desechable y
  eliminada al terminar), a 375x667 con `deviceScaleFactor` 2:
  1. Escribir el concepto, guardar.
  2. Recargar la app y reabrir la identidad visual por enlace profundo: el valor persiste.
  3. `name` del canal intacto tras el mismo guardado.
  4. Borrar el concepto y guardar: queda vacío tras recargar.
  5. `scrollWidth === clientWidth === 375` antes y después; el formulario mide 343 px de ancho,
     sin desbordes horizontales. Sin errores de página.

## Evidencia fuera del repositorio (vps-projects)

Directorio: `/root/.cache/ttchop3-concept/`

- `concept-375x667.png` (formulario completo), `concept-375x667-persisted.png` (tras recargar):
  capturas a 375x667 con el concepto de ejemplo de Hamaca Azul.

Pendiente de operación, intencional: Arturo captura el concepto real de cada canal
(p. ej. Totocha y Hamaca Azul) y autoriza el despliegue de Hosting. Esta entrega no altera
esos datos ni publica.
