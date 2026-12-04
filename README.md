# ttchop3

Webapp con su propio proyecto de Firebase.

## Configuracion

1. Copia la plantilla y completa tus valores:
   ```
   cp .env.example .env
   ```
2. `.env` no se sube al repositorio (esta en `.gitignore`). El repo es publico:
   no commitees valores reales.

Las variables del SDK cliente de Firebase son **publicas por naturaleza** (viajan en
el bundle del navegador). Lo que controla el acceso es:
- los **dominios autorizados** en Firebase Auth
- las **reglas de Firestore** y **Storage**

Ver `operations/ttchop-webapps.md` en la wiki interna para el detalle.
