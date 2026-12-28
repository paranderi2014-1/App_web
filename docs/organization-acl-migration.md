# REM-26 — Diseño de ACL e invitaciones multiestudio

Estado: **diseño documentado; migración de rutas no autorizada por esta REM**.
Base revisada: `firestore.rules` en el commit `c2fd848ccc434d88d194e6c1a588293eb7a61b59`.

## 1. Estado actual comprobado

- Las colecciones personales bajo `users/{uid}` validan `ownerId == request.auth.uid`; el aislamiento efectivo es por usuario.
- `orgId` se guarda en varios documentos, pero no convierte por sí solo el documento personal en un recurso compartido del estudio.
- Las reglas contienen primitivas `isOrgMember(orgId)`, `getOrgMemberRole(orgId)` e `isOrgAdmin(orgId)`, que consultan `organizations/{orgId}/members/{uid}`.
- No debe inferirse que todas las rutas actuales aplican autorización multiusuario solo porque exista `orgId` o el helper de membresía.
- No se migran rutas ni se debilitan las reglas personales en esta etapa.

## 2. Modelo objetivo

### Membresía
Documento canónico: `organizations/{orgId}/members/{uid}`.

Campos mínimos:
- `uid`, `email`, `displayName`
- `role`: `owner | admin | abogado | asistente | lectura`
- `status`: `active | suspended`
- `joinedAt`, `invitedBy`

La pertenencia se considera válida solo si el documento existe, el UID coincide y `status == active`. La organización debe existir y no estar suspendida.

### Invitaciones
Colección: `organizations/{orgId}/invites/{inviteId}`.

Campos mínimos:
- `tokenHash` (nunca almacenar el token de aceptación en claro)
- `emailNormalized`, `role`, `status`
- `createdBy`, `createdAt`, `expiresAt`
- `acceptedBy`, `acceptedAt`

Reglas: token aleatorio de un solo uso; caducidad obligatoria; correo invitado coincidente con la cuenta autenticada; revocación por owner/admin; aceptación y creación de membresía mediante backend autorizado. No exponer tokens en logs, eventos ni URLs persistentes.

### Recursos compartidos
Las entidades compartidas deben llevar `ownerId` (autoría), `orgId` (ámbito), `createdAt` y `updatedAt`. La autorización se decide por membresía activa y rol, no por `ownerId` aislado ni por un `orgId` enviado por el cliente.

## 3. Matriz inicial de permisos

| Recurso/acción | owner | admin | abogado | asistente | lectura |
| --- | --- | --- | --- | --- | --- |
| Ver recursos compartidos del estudio | Sí | Sí | Sí | Según asignación | Sí |
| Crear expediente/documento/escrito | Sí | Sí | Sí | Según permiso explícito | No |
| Editar recurso propio o asignado | Sí | Sí | Sí | Según permiso explícito | No |
| Editar recurso ajeno | Sí | Sí | Según ACL del recurso | No por defecto | No |
| Aprobar escrito | Sí | Sí, si es revisor distinto | Revisor autorizado distinto del autor | No | No |
| Invitar o cambiar roles | Sí | Sí, excepto owner | No | No | No |
| Transferir/eliminar organización | Sí | No | No | No | No |
| Consultar auditoría administrativa | Sí | Sí | Según permiso | No | No |

Esta matriz es una política inicial de diseño. La aprobación profesional debe seguir separada de la mera pertenencia al estudio.

## 4. Secuencia de migración obligatoria

1. Inventariar todas las colecciones, rutas HTTP, consultas Firestore, WebSockets y tareas en segundo plano.
2. Definir para cada recurso si es personal, compartido o asignado; documentar propietario y organización canónica.
3. Implementar invitaciones server-side con token hash, expiración, uso único y auditoría sin contenido jurídico.
4. Incorporar reglas de membresía activa y permisos por rol; conservar denegación por defecto.
5. Migrar una colección a la vez. No mezclar en una misma etapa datos personales y compartidos.
6. Actualizar consultas para filtrar por `orgId` y comprobar membresía en servidor; el ID de organización del body nunca constituye autorización.
7. Añadir índices necesarios y migración idempotente con reporte de registros huérfanos o ambiguos.
8. Mantener rutas personales anteriores hasta completar reconciliación; no habilitar lectura cruzada durante migración.
9. Ejecutar pruebas con dos UID de organizaciones distintas, roles y recursos asignados/no asignados antes de habilitar cada colección.

## 5. Pruebas de aislamiento exigidas antes de migrar

- UID A, organización A: lectura y escritura permitidas según rol.
- UID B, organización B: denegación absoluta sobre recursos A, incluso con `orgId` manipulado.
- Usuario no miembro: denegación de lectura, escritura, búsqueda, exportación y descarga.
- Miembro suspendido: denegación inmediata.
- Asistente: acceso solo a expedientes/documentos asignados.
- Lectura: lectura sin mutaciones.
- Invitación expirada, revocada, usada o correo no coincidente: rechazo.
- Aprobador igual al autor: rechazo.
- WebSocket, API REST, descargas y consultas RAG: mismo aislamiento que Firestore.

## 6. Límites de esta REM

No se crean invitaciones, membresías ni rutas nuevas; tampoco se cambian reglas, datos o índices. La implementación requiere revisar el inventario de rutas y disponer de una estrategia de migración/backfill. El despliegue de reglas y la activación multiestudio quedan fuera de esta etapa.
