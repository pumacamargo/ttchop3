# Módulo 8: referencia visible y cercanía comprobada

Fuente: plan de ttchop3 en vps-tools, sección «El valor de cercania se COMPRUEBA,
no se afirma». No se modifican datos existentes, esquema, validaciones de aprobación,
reglas, generadores ni otros módulos. Solo se despliega Hosting del proyecto ttchop3.

## Método exacto

1. Referencia: para carrusel, concatenar `modules['4'].data.carousel.slides[].text.original`
   en el orden de la lista, nunca traducciones, fondos ni notas. Para video, concatenar
   `lines[].text` (también admite strings); si no hay líneas con texto, usar `transcription`.
2. Ambos textos se normalizan Unicode NFC y a minúsculas. Se segmentan con
   `Intl.Segmenter('ja', { granularity: 'word' })`, conservando solo `isWordLike`.
   Sirve para español/inglés y palabras japonesas sin espacios. Se ignoran signos;
   no hay stemming, traducción ni equivalencia de sinónimos. Los acentos se conservan.
3. Calcular la longitud de la subsecuencia común más larga (LCS) entre las palabras
   de la referencia y el `script` completo de la versión seleccionada. No se cuentan
   más ocurrencias de una palabra que las existentes y se respeta el orden, con huecos.
4. Porcentaje = 100 × longitud LCS / número de palabras de la referencia.
   El denominador no incluye las palabras nuevas del guion: insertar un CTA en cualquier
   posición nunca reduce el resultado. No es similitud simétrica ni semántica.
5. Objetivo = valor del módulo 3, o valor del canal cuando el contenido es null/ausente.
   Un cero explícito se respeta. Sin objetivo, no se declara cumplimiento/incumplimiento.
   Se compara la fracción sin redondear; la visualización localiza hasta dos decimales.

La medición no se guarda ni modifica `approvedVersion` o el estado del módulo.
Los textos y las etiquetas aclaran en los tres idiomas que es orientativa y que
la aprobación sigue siendo de Arturo. Los textos adicionales que existan dentro
de `script` forman parte de la secuencia comparada: no se interpretan semánticamente.

## Interfaz

Referencia y versión en dos columnas en escritorio; una columna y referencia
colapsable (inicialmente cerrada) en móvil. El selector solo cambia la versión vista.
El editor JSON existente se conserva y alimenta la vista/medición en vivo, incluso
antes de guardar. JSON inválido muestra aviso y retira el número anterior. Sin
referencia se explica que falta el desmenuzado; no se inventa una puntuación.
CSS limitado al componente nuevo; sin rediseñar los tres niveles ni otros formularios.

## Verificación ejecutada

- `npm test`: 58 aprobadas, 0 fallos, 1 omitida (reglas se ejecutan aparte).
- `npm run test:rules`: aislamiento aprobado en emulador `demo-ttchop3`.
- Build, formato y `git diff --check`: aprobados. Persiste el aviso de chunk >500 kB.
- Suite `npm run test:live` completa aprobada contra preview y contra Hosting publicado.
  Incluye ambas formas del módulo 4, galería/visor/video, los tres niveles y menús,
  identidad y subidas, badges/inicial, valores de cercanía, conflictos y pipeline.
- `node qa/routing.mjs`: 13 rutas, 4 tamaños, 117 registros; refresh, historial,
  enlaces profundos, idioma e IDs inválidos/eliminados. Última ejecución aprobada
  con eliminación de sus datos QA verificada.
- Nueva prueba `qa/script-measurement.mjs`: fixture sintético QA de 20 palabras.
  v2 conserva 19/20 = 95%; v2 + CTA conserva 19/20 = 95%; v1 conserva 18/20 = 90%
  y se marca por debajo del objetivo 95. Verifica edición JSON en vivo, JSON inválido,
  referencia ausente, video por líneas/transcripción, fallback de canal, 3 idiomas,
  aprobación vacía y documento sin escrituras por cambiar de versión o editar sin Save.
  Tamaños: 375x667, 1440x900 y 1280x578, sin overflow horizontal.
- Hosting publicado comprobado por lectura del bundle y suite real contra
  https://ttchop3.web.app. Release live consultado con Firebase CLI.

Incidencias de ejecución: hubo reintentos por un timeout de la llamada larga,
selección de menú y fallos de cleanup en suites existentes. Las últimas ejecuciones
completas de live y routing terminaron bien; los primeros intentos con cleanup fallido
pueden haber dejado cuentas/archivos exclusivamente QA (no se conservaron credenciales).
No se declara limpieza global de esos intentos.

## Capturas (vps-projects, fuera del repo)

Directorio `/root/.cache/ttchop3-script-measurement/`:

- `reference-and-v2-1440x900.png`: referencia al lado del guion, medido 95 / objetivo 95.
- `reference-and-v2-375x667.png`: referencia expandida y guion apilados.
- `mobile-collapsed-375x667.png`: referencia colapsada por defecto.
- `below-target-375x667.png`, `below-target-1440x900.png`: 90 / objetivo 95, marcado.
- `below-target-es-1440x900.png`: aviso en español.
- `cta-unchanged-375x667.png`, `cta-unchanged-1440x900.png`: CTA añadido, sigue en 95.
- Equivalentes `*-1280x578.png` y `*-full.png`.
- `results.json`, `live-hosting.log`, `routing-hosting.log`: resultados reproducibles.

Las capturas son de fixtures QA, no del contenido de Arturo. Su canal/publicación
no se editaron ni borraron. Pendiente: aceptación del supervisor con la v2 real,
cuya puntuación no se afirma sin acceso a su sesión.
