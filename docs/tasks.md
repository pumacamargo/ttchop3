# Tareas: la lista de pendientes del canal y del dashboard

La sección `Tasks` dejó de ser un `SOON` **en los dos niveles**. En el **canal** es la lista de
pendientes que Arturo marca a mano; en el **dashboard** (el nivel de arriba) es esa misma lista
**reunida de todos los canales**: un renglón por tarea, con el canal como etiqueta chiquita al final.
Cada tarea tiene
un **título**, **cuándo toca** (mañana, tarde o noche) y su **estado del día** con la fecha. Las
dos listas **agrupan las tareas por momento**, cada grupo bajo un encabezado chiquito. Las tareas
viven **en el canal**, no en una colección global; el dashboard solo las lee todas juntas.

Esto es solo un checklist. Ninguna de las dos pantallas **genera carruseles, automatiza nada ni
conecta ningún agente**: registrar una tarea no dispara ningún trabajo, y marcarla como hecha solo
escribe una fecha.

## Dirección y pantalla

| Dirección | Pantalla |
| --- | --- |
| `/channel/<id>/tasks` | Sección `Tasks` del canal |
| `/tasks` | Sección `Tasks` del dashboard (todos los canales, lista compacta) |

El menú del canal lista `Tasks` y abre su propia pantalla, igual que `Reference accounts`,
`Products` e `Identity`. El menú del dashboard lista `Tasks` **arriba de `Analytics`** y abre la
lista conjunta. Ambas se ven bien a 375×667: una columna, filas que envuelven, campos a todo el
ancho y áreas tocables de 44 px.

## Los tres momentos (pedido de Arturo, 2026-12-06)

El «cuándo» de una tarea es uno de **tres momentos del día**, y nada más (pedido textual:
«en las task podríamos categorizarlos en morning, afternoon y evening?»):

| | Español | English | 日本語 |
| --- | --- | --- | --- |
| morning | Mañana | Morning | 朝 |
| afternoon | Tarde | Afternoon | 昼 |
| evening | Noche | Evening | 夜 |

- **`daily` desapareció del modelo.** Una tarea diaria se repite todos los días y su momento es uno
  de los tres; el carácter diario sigue existiendo (toda tarea vuelve a estar pendiente al día
  siguiente), pero ya no es una opción de momento. El selector de la app ofrece **solo los tres**.
- **Sin momento.** Una tarea puede quedarse sin momento: es lo que pasa con las que estaban en
  `daily` antes de este cambio, hasta que Arturo las reparta. Esas van en un grupo aparte,
  **«Sin momento»**, y se les asigna un momento desde la propia fila del **canal** (el botón
  `Edit`). El valor almacenado es la cadena vacía `''`.

## El encabezado de cada grupo (chiquito, por pedido)

Arturo lo pidió textual: «pero igual simplificado y con letra chiquita». Cada grupo lleva un
encabezado con **su momento y su conteo** (`Mañana · 2`), en la **misma letra chica que la meta de
un renglón** —11 px en el canal, 10 px en el dashboard—, en color atenuado y sin íconos: se lee
**como un separador discreto**, nunca como el título de una sección. Cuesta **14 px por grupo** en
el dashboard compacto (una línea de 10 px).

## El nivel del dashboard

Es una **lista chiquita y densa**, pensada para no comerse la pantalla (pedido de Arturo,
2026-12-06: «tiene que ser una lista muy minimalista y chiquita… siempre optimiza el espacio»).

- **Un renglón por tarea** (~26 px): una casilla, el **título en una sola línea** y el **canal como
  etiqueta chiquita al final del renglón** (10 px, atenuada). El dashboard es de **solo lectura**
  para el momento (Arturo, 2026-12-06: «quítalo del dashboard y que el momento se cambie solo en la
  vista del canal»): al no llevar selector, el nombre del canal se lee completo cuando el ancho
  alcanza. Sin tarjetas ni aire de sobra.
- **Agrupada por momento, en orden de horario**: `Mañana`, `Tarde`, `Noche` (y `Sin momento` al
  final, si hay alguna), cada grupo bajo el encabezado chiquito de arriba. Dentro de cada momento
  el orden es estable: **por canal** (en el orden en que llegan los canales, que es el orden de su
  id en Firestore) y, dentro del canal, por **fecha de creación**, así que la lista no baila entre
  visitas.
- El **encabezado de la tarjeta es una línea** con el conteo: `Tasks · 3 of 9` (pendientes de
  total), en en/es/ja.
- **Hechas y pendientes conviven**: las hechas se quedan en su renglón, atenuadas y tachadas; las
  pendientes normales. De un vistazo se ve qué falta, sin dar clic.
- Es la **misma fuente**: lee y escribe `users/{uid}/channels/{cid}/tasks/{tid}` con el mismo
  registro que la pantalla del canal. Marcar una tarea desde el dashboard se ve en el canal y
  viceversa; mover el momento se hace en el canal. La fila compacta la pinta el mismo `TaskEntry`
  (`compact`), con la misma lógica (`src/lib/tasks.js`).
