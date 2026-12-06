# Direcciones persistentes del workspace

La URL es la fuente de verdad de los tres niveles. `src/lib/routing.js` contiene
el parser y el generador de direcciones; Workspace usa `pushState` y escucha
`popstate`. No se añadió un router ni dependencias. El idioma sigue en
localStorage. No se modificaron CSS, firebase.json, reglas ni otros proyectos.

## Esquema final

| Dirección | Lugar |
| --- | --- |
| `/` | Dashboard |
| `/channels` | Canales del dashboard |
| `/tasks` | Tareas del dashboard, SOON |
| `/analytics` | Reserva de analíticas del dashboard |
| `/settings` | Configuración del dashboard, SOON |
| `/channel/<id>` | Canal, Overview |
| `/channel/<id>/publications` | Publicaciones |
| `/channel/<id>/references` | Cuentas de referencia, desplegadas |
| `/channel/<id>/products` | Productos del canal (top + ideas), ver `docs/products.md` |
| `/channel/<id>/tasks` | Tareas del canal, SOON |
| `/channel/<id>/identity` | Formulario existente de identidad e imágenes |
| `/channel/<id>/settings` | Configuración del canal, SOON |
| `/channel/<id>/publication/<pid>` | Contenido y Production Pipeline |

Se conserva el layout por secciones y su overview compacto, sin rediseñar.
La dirección restaura la selección activa, abre las referencias o el formulario
de identidad y lleva a la sección correspondiente después de cargar los datos.
Los botones SOON que quedan (`Tasks`, `Settings`) siguen deshabilitados; sus enlaces
profundos muestran un aviso explícito de sección no disponible. `Products` dejó de ser
SOON: tiene su propia pantalla (ver `docs/products.md`).

Auth conserva la dirección mientras muestra login; Workspace solo se monta tras
iniciar sesión. Una dirección desconocida o un ID inexistente/borrado vuelve a `/`
con un aviso traducido. Se reemplaza la entrada inválida de history para no crear
un bucle al pulsar Atrás. El aviso permanece hasta otra navegación.

No se decide que un ID fue borrado a partir de listas vacías iniciales/cacheadas.
Se esperan snapshots de servidor y, si falta el destino en la lista, se confirma
su existencia con lectura directa al servidor. Esa comprobación se cancela cuando
cambia la ruta: evita redirecciones obsoletas y la carrera guardado/listener al
crear publicaciones. Los errores de conexión se muestran, no se confunden con
un borrado. Los módulos y los borradores no guardados no se agregaron a la URL;
el esquema identifica el contenido, como pide el plan.

## Verificación ejecutada

Contra preview del build y, después del deploy, contra https://ttchop3.web.app:

- `npm test`: 43 pasan, 0 fallan; la suite de reglas se omite deliberadamente aquí.
- `npm run test:rules`: suite de aislamiento pasa en `demo-ttchop3` con emulador.
- `npm run build`, `npm run format:check`, `git diff --check`: correctos.
- `npm run test:live`: regresión completa aprobada en preview y Hosting. Incluye
  tres niveles, menús, pipeline de 17 módulos, validaciones, duplicados, conflictos,
  acciones externas, aislamiento, idiomas, cuatro imágenes realmente subidas y
  persistidas al recargar, tres badges de plataforma y fallback por inicial.
- `node qa/routing.mjs`: 13 direcciones con captura antes/después de refresh en
  375×667, 390×844, 1440×900 y 1280×578; 52 recargas verificadas. Comprueba URL,
  selección activa, ámbito del pipeline y ausencia de overflow horizontal.
- La misma suite prueba Atrás/Adelante desde menús/contenido, drawer móvil,
  enlace profundo en pestaña nueva, login desde contenido conservando destino,
  idioma persistente, canal/publicación inexistente y enlaces de ambos tras borrado.
- 117 registros de URL/captura en el manifest de Hosting. Son fixtures QA,
  no métricas de negocio. Cuentas y documentos desechables eliminados y verificados;
  las dos cuentas que quedaron de ejecuciones fallidas también se limpiaron,
  con lectura posterior y cero cuentas QA de esta ejecución restantes.

Repetir con `node qa/routing.mjs`. Variables opcionales: `QA_URL` y
`QA_ROUTING_DIR`. Credenciales QA solo en memoria; no se guardan sesiones/traces.

## Evidencia

En vps-projects:

- `/root/.cache/ttchop3-routing-hosting/urls.json`
- `/root/.cache/ttchop3-routing-hosting/route-<índice>-before-<ancho>x<alto>.png`
- `/root/.cache/ttchop3-routing-hosting/route-<índice>-refresh-<ancho>x<alto>.png`
- `/root/.cache/ttchop3-routing-hosting/history-*.png`
- `/root/.cache/ttchop3-routing-hosting/mobile-history-*.png`
- `/root/.cache/ttchop3-routing-hosting/new-tab-deep-link-390x844.png`
- `/root/.cache/ttchop3-routing-hosting/deep-link-login-375x667.png`
- `/root/.cache/ttchop3-routing-hosting/deep-link-after-login-375x667.png`
- `/root/.cache/ttchop3-routing-hosting/invalid-*.png`
- `/root/.cache/ttchop3-routing-hosting/deleted-*.png`
- `/root/.cache/ttchop3-routing-hosting.log`
- `/root/.cache/ttchop3-routing-regression.log`

Índices 0–12: `/`, channels, tasks, analytics, settings, canal Overview,
publications, references, products, tasks del canal, identity, settings del canal,
contenido. El manifest registra las direcciones exactas y captura correspondiente.

Copia de capturas, manifest y logs en vps-tools:
`/root/ttchop3-routing-evidence/`. Se verificó programáticamente que los 117
registros tienen su captura y que cada tamaño contiene las 13 recargas.

## Despliegue y pendientes

Solo `firebase deploy --project ttchop3 --only hosting --non-interactive`.
La regresión y las 13 rutas se repitieron con éxito contra Hosting después.
No se leyeron/imprimieron valores de `.env`: únicamente Vite lo consumió al
construir. Sin APIs de generación ni gasto de créditos. Sin nuevas dependencias.

Sin pendientes funcionales de rutas. Sigue el aviso previo de Vite por chunk del
workspace >500 kB. Los menús SOON siguen pendientes de su fase del plan.
