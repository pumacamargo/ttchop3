# Tareas: la lista de pendientes del canal y del dashboard

La sección `Tasks` dejó de ser un `SOON` **en los dos niveles**. En el **canal** es la lista de
pendientes que Arturo marca a mano; en el **dashboard** (el nivel de arriba) es esa misma lista
**reunida de todos los canales en una lista compacta**: un renglón por tarea, con el canal como
prefijo. Cada tarea tiene un **título**, **cuándo toca** (mañana, tarde o diaria) y su **estado
del día** con la fecha. Las tareas viven **en el canal**, no en una colección global; el dashboard
solo las lee todas juntas.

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

## El nivel del dashboard

Es una **lista chiquita y densa**, pensada para no comerse la pantalla (pedido de Arturo,
2026-12-06: «tiene que ser una lista muy minimalista y chiquita… siempre optimiza el espacio»).

- **Un renglón por tarea** (~26 px): una casilla, el **canal como prefijo** en texto pequeño y el
  título en una sola línea. Sin tarjetas, sin encabezados por canal, sin aire de sobra.
- El **encabezado es una línea** con el conteo: `Tasks · 3 of 9` (pendientes de total), en en/es/ja.
- **Hechas y pendientes conviven**: las hechas se quedan en su renglón, atenuadas y tachadas; las
  pendientes normales. De un vistazo se ve qué falta, sin dar clic.
- Es la **misma fuente**: lee y escribe `users/{uid}/channels/{cid}/tasks/{tid}` con el mismo
  registro que la pantalla del canal. Marcar desde el dashboard se ve en el canal y viceversa. La
  fila compacta la pinta el mismo `TaskEntry` (`compact`), con la misma lógica (`src/lib/tasks.js`).
- Solo deja **marcar/desmarcar**. Crear, editar y borrar una tarea se quedan en el canal que la posee.
- **Alto medido**: con **nueve** tareas sobre tres canales, el bloque completo mide **287 px** a
  375×667 (menos de la mitad de la pantalla). Antes —la versión de `3e5a1f8`, una tarjeta por canal
  con filas de 66–81 px— medía **932 px**.

## Forma del documento

```
users/{uid}/channels/{cid}/tasks/{tid}
  { title, slot, lastDoneAt, createdAt, updatedAt }
```

- `title` — 1–200 caracteres, recortados al guardar.
- `slot` — `morning` | `afternoon` | `daily`. Es **cuándo toca**, no un horario: la app no
  programa nada, solo ordena y muestra.
- `lastDoneAt` — ISO de la última vez que se marcó, o `''` si nunca se marcó. Es el único campo
  que cambia al marcar/desmarcar.
- `createdAt` / `updatedAt` — ISO. `createdAt` fija el orden dentro de un slot; `updatedAt` lo
  sella `save()` en cada escritura.

La forma es un contrato compartido por tres lugares, y los tres se mantienen iguales:

| Lugar | Archivo |
| --- | --- |
| La app (y su UI) | `src/lib/tasks.js` |
| Las reglas | `firestore.rules` (`match /tasks/{tid}`) |
| La carga inicial | `scripts/seed-tasks.mjs` |

`tests/tasks.test.js` compara el juego de campos del registro con el que validan las reglas.

## Cómo se marca una tarea diaria

Una tarea **diaria no queda hecha para siempre**: `doneToday(task)` compara el **día local** de
`lastDoneAt` con el día de hoy. Al día siguiente la misma fila vuelve a leerse como pendiente y
se puede marcar otra vez, sin ningún trabajo en segundo plano y sin escribir nada al cambiar el
día. Marcar escribe `lastDoneAt`; desmarcar lo deja en `''`. La fecha del último marcado nunca se
pierde: la fila pendiente muestra `Pending · Last done: <fecha>`.

## Qué se puede hacer en cada pantalla

En el **canal**:

- **Crear** una tarea con su título y su cuándo.
- **Marcar/desmarcar hecha**: la fila se queda donde está y cambia su marca y su estado.
- **Editar** el título y el cuándo en la propia fila.
- **Eliminar** una tarea (con confirmación).

En el **dashboard**:

- **Marcar/desmarcar hecha** cualquier tarea de cualquier canal; la escritura es la misma que la
  del canal y se refleja en el instante en las dos pantallas.

En el canal la lista se pinta por slot —mañana, tarde, diaria— y dentro de cada slot por fecha de
creación, así que una tarea nueva cae al final de su grupo. En el dashboard la lista es plana:
primero por canal (en el orden de los canales), y dentro de cada canal por slot y fecha de
creación. El badge del canal cuenta las que siguen **pendientes hoy**; el encabezado del
dashboard, `N of M` —pendientes sobre el total—.