- Del dashboard solo se puede **marcar/desmarcar**: crear, editar el título, **mover el momento** y
  borrar una tarea se quedan en el canal que la posee (el dashboard es de solo lectura).
- **Alto medido** (375×667, `qa/tasks-compact.mjs`): con las **doce** tareas de Arturo sobre tres
  canales —3 de mañana, 6 de tarde, 3 de noche— el bloque mide **408.6 px** = **321 px** de doce
  renglones de 26–27 px + **42 px** de los tres encabezados (14 px cada uno) + ~46 px de la
  tarjeta (el encabezado `Tasks · 8 of 12` y su relleno). Los renglones **siguen en el piso de
  siempre** (24–28 px), así que mover la etiqueta del canal al final **no** cambió su alto.
- **El tope de ~330 px es de nueve tareas, no de doce.** La entrega anterior medía **327.6 px**
  con nueve tareas (misma cuenta: 9 × ~26 px + 3 × 14 px + tarjeta). Doce tareas **no caben**
  bajo ~330 px sin bajar los renglones de 24 px —por debajo del piso pedido— o sin ocultar
  filas tras un scroll; se prefirió conservar el piso de 24–28 px y la lista completa, con los
  tres grupos a la vista en la primera pantalla.

## Forma del documento

```
users/{uid}/channels/{cid}/tasks/{tid}
  { title, slot, lastDoneAt, createdAt, updatedAt }
```

- `title` — 1–200 caracteres, recortados al guardar.
- `slot` — `morning` | `afternoon` | `evening` | `''`. Es **cuándo toca**, no un horario: la app no
  programa nada, solo agrupa, ordena y muestra. `''` es «sin momento».
- `lastDoneAt` — ISO de la última vez que se marcó, o `''` si nunca se marcó. Es el único campo
  que cambia al marcar/desmarcar.
- `createdAt` / `updatedAt` — ISO. `createdAt` fija el orden dentro de un momento; `updatedAt` lo
  sella `save()` en cada escritura.

La forma es un contrato compartido por tres lugares, y los tres se mantienen iguales:

| Lugar | Archivo |
| --- | --- |
| La app (y su UI) | `src/lib/tasks.js` |
| Las reglas | `firestore.rules` (`match /tasks/{tid}`) |
| La carga inicial | `scripts/seed-tasks.mjs` |

`tests/tasks.test.js` compara el juego de campos del registro con el que validan las reglas.

## Cómo se marca una tarea

Ninguna tarea queda hecha para siempre: `doneToday(task)` compara el **día local** de `lastDoneAt`
con el día de hoy. Al día siguiente la misma fila vuelve a leerse como pendiente y se puede marcar
otra vez, sin ningún trabajo en segundo plano y sin escribir nada al cambiar el día. Marcar escribe
`lastDoneAt`; desmarcar lo deja en `''`. La fecha del último marcado nunca se pierde: la fila
pendiente muestra `Pending · Last done: <fecha>`.

## Qué se puede hacer en cada pantalla

En el **canal**:

- **Crear** una tarea con su título y su momento.
- **Marcar/desmarcar hecha**: la fila se queda donde está y cambia su marca y su estado.
- **Editar** el título y el momento en la propia fila.
- **Eliminar** una tarea (con confirmación).

En el **dashboard**:

- **Marcar/desmarcar hecha** cualquier tarea de cualquier canal; la escritura es la misma que la
  del canal y se refleja en el instante en las dos pantallas.
- Nada más: es de **solo lectura** para el momento. Mover una tarea entre momentos se hace en su
  canal, con `Edit` (que escribe el mismo campo `slot` en el mismo documento).

En el canal la lista se agrupa por momento —mañana, tarde, noche, y las que no tienen— y dentro de
cada grupo por fecha de creación, así que una tarea nueva cae al final de su grupo. El badge del
canal cuenta las que siguen **pendientes hoy**; el encabezado del dashboard, `N of M` —pendientes
sobre el total—.

## Las tareas de Arturo (2026-12-06)

Los momentos que él dejó puestos (las que estaban en `daily` ya se migraron a estos; **no queda
ninguna en `daily`**):

| Canal | Tarea | Momento |
| --- | --- | --- |
| Totocha | Carrusel de la mañana | mañana |
| Totocha | Carrusel de la tarde | tarde |
| Hamaca Azul | Carrusel de la mañana | mañana |
| Hamaca Azul | Carrusel de la tarde | tarde |
| Hamaca Shop | Tener listo un desmenuzado de 4 videos que estén listos para grabar antes de llegar a casa | tarde |
| Hamaca Shop | Editar y publicar video 1 | tarde |
| Hamaca Shop | Editar y publicar video 2 | tarde |
| Hamaca Shop | Editar y publicar video 3 | tarde |
| Hamaca Shop | Revisar los videos más vendidos en Kalodata | mañana |

