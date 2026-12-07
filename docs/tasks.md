# Tareas por canal: la lista de pendientes del canal

La sección `Tasks` del canal dejó de ser un `SOON`: ahora es una **lista de pendientes que
Arturo marca a mano**. Cada tarea tiene un **título**, **cuándo toca** (mañana, tarde o diaria)
y su **estado del día** con la fecha. Las tareas viven **en el canal**, no en una colección
global.

Esto es solo un checklist. La sección **no genera carruseles, no automatiza nada y no conecta
ningún agente**: registrar una tarea no dispara ningún trabajo, y marcarla como hecha solo
escribe una fecha.

## Dirección y pantalla

| Dirección | Pantalla |
| --- | --- |
| `/channel/<id>/tasks` | Sección `Tasks` del canal (antes `SOON`) |

El menú del canal ya listaba `Tasks`; ahora abre su propia pantalla, igual que
`Reference accounts`, `Products` e `Identity`. La sección se ve bien a 375×667: una columna,
filas que envuelven, campos a todo el ancho y áreas tocables de 44 px.

El `Tasks` del **dashboard** sigue siendo un `SOON`: la lista conjunta de todos los canales
todavía no está definida.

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

## Qué se puede hacer en la sección

- **Crear** una tarea con su título y su cuándo.
- **Marcar/desmarcar hecha**: la fila se queda donde está y cambia su marca y su estado.
- **Editar** el título y el cuándo en la propia fila.
- **Eliminar** una tarea (con confirmación).

La lista se pinta por slot —mañana, tarde, diaria— y dentro de cada slot por fecha de creación,
así que una tarea nueva cae al final de su grupo. El badge del encabezado cuenta las que siguen
**pendientes hoy**.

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
  conserva fecha y marcado, reseteo diario, orden de la lista y copy en los tres idiomas.
- `tests/rules.test.js` — tarea válida aceptada; slot desconocido, título vacío y fechas no texto
  rechazados; Bob y el anónimo no leen, escriben ni borran.
- `node qa/tasks.mjs` — navegador real a 375×667 con una cuenta y dos canales desechables:
  crea las dos tareas de carrusel de Totocha y las dos de Hamaca Azul, marca una como hecha y la
  recarga, desmarca, edita título y cuándo, agrega y borra una tarea y lee el copy en en/es/ja.
  Deja las capturas en `/root/.cache/ttchop3-tasks/`.

## Decisiones de esta entrega

- **Lista plana con pastilla de slot**, no grupos con encabezado: menos estados vacíos y la
  fila dice su cuándo sin depender de dónde está.
- **`lastDoneAt` por día local**, no un contador ni un `doneAt` que haya que limpiar: no hace
  falta ningún proceso para que una tarea diaria vuelva a estar pendiente.
- **Sin campo de orden**: el orden es slot y después fecha de creación. Reordenar a mano no se
  pidió; si hace falta, se agrega después sin migrar nada.
- **El `Tasks` del dashboard sigue en `SOON`**: la lista conjunta no está definida y agregarla
  ahora obligaría a decidir cómo se combinan los canales.
