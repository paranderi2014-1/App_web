# Especificación de seguridad — Lex IA Paraguay

**Estado documental:** actualizada el 26-12-2026 contra `firestore.rules`, `storage.rules` y las pruebas versionadas.  
**Proyecto Firestore:** `lexia-paraguay-saas`. Las reglas e índices de Firestore fueron desplegados y el usuario confirmó `Deploy complete!` el 26-12-2026. Esto acredita el despliegue, no sustituye las pruebas de integración en producción.

## 1. Principios obligatorios

- Denegación por defecto en Firestore y Storage.
- Toda operación de datos personales requiere identidad Firebase autenticada y correo verificado.
- Los documentos de `/users/{uid}/...` solo son accesibles por el mismo UID.
- `ownerId`, `uid`, `orgId` y `createdAt` son inmutables donde así lo establecen las reglas.
- Los campos desconocidos quedan rechazados mediante `hasOnly`; las actualizaciones limitan sus claves modificables con `affectedKeys().hasOnly()`.
- Los IDs, textos, arrays, mapas y archivos tienen límites de tamaño y formato.
- Las membresías de organizaciones se comprueban en vivo en el backend; no se confía en claims de organización potencialmente obsoletos.
- Nunca habilitar facturación, modelos pagos, Storage o servicios de costo desde CI.

## 2. Colecciones Firestore protegidas

| Ruta | Acceso principal |
| --- | --- |
| `users/{uid}/profile/{docId}` | Propietario; singleton `info`. |
| `users/{uid}/chats/{chatId}` | Propietario; campos y contador validados. |
| `users/{uid}/chats/{chatId}/messages/{messageId}` | Propietario; requiere chat padre y bloquea mensajes huérfanos. |
| `users/{uid}/documents/{documentId}` | Propietario; límites de metadatos, arrays y texto. |
| `users/{uid}/documents/{documentId}/qa/{qaId}` | Propietario; requiere expediente padre. |
| `users/{uid}/drafts/{draftId}` | Propietario; contenido limitado a 50.000 caracteres. |
| `users/{uid}/corpus/{corpusId}` | Propietario; notas y cláusulas propias. |
| `users/{uid}/researches/{researchId}` | Propietario; investigación web/profunda. |
| `users/{uid}/visuals/{visualId}` | Propietario; registros de visualizaciones. |
| `users/{uid}/voiceSessions/{sessionId}` | Propietario; transcripciones limitadas. |
| `users/{uid}/calculations/{calcId}` | Propietario; cálculos laborales y procesales. |
| `organizations/{orgId}` | Miembros verificados; administración restringida a owner/admin. |
| `organizations/{orgId}/members/{uid}` | Miembros; altas y cambios de rol sujetos a RBAC e invariantes. |
| `organizations/{orgId}/auditLogs/{logId}` | Miembros; escritura inmutable, sin update/delete. |
| `organizations/{orgId}/usage/{monthKey}` | Miembros; contadores no negativos y monótonos. |

## 3. Invariantes de organizaciones

- El propietario de una organización no puede ser sustituido ni degradado.
- La lista `memberUids` y `memberCount` deben permanecer sincronizados mediante transacciones Firestore para altas y bajas, evitando carreras entre administradores.
- La creación inicial de organización y su miembro owner se realiza en una operación atómica.
- Un administrador no puede crear otro owner ni modificar la membresía del propietario. La interfaz de Cuenta permite agregar miembros por UID, cambiar roles y revocar acceso; no envía invitaciones por correo.
- El borrado de un miembro requiere que ya no figure en `memberUids`.
- El espacio personal `personal_{uid}` pertenece exclusivamente al UID autenticado.
- Los registros de auditoría son append-only.
- Los documentos y expedientes actuales permanecen bajo `users/{uid}`; no se comparten automáticamente entre miembros de un estudio. Compartirlos requiere un diseño RBAC y reglas específicas, no una relajación de las reglas actuales.

## 4. Archivos y Storage

- Backend: máximo 20 MB por archivo; validación de extensión, MIME y magic bytes; protección de archivos OOXML contra ZIP bombs.
- Firestore almacena metadatos y vistas previas, no debe suponerse que conserva el binario original.
- `storage.rules` define rutas privadas por UID y límites de tamaño/tipo.
- **Storage no se considera inicializado, habilitado ni desplegado**. No desplegar sus reglas ni activar el bucket sin autorización específica y verificación de costos.

## 5. API y WebSockets

- Las rutas de IA requieren Firebase ID Token, correo verificado y rate limiting.
- Las organizaciones no se autorizan solo con claims: el backend consulta la membresía actual en Firestore mediante el token del usuario.
- El chat jurídico recupera semánticamente hasta cinco fichas del corpus paraguayo curado (26 normas/fuentes) y las incorpora como contexto de sistema; el contexto se presenta como referencia, no como prueba de vigencia. Si embeddings falla, el chat continúa sin RAG y debe declarar lo no verificado.
- WebSockets exigen Origin válido y primer mensaje de autenticación; el token no se transmite por query string.
- Límites de payload, sesiones por IP/UID, duración y frecuencia de mensajes.
- Las claves Gemini son exclusivamente de servidor y nunca deben aparecer en el bundle del cliente.
- El último UID autenticado se conserva como marcador local al cerrar sesión; si la siguiente cuenta tiene otro UID, se termina Firestore, se limpia IndexedDB y se recarga antes de cargar sus datos.
- Los límites de rate limiting y el registro de propiedad de Deep Research están en memoria de proceso; no son compartidos entre réplicas y el registro de Deep Research se pierde al reiniciar. No escalar horizontalmente estas funciones como si fueran persistentes hasta implementar almacenamiento compartido y probarlo.

## 6. Casos negativos obligatorios

