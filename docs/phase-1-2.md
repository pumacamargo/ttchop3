# Fases 1 y 2: entrega y decisiones

Verificación realizada el 2026-12-04 en `https://ttchop3.web.app`.
La fuente de requisitos sigue siendo el plan de Arturo, secciones 1–9; este documento
registra la implementación, no reemplaza ni modifica ese plan.

## Subtareas verificadas

1. Auth: registro, login, logout y persistencia tras recargar. Una ruta SPA profunda sin
   sesión muestra login y no expone navegación ni datos. Panel de 16 módulos, con los
   cuatro obligatorios diferenciados. Inglés, español y japonés.
2. Canales: alta, edición y baja; nombre, plataforma TikTok, logo por ruta/URL, colores y
   tipografías. Perfil mínimo `users/{uid}` con correo de Auth y fecha, sin roles.
3. Referencias: alta, edición y baja, URL HTTP(S), plataforma y tags como lista. La prueba
   del navegador registra tres referencias, una por plataforma, y modifica sus tags.
4. Publicaciones: alta vacía con defaults, edición de parámetros 1–8, estados de módulos,
   registro mínimo 9–16, validación de inputs/productos y duplicado. Se guardan metadatos,
   no archivos de video. Los datos estructurados usan listas JSON con ejemplos.
5. Guardado y auditoría: documento + revisión atómicos. Historial consultable. Control
   optimista de revisiones: un cambio remoto deja visible el borrador local y un guardado
   obsoleto no pisa el trabajo del otro participante. Baja limpia hijos en lotes acotados,
   dejando el padre para el final para poder reintentar una operación interrumpida.
6. Agente: acciones compartidas UI/CLI para crear, llenar un módulo y duplicar. Adaptador
   externo con ID token del usuario y reglas de propietario; sin Admin ni ejecución.
7. Firestore: usuario aislado por UID en cada nivel; validación estructural de módulos,
   obligatorios no omitibles y rutas no reconocidas denegadas. Storage sigue cerrado.

## Evidencia reproducible

- `npm test`: 19 pruebas aprobadas; la prueba de reglas se omite deliberadamente fuera
  del emulador. No hay fallos.
- `npm run test:rules`: suite de aislamiento aprobada en `demo-ttchop3`. Incluye anónimo,
  Alice y Bob, lecturas/listados/escrituras/borrados, revisiones, guardado atómico, hijos
  huérfanos rechazados y documentos de módulos malformados rechazados. Los mensajes
  `PERMISSION_DENIED` son los rechazos esperados de las aserciones negativas.
- `npm run format:check`: aprobado. `git diff --check`: sin errores.
- `npm run build`: aprobado; carga diferida del workspace, sin aviso de chunks >500 kB.
- `npm audit --omit=dev`: cero vulnerabilidades; la instalación completa también informó cero.
- `npm run test:live`: aprobado contra Hosting y Auth/Firestore reales de ttchop3.
  Registra dos usuarios desechables, comprueba los tres idiomas y persistencia, crea un
  canal con identidad, tres referencias y tres proyectos de prueba; recorre módulos
  1–8/13/15, valida inputs y JSON incorrectos, aporta un archivo para omitir el módulo 2,
  duplica y verifica trabajo conservado y datos de publicación vacíos.
- En vivo, el segundo usuario recibe 403 al leer, actualizar y borrar el canal del primero;
  el anónimo también recibe 403. La prueba no usa privilegios administrativos para ello.
- En vivo, el adaptador externo crea/completa/duplica proyectos y verifica por lectura
  posterior el documento y su revisión. También se ensaya un conflicto externo frente a
  un formulario con cambios locales, comprobando que no se sobrescribe el dato remoto.
- Escritorio y móvil de 390 px verificados; sin desbordamiento horizontal de la página.
  Capturas de prueba fuera del repo: `/root/.cache/ttchop3-desktop-qa.png` y
  `/root/.cache/ttchop3-mobile-qa.png`, en vps-projects.
- Contenido de reglas publicado comparado exactamente con `firestore.rules` mediante
  lectura de la release remota. Se desplegaron solo Hosting y reglas de Firestore.
- Al terminar se eliminaron cuentas y metadatos desechables. Una comprobación posterior
  encontró cero cuentas QA sobrantes. Las cuentas temporales de ejecuciones fallidas
  también se limpiaron y se verificó su ausencia.

Las pruebas son datos sintéticos identificados como QA, no publicaciones reales ni una
aceptación de contenido de negocio. No se usaron videos pesados ni APIs de generación.
El `.env` real no se leyó, imprimió, copió ni versionó; solo lo consumió Vite al construir.

## Decisiones provisionales, pendientes de confirmar

- Defaults editables: video, 1080x1920, 9:16, contenido en español; duración sin fijar.
  El idioma de interfaz sigue siendo inglés por defecto, independiente del contenido.
- Logo por ruta/URL y portada por URL mientras no exista bucket autorizado. No crear un
  bucket, elegir región, activar facturación ni abrir Storage de forma implícita.
- Editor inicial de JSON con ejemplos para tomas, guiones por línea, versiones,
  grabaciones, mapas e intervalos. Evita inventar un editor audiovisual o ejecutar módulos.
- Módulo 13: se aportan explícitamente rutas/notas de los inputs usados y la ruta final;
  no se fuerzan todos los opcionales ni se inventa una matriz de render aún no definida.
- Módulo 15: borrador equivale a sin publicar; completar exige URL HTTP(S), registra
  publicado y sincroniza los campos de publicación. Volver a borrador limpia esos campos.
- En el duplicado también se limpian costos para no atribuir gastos previos a una nueva
  variación. Se conservan estados del trabajo copiado; módulos 15/16 vuelven a pendientes.
  El nuevo proyecto inicia su propio historial. No se añadió el check sugerido de módulos
  desde cero: es opcional, y las publicaciones vacías ya cubren ese caso.
- El registro de revisiones es para revisión del trabajo, no una bitácora legal inmutable.
  Su propietario puede borrar sus propios datos. El agente usa la misma identidad y
  permisos del usuario, sin inventar un sistema de roles ni endpoint público.

## Qué falta y qué necesita Arturo

La Fase 1 está terminada. El núcleo solicitado de la Fase 2 está funcionando, pero no se
marca cerrada por completo hasta resolver:

1. Autorizar/configurar Storage para portadas: confirmar bucket/región y, si Firebase lo
   exige, la facturación. Después implementar subida pequeña de imagen con reglas por UID
   y tipo/tamaño, desplegar Storage y verificarlo. No subir videos al bucket.
2. Revisar con Arturo los defaults y las decisiones provisionales anteriores.
3. Aceptación real: crear su canal, tres referencias y tres publicaciones reales. No se
   inventaron sus productos, rutas NAS, identidad visual ni datos comerciales.
4. Definir los parámetros detallados de 9–16 cuando corresponda. El módulo 16 espera la
   futura extensión; no se añadió captura manual de métricas contra lo indicado en el plan.

El dashboard con filtros/resultados y la extensión siguen siendo fases 3–5; no se
implementaron fuera de alcance. No se tocaron otros proyectos Firebase ni otros repos.