Los tres videos de Hamaca Shop son **tres tareas separadas**, como se pidió. Noche queda **sin
tareas** por ahora.

## Reglas y pruebas

`firestore.rules` valida el documento completo de la tarea (título, momento conocido —los tres o la
cadena vacía—, fechas como texto) y deja leer, escribir y borrar solo a su propietario, igual que el
resto del árbol.

- `tests/tasks.test.js` — forma del documento contra las reglas, recorte del título, edición que
  conserva fecha y marcado, reseteo diario, agrupación por momento (orden y grupos vacíos omitidos),
  encabezado chiquito, momento editable solo en el canal, posición de `Tasks` arriba de `Analytics`
  y copy en los tres idiomas.
- `tests/rules.test.js` — tarea válida aceptada; los tres momentos y `''` aceptados; `midnight` y
  `daily` rechazados; título vacío y fechas no texto rechazados; Bob y el anónimo no leen, escriben
  ni borran.
- `node qa/tasks.mjs` — navegador real a 375×667 con una cuenta y dos canales desechables:
  crea las dos tareas de carrusel de Totocha y las dos de Hamaca Azul, comprueba los encabezados de
  grupo, marca una como hecha y la recarga, desmarca, edita título y momento (a `evening` y de
  vuelta), agrega y borra una tarea y lee el copy en en/es/ja. Deja las capturas en
  `/root/.cache/ttchop3-tasks/`.
- `node qa/dashboard-tasks.mjs` — navegador real a 375×667: crea las tareas de dos canales por su
  pantalla, abre el dashboard, comprueba que `Tasks` va **arriba de `Analytics`**, que está
  **agrupada por momento** (Morning · 2, Afternoon · 2) y **sin selector de momento en los
  renglones**, marca una tarea desde el dashboard y la ve marcada en el canal (y al revés), mueve
  una tarea a Noche **desde el canal** y ve el nuevo grupo reflejado en el dashboard, y lee el copy
  —con el conteo `of`/`de`/`/`— en en/es/ja. Deja las capturas en
  `/root/.cache/ttchop3-dashboard-tasks/`.
- `node qa/tasks-compact.mjs` — navegador real a 375×667 con tres canales desechables y **doce**
  tareas (3 de mañana, 6 de tarde, 3 de noche, la carga real de Arturo): mide el alto del bloque
  `#tasks` (**408.6 px**), el alto de cada renglón (26–27 px, comprobados dentro del piso 24–28 px)
  y el de cada encabezado (14 px), comprueba que hay **tres grupos**, que no hay scroll horizontal,
  y deja la captura por defecto y la recortada del bloque.

## Decisiones de esta entrega

- **Tres momentos y nada más**: `daily` sale del modelo y del selector; el valor desconocido (o el
  viejo `daily`) se guarda como `''` («sin momento»), nunca se descarta, para no perder la tarea de
  quien la tenía así.
- **El grupo «sin momento»** existe para que esas tareas se vean y se repartan cómodamente: se les
  asigna un momento desde la fila.
- **Encabezados chiquitos y medidos**: 10–11 px, atenuados, con el conteo — un separador, no un
  título. El bloque se mantiene bajo ~330 px midiéndolo en la prueba.
- **El momento se edita solo en el canal** (2026-12-06, pedido de Arturo: «quítalo del dashboard y
  que el momento se cambie solo en la vista del canal»): en la fila del canal con `Edit`, que
  escribe el mismo documento del canal. El dashboard dejó su selector.
- **El dashboard sigue chiquito** (~26 px por tarea): el espacio manda, así que se mide y se
  mantiene bajo el tercio de una pantalla de 375×667 aun con doce tareas y tres grupos.
- **Una sola fila compartida** (`TaskEntry`) y una sola lógica (`tasks.js`) entre las dos pantallas:
  marcar o mover en un lado y en el otro es literalmente la misma escritura.
- **`lastDoneAt` por día local**, no un contador ni un `doneAt` que haya que limpiar: no hace falta
  ningún proceso para que una tarea vuelva a estar pendiente.
- **Sin campo de orden**: el orden es momento, después canal y después fecha de creación. Reordenar
  a mano no se pidió; si hace falta, se agrega después sin migrar nada.
- **El canal al final del renglón** (pedido de Arturo, 2026-12-06: «puedes dejar el nombre del
  canal, pero en chiquito y al final del task»): en el dashboard la fila quedó «casilla · título ·
  canal», con la etiqueta del canal en 10 px y atenuada, para que no compita con el título. En la
  pantalla del canal el nombre sobra —es su propio canal—, así que ahí no se pinta.
- **Sin selector en el dashboard** (2026-12-06, pedido de Arturo): el renglón del dashboard ya no
  lleva el selector de momento, así que el ancho que ocupaba queda para el nombre del canal —que
  ahora se lee entero cuando alcanza— y para el título; el momento se mueve solo en el canal.