Los siguientes casos deben fallar con `PERMISSION_DENIED` o rechazo equivalente:

1. Lectura/escritura sin autenticación.
2. Acceso de un usuario a `users/{otroUid}/...`.
3. Listado de expedientes de otro usuario.
4. Escritura de usuario con correo no verificado.
5. Suplantación de `ownerId` o `uid`.
6. Campos extra no permitidos en creación o actualización.
7. Alteración de `createdAt`, `ownerId` u otros campos inmutables.
8. IDs inválidos o superiores al límite.
9. Textos, arrays, mapas o archivos que excedan límites.
10. Creación de mensajes sin chat padre.
11. Acceso a una organización por persona que no es miembro.
12. Escalada de privilegios o alteración del owner.
13. Modificación o borrado de audit logs.
14. Decremento o falsificación de contadores de uso.
15. Lectura/escritura de rutas no declaradas.

## 7. Comandos de validación

```bash
npm run lint
npm test
npm run build
npm run test:rules
```

`npm run test:rules` inicia Firebase Emulator Suite para Firestore y Storage. Estas pruebas no despliegan reglas en Firebase real. El workflow de GitHub Actions debe ejecutar validaciones y emuladores solamente; nunca debe desplegar reglas, publicar servicios ni activar facturación.

## 8. Pendientes explícitos

- Persistir rate limits y propiedad de Deep Research si se requiere operar con múltiples instancias.
- Completar invitaciones por correo con aceptación verificable de la cuenta correspondiente; la administración actual exige UID de Firebase y no envía invitaciones.
- Diseñar almacenamiento compartido por organización si el producto decide compartir expedientes.
- Habilitar Storage únicamente con decisión expresa, presupuesto y pruebas de seguridad.
- Ejecutar pruebas reales de autenticación Google, Gemini, CRUD, cambio de cuenta y aislamiento entre dos cuentas antes de publicar.


## 9. Modo privado de documentos y espacio de trabajo local (31-12-2026)

- `ALLOW_EXTERNAL_DOCUMENT_AI` debe permanecer en `false` por defecto. El middleware `requireExternalDocumentAi` bloquea con HTTP 503 y código `PRIVATE_DOCUMENT_MODE` los endpoints de análisis, indexación, reindexación, preguntas documentales, generación de borradores, análisis de demandas y búsqueda semántica.
- `store:false` no se considera una medida que impida la transmisión del contenido al proveedor; por eso el bloqueo se aplica antes de ejecutar el procesamiento externo.
- La habilitación externa requiere decisión expresa del operador y cambio de configuración del servidor. No se habilita desde el navegador.
- Los registros ya existentes de documentos, resúmenes, vistas previas, QA, fragmentos RAG y metadatos siguen almacenándose en Firestore según el diseño anterior. Firestore Rules limita el acceso por propietario, pero **no constituye cifrado de extremo a extremo**. Esta rama no cifra retroactivamente los registros existentes ni altera Firebase.
- El nuevo espacio de trabajo privado almacena cronología, matriz de hechos, matriz de pruebas, texto extraído y comparaciones en IndexedDB local cifrado con AES-GCM. La clave no exportable queda en el mismo navegador. No existe sincronización entre dispositivos. La recuperación depende de un respaldo cifrado exportado y de su contraseña; sin respaldo o sin contraseña, los datos no pueden recuperarse.
- La extracción local admite DOCX, XLSX, PPTX, TXT y CSV. PDF se procesa con una heurística limitada; no incluye OCR para documentos escaneados. No se incorpora un modelo LLM local; las operaciones que requieren IA externa permanecen bloqueadas.
- La comparación documental usa una subsecuencia común más larga (LCS) para respetar orden y multiplicidad de líneas, con una estrategia lineal de coincidencias ordenadas para entradas extensas. Sigue siendo textual y orientativa; las huellas SHA-256 identifican el texto extraído, pero no acreditan autenticidad, integridad del original, firma, admisibilidad ni adulteración.
- El modo privado global bloquea chat general, asistente rápido, investigación externa (incluidas verificaciones y monitor), generación de imágenes y conexiones de voz/traducción. Se habilita solo mediante ALLOW_EXTERNAL_AI_PROCESSING=true.
- El procesamiento documental conserva su control separado ALLOW_EXTERNAL_DOCUMENT_AI=true. Ambos valores permanecen false por defecto; activar uno no activa el otro.
- La asociación automática por número de expediente está deshabilitada tanto al guardar como al recuperar contexto de preguntas. El servidor RAG también exige un caseId idéntico para consultas con varios documentos, aunque sus números coincidan. La vinculación solo usa caseId; los documentos sin identidad previa pueden vincularse mediante selección expresa de un expediente maestro. Firestore impide cambiar o retirar un caseId ya asignado.
- La bóveda serializa escrituras, detecta conflictos entre pestañas mediante revisiones por expediente y bloquea escrituras cuando no puede descifrar un registro o falta la clave local. Incluye respaldo y restauración cifrados con contraseña independiente mediante PBKDF2 y AES-GCM; si la clave local se pierde, solicita confirmación antes de eliminar registros cifrados irrecuperables y restaurar el respaldo seleccionado. Perder la contraseña impide recuperar el respaldo.
- Los vencimientos mantienen la verificación profesional existente. Una fecha solo se marca verificada cuando el operador lo indica; el sistema no calcula ni certifica plazos procesales.
- CI comprueba type-check, pruebas unitarias, build, smoke test y reglas en Node 22.24.0 y Node 24. Las dependencias Firebase 13.5.1 conservan engines declarados `>=24.12.0`; la ejecución de la aplicación en Node 22 se considera comprobada por pruebas del proyecto, no una ampliación de soporte oficial de Firebase.