## Las primeras tareas (pedido de Arturo, 2026-12-06)

Se cargaron una sola vez con `node scripts/seed-tasks.mjs` (crea solo lo que falta, nunca
sobrescribe):

| Canal | Tarea | Cuándo |
| --- | --- | --- |
| Totocha | Carrusel de la mañana | diaria, mañana |
| Totocha | Carrusel de la tarde | diaria, tarde |
| Hamaca Azul | Carrusel de la mañana | diaria, mañana |
| Hamaca Azul | Carrusel de la tarde | diaria, tarde |
| Hamaca Shop | Tener listo un desmenuzado de 4 videos que estén listos para grabar antes de llegar a casa | diaria |
| Hamaca Shop | Editar y publicar video 1 | diaria |
| Hamaca Shop | Editar y publicar video 2 | diaria |
| Hamaca Shop | Editar y publicar video 3 | diaria |
| Hamaca Shop | Revisar los videos más vendidos en Kalodata | diaria |

Los tres videos de Hamaca Shop son **tres tareas separadas**, como se pidió.

## Reglas y pruebas

`firestore.rules` valida el documento completo de la tarea (título, slot conocido, fechas como
texto) y deja leer, escribir y borrar solo a su propietario, igual que el resto del árbol.

- `tests/tasks.test.js` — forma del documento contra las reglas, recorte del título, edición que
  conserva fecha y marcado, reseteo diario, orden de la lista, agrupación del dashboard, posición
  de `Tasks` arriba de `Analytics` y copy en los tres idiomas.
- `tests/rules.test.js` — tarea válida aceptada; slot desconocido, título vacío y fechas no texto
  rechazados; Bob y el anónimo no leen, escriben ni borran.
- `node qa/tasks.mjs` — navegador real a 375×667 con una cuenta y dos canales desechables:
  crea las dos tareas de carrusel de Totocha y las dos de Hamaca Azul, marca una como hecha y la
  recarga, desmarca, edita título y cuándo, agrega y borra una tarea y lee el copy en en/es/ja.
  Deja las capturas en `/root/.cache/ttchop3-tasks/`.
- `node qa/dashboard-tasks.mjs` — navegador real a 375×667: crea las tareas de dos canales por su
  pantalla, abre el dashboard, comprueba que `Tasks` va **arriba de `Analytics`** y que es una
  **lista compacta** (un renglón por tarea, el canal como prefijo, sin encabezados por canal),
  marca una tarea desde el dashboard y la ve marcada en el canal (y al revés), y lee el copy —con
  el conteo `of`/`de`/`/`— en en/es/ja. Deja las capturas en `/root/.cache/ttchop3-dashboard-tasks/`.
- `node qa/tasks-compact.mjs` — navegador real a 375×667 con tres canales desechables y **nueve**
  tareas: mide el alto del bloque `#tasks`, comprueba que cada renglón es una línea de ~26 px y
  que no hay scroll horizontal, y deja la captura por defecto y la recortada del bloque. Es la
  prueba del criterio de aceptación (bloque < ~330 px con nueve tareas).

## Decisiones de esta entrega

- **Lista plana con pastilla de slot** en el canal, **lista plana densa** en el dashboard: en el
  canal la fila dice su cuándo sin depender de dónde está; en el nivel de arriba cada renglón lleva
  el canal como prefijo, para que quepa en el mínimo espacio sin encabezados por canal.
- **El dashboard es a propósito chiquito** (~26 px por tarea): el espacio manda, así que se mide y
  se mantiene bajo la mitad de una pantalla de 375×667 aun con nueve tareas.
- **El dashboard solo marca/desmarca**: crear, editar y borrar se quedan en el canal, para que el
  nivel de arriba no tenga que elegir un canal destino ni dudar dónde escribe.
- **Una sola fila compartida** (`TaskEntry`) y una sola lógica (`tasks.js`) entre las dos pantallas:
  marcar en un lado y en el otro es literalmente la misma escritura.
- **`lastDoneAt` por día local**, no un contador ni un `doneAt` que haya que limpiar: no hace
  falta ningún proceso para que una tarea diaria vuelva a estar pendiente.
- **Sin campo de orden**: el orden es slot y después fecha de creación. Reordenar a mano no se
  pidió; si hace falta, se agrega después sin migrar nada.
