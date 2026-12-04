# ttchop3

Nueva webapp para organizar contenido para redes sociales. Fase 0: preparación técnica; todavía no hay login, dashboard ni operaciones sobre datos.

## Desarrollo

Requiere Node.js >=22.12 (verificado con Node 24) y npm.

```sh
npm ci
# En una instalación nueva, copiar .env.example a .env y completar localmente.
# Nunca imprimir, subir ni versionar el .env real.
npm run dev
npm test
npm run build
npm run preview
```

Vite carga las seis variables `VITE_FIREBASE_*` de `.env` al construir. El cliente valida que estén presentes y que el proyecto sea `ttchop3`; solo muestra el projectId. La configuración pública del SDK viaja necesariamente en el bundle, pero ni `.env` ni `dist` se versionan. No poner credenciales privadas ni claves de servidor en variables `VITE_*`.

`src/lib` contiene la inicialización de Firebase y su validación, `src/pages` las pantallas, y `tests` las pruebas sin credenciales reales. React 19 + Vite + Firebase 12, construido desde cero. Inglés por defecto y selector de español/japonés.

## Firebase y seguridad

- `.firebaserc`: proyecto `ttchop3`; hosting fijado explícitamente al sitio `ttchop3`.
- `firebase.json`: publica `dist`, con rewrite SPA a `index.html` y referencias a ambas reglas.
- Firestore `(default)` ya existía en `nam5`; no se recreó ni cambió su ubicación.
- Authentication: correo/contraseña habilitado, `passwordRequired: true`; dominio `ttchop3.web.app` autorizado y verificado por lectura posterior de la API. No se crearon usuarios de prueba.
- Firestore y Storage niegan TODAS las lecturas/escrituras del cliente durante Fase 0, incluso autenticadas. Esto evita abrir datos entre usuarios o inventar el esquema de permisos antes de Fase 2. La siguiente fase con datos debe permitir únicamente acceso autenticado y aislado por propietario.
- Los dominios de Auth no sustituyen las reglas de seguridad. Las credenciales administrativas omiten las reglas del cliente.

## Despliegue

Solo con autorización explícita y siempre especificando el proyecto:

```sh
npm run build
firebase deploy --project ttchop3 --only hosting,firestore:rules --non-interactive
```

Sitio: https://ttchop3.web.app

Storage todavía no tiene bucket configurado: intentar desplegar `storage.rules` devuelve `Firebase Storage has not been set up on project 'ttchop3'`. El archivo restrictivo está versionado y referenciado, pero NO está publicado. No se creó un bucket, no se vinculó facturación ni se eligió una región por cuenta propia. Cuando se autorice y configure Storage:

```sh
firebase deploy --project ttchop3 --only storage --non-interactive
```

## Verificación de Fase 0

- `npm test` y `npm run build` exitosos; `npm audit`: cero vulnerabilidades.
- Override de `@grpc/grpc-js` a `^1.13.6` para corregir los avisos transitivos del SDK Firebase sin bajar de Firebase 12.
- Sitio, JS/CSS y ruta SPA profunda responden HTTP 200.
- Navegador real: muestra el projectId `ttchop3`; selector de los tres idiomas funcional.
- Reglas de Firestore publicadas: contenido remoto comparado con `firestore.rules`; lectura anónima devuelve 403 `PERMISSION_DENIED`.
- `.env` permanece ignorado; solo se versionan fuentes, configuración sin valores reales y lockfile.

Pendiente: bucket/región de Storage y publicación de sus reglas. Login corresponde a Fase 1; esquema de datos y permisos por usuario a Fase 2. La ficha y parámetros de publicaciones siguen pendientes de definición en el plan interno. No se llamaron APIs de generación ni se tocaron otros proyectos/repositorios.
