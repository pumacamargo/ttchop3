# Cercanía a la referencia

## Contrato de datos

- Canal: `referenceClosenessPercent` en el documento del canal.
- Contenido: `modules['3'].data.referenceClosenessPercent` en la publicación y sus revisiones.
- Número finito de 0 a 100 (admite decimales). `null` o campo ausente significa sin definir,
  nunca un cero implícito. La UI muestra un campo vacío con placeholder localizado.
- 100% significa casi idéntico; 0% totalmente distinto. Es una instrucción editorial para
  guion/diseño, no una métrica medida o generada automáticamente.
- Al crear, las acciones web y CLI leen el canal del servidor y copian el valor al módulo 3.
  La copia es independiente: cambiar el canal solo afecta a futuros contenidos. No existe
  fallback dinámico que reescriba contenidos antiguos. Duplicar conserva el valor del contenido.
- No hay migración masiva ni actualización de publicaciones existentes.
- Control numérico con %, límites HTML, teclado móvil decimal y validación compartida
  en guardado de canal/acciones de módulo. Etiquetas y ayuda en inglés, español y japonés.
- Sin cambios de CSS, reglas ni infraestructura. Se reutiliza el estilo actual.

## Verificación ejecutada

- `npm test`: 53 pruebas aprobadas; la prueba de reglas se omite en este comando.
- `npm run test:rules`: prueba de aislamiento aprobada con emulador `demo-ttchop3`.
- `npm run build`, `npm run format:check`, `git diff --check`: aprobados.
  Build mantiene el aviso de chunks de más de 500 kB.
- `QA_URL=http://127.0.0.1:4176 npm run test:live`: aprobado contra build preview.
- `firebase deploy --project ttchop3 --only hosting --non-interactive`: aprobado.
- `npm run test:live`: aprobado de nuevo contra https://ttchop3.web.app.
- `node qa/routing.mjs`: aprobado contra Hosting; refresh, back/forward, enlaces
  profundos, destinos después de login, idioma e IDs inexistentes/eliminados.

La prueba nueva `qa/reference-closeness.mjs`, integrada en `qa/live.mjs`, solo usa la cuenta
QA recién creada. Hace lecturas REST posteriores a las escrituras y comprueba:

1. Canal sin definir: vacío, no 0; etiquetas y ayuda en los tres idiomas.
2. Canal 95; contenido nuevo hereda 95 (UI y documento Firestore).
3. Contenido modificado a 70; canal sigue en 95.
4. Refresh conserva ruta y 70; cambiar canal a 80 no cambia ese contenido.
5. Acción CLI crea otro contenido heredando 80.
6. Cero explícito sobrevive al refresh; borrar valor guarda `null`.
7. Capturas y controles sin overflow en 375x667, 1440x900 y 1280x578.

La suite completa también ejercita los tres niveles, menús móviles, pipeline, galería/visor
(imagen y reproducción de video), ambas formas del módulo 4, subida de las cuatro imágenes
de identidad, plataformas/badges/inicial, otros formularios, duplicado y conflictos.
Los datos QA, revisiones y cuentas se eliminan al terminar. No se accede a Totocha ni se
invocan generadores ni servicios de créditos. No se lee/imprime `.env`; Vite construye con
su configuración local habitual.

## Evidencia fuera del repositorio (vps-projects)

Directorio: `/root/.cache/ttchop3-reference-closeness/`

Para cada tamaño `375x667`, `1440x900`, `1280x578`:

- `channel-unset-<tamaño>.png`
- `channel-95-<tamaño>.png`
- `content-inherited-95-<tamaño>.png`
- `content-override-70-<tamaño>.png`

`results.json` guarda valores comprobados y geometría de los controles.
Evidencia adicional de regresiones en `/root/.cache/ttchop3-{routing,media,carousel,identity-social}/`.

Pendiente de operación, intencional: el supervisor establece 95% en Totocha y en el contenido
real cuando corresponda. Esta entrega no altera esos datos.
