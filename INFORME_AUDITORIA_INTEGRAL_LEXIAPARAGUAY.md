# INFORME DE AUDITORÍA TÉCNICA INTEGRAL — LEX IA PARAGUAY

> **Naturaleza del documento**: Auditoría técnica de **solo lectura** (no se modificó código, configuraciones, reglas, índices, dependencias ni datos).
> **Fecha de corte original**: 25 de diciembre de 2026 (`2026-12-25`). **Actualización operativa**: 26 de diciembre de 2026 (`2026-12-26`).
> **Regla de rigor**: Cada afirmación diferencia explícitamente entre **hechos comprobados** en los archivos/salidas del entorno, **resultados de ejecuciones previas** y **aspectos no verificables / inferencias**. No se incluyen claves API, tokens, contraseñas ni secretos.


### Actualización operativa 26-12-2026
- Firestore Rules e índices desplegados correctamente en `lexia-paraguay-saas`; no se volvió a desplegar desde GitHub.
- `server.ts` carga `dotenv/config` antes de inicializar clientes Gemini (commit `59fd739`).
- Se habilitó escritura GitHub para este repositorio y se trabaja exclusivamente sobre `main`.
- Se corrigieron scripts de ejecución y pruebas, nombre del paquete, README, especificación de seguridad y CI; se retiró el modelo no expuesto `gemini-4-neon`.
- Se corrigió el marcador de UID al cerrar sesión para que el cambio de cuenta sí active la limpieza de IndexedDB antes de cargar datos de otro usuario.
- Se corrigió la exportación de datos: ahora pagina colecciones completas e incluye mensajes de chats y preguntas/respuestas de expedientes.
- Se corrigió la supresión de cuenta: exige reautenticación Google antes de borrar y pagina chats, expedientes y visualizaciones para no dejar registros posteriores al primer lote.
- Se conectó RAG semántico al chat jurídico: recupera hasta cinco fichas del corpus oficial curado y las incorpora al contexto de sistema; si falla embeddings, el chat continúa sin ese contexto.
- Se reforzó la investigación web jurídica (`/api/research/web`): fecha de corte dinámica, jerarquía BACN/CSJ/Gaceta/SILpy/órgano competente, distinción entre sanción, promulgación, publicación y entrada en vigor, control de proyectos, jurisprudencia, modificaciones y abstención ante falta de evidencia.
- Se agregó filtro de enlaces citados para que el panel de investigación exponga únicamente HTTPS de dominios institucionales paraguayos admitidos; se informa cuando no hay fuentes oficiales recuperadas o se excluyen enlaces no oficiales. Esto no prueba por sí solo que cada cita dentro del texto sea correcta ni que el contenido esté consolidado.
- Se reforzó la instrucción del Chat Ley Py para usar búsqueda web (activada por defecto en la interfaz), priorizar fuentes primarias y no tratar el RAG local de 26 fichas como corpus exhaustivo ni como prueba de vigencia.
- La biblioteca de jurisprudencia oficial de CSJ y la base legislativa de CSJ existen y son públicas; su cobertura funcional dentro de LexIA todavía depende de la extracción web y no de una integración API institucional dedicada.
- Se amplió el corpus estático de 23 a 26 fichas y se reemplazaron tres enlaces raíz por fichas directas de BACN.
- Se implementó gestión de miembros de estudios por UID: alta transaccional, cambio de rol y revocación; las invitaciones por correo y la colaboración de expedientes siguen pendientes.
- Historial completo y trazable: commits sucesivos registrados en `main`; no se creó ninguna rama.
- **CI PASS** en el commit `3637540972f25a7ed4e989bc917cd5d5e6fb1b1e` (run #46, 26-12-2026): `npm ci`, `tsc --noEmit`, 16/16 pruebas unitarias, `vite build`, smoke test del servidor en modo producción y 15/15 pruebas de reglas en emuladores (12 Firestore + 3 Storage). [Ejecución verificable](https://github.com/paranderi2014-1/App_web/actions/runs/51917530748). El smoke test usa una clave Gemini ficticia y no acredita autenticación real de Google ni llamadas facturables a Gemini.
- **No autorizado/ejecutado**: activación de Storage, facturación, modelos pagos, publicación o cambios de datos de usuarios.

---

## 1. IDENTIDAD DEL PROYECTO

| Atributo | Valor comprobado | Fuente / Observación |
| :--- | :--- | :--- |
| **Nombre comercial / app** | `Lex IA Paraguay` | `metadata.json` (`name`), `index.html` (`<title>`) |
| **Nombre en `package.json`** | `lex-ia-paraguay` | `package.json` actualizado el 26-12-2026 |
| **Versión en `package.json`** | `0.0.0` (`private: true`, `"type": "module"`) | `package.json:3-5` |
| **Descripción** | Plataforma LegalTech especializada en derecho paraguayo con consultor jurídico, análisis de expedientes, redacción legal, investigación con fuentes oficiales, búsqueda semántica y traducción de voz en vivo. | `metadata.json:3` |
| **Applet ID (AI Studio)** | `35291e2d-5824-4462-879a-a65c54a6d115` | Contexto de plataforma |
| **Capacidades declaradas** | `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`; permiso de frame: `["microphone"]` | `metadata.json:4-5` |
| **Repositorio GitHub / Rama / Commit** | `paranderi2014-1/App_web` / `main` | Estado verificado mediante el conector GitHub; los cambios de esta actualización están confirmados en la rama principal. |
| **Entorno de ejecución** | Linux, Node.js `v22.24.0`, Bun `1.4.5`, Express `^4.21.2` + Vite `^8.3.0` en puerto `3000` | `node -v`, `bun -v`, `server.ts:50` |
| **URL de desarrollo** | `https://ais-dev-goaxra37j7yfma2igaxuuq-315980011142.us-east1.run.app` | Metadatos de sesión |
| **URL compartida (preview)** | `https://ais-pre-goaxra37j7yfma2igaxuuq-315980011142.us-east1.run.app` | Metadatos de sesión |
| **Usuario propietario reportado** | `paranderi2014@gmail.com` | Metadatos de sesión |
| **Estado general** | El informe original reportó build y pruebas previas; los resultados aún deben repetirse sobre el estado actual de GitHub. **Firestore Rules e índices sí fueron desplegados** en `lexia-paraguay-saas` el 26-12-2026 (`Deploy complete!`). Storage permanece sin habilitar deliberadamente. No se acreditó todavía un smoke test integral real ni despliegue público. | Actualización operativa del 26-12-2026; ver secciones 3, 8, 9 y 10 |

---

## 2. ARQUITECTURA COMPLETA

### 2.1 Stack tecnológico y versiones (`package.json`)

| Capa | Tecnología | Versión declarada |
| :--- | :--- | :--- |
| **Frontend UI** | React + React DOM | `^19.0.1` |
| **Bundler / Dev middleware** | Vite + `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` |
| **Estilos** | Tailwind CSS + `@tailwindcss/vite` + Autoprefixer | `^4.3.3` / `^4.3.3` / `^10.4.21` |
| **Lenguaje** | TypeScript + `tsx` | `^7.0.2` / `^4.21.0` |
| **Iconos y Markdown** | `lucide-react`, `react-markdown`, `remark-gfm` | `^0.546.0` / `^10.1.0` / `^4.0.1` |
| **Exportación documental** | `docx` (generación `.docx` nativa) | `^9.21.0` |
| **Backend HTTP / WS** | Express + `ws` + `multer` + `dotenv` | `^4.21.2` / `^8.23.4` / `^2.5.0` / `^17.2.3` |
| **Validación** | `zod` | `^4.6.7` |
| **Parsing de documentos** | `mammoth` (DOCX), `jszip` (XLSX/PPTX seguro) | `^1.13.1` / `^3.10.2` |
| **IA Generativa** | `@google/genai` (Interactions API + Embeddings + Live API `v1beta`) | `^2.4.0` |
| **Firebase Cliente / Admin** | `firebase` / `firebase-admin` | `^13.5.1` / `^14.7.0` |
| **Pruebas y Linting de reglas** | `@firebase/rules-unit-testing`, `eslint`, `@firebase/eslint-plugin-security-rules`, `node:test` | `^6.0.0` / `^10.17.0` / `^0.0.2` |
| **Build auxiliar** | `esbuild` | `^0.25.0` |

> **Observación de tamaño**: 35 archivos de código, reglas y pruebas suman **14.585 líneas** (`wc -l`).

### 2.2 Estructura exacta de carpetas y archivos

```text
/
├── .env.example
├── .firebaserc
├── bun.lock
├── eslint.config.mjs
├── firebase-applet-config.json
├── firebase-blueprint.json
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
├── firestore.rules.test.ts
├── index.html
├── metadata.json
├── package.json
├── security_spec.md
├── server.ts
├── storage.rules
├── storage.rules.test.ts
├── tsconfig.json
├── vite.config.ts
├── server/
│   ├── auth.ts
│   ├── gemini.ts
│   ├── legalCorpus.ts
│   └── security.ts
├── src/
│   ├── App.tsx
│   ├── firebase.ts
│   ├── index.css
│   ├── main.tsx
│   ├── types.ts
│   ├── assets/images/
│   │   ├── courthouse_architecture_1798179570241.jpg
│   │   ├── hero_legal_library_1798179570056.jpg
│   │   └── legal_desk_dossier_1798179570199.jpg
│   ├── components/
│   │   ├── AccountView.tsx
│   │   ├── CalculatorsView.tsx
│   │   ├── ChatView.tsx
│   │   ├── ConfirmDialog.tsx
│   │   ├── DocumentsView.tsx
│   │   ├── DraftsView.tsx
│   │   ├── ErrorBoundary.tsx
│   │   ├── ExportButtons.tsx
│   │   ├── MarkdownContent.tsx
│   │   ├── OverviewView.tsx
│   │   ├── ResearchView.tsx
│   │   ├── SemanticSearchView.tsx
│   │   ├── VisualsView.tsx
│   │   └── VoiceLiveView.tsx
│   └── utils/
│       ├── api.ts
│       ├── audio.ts
│       ├── export.ts
│       ├── firestoreSync.ts
│       ├── migration.ts
│       ├── paraguayLegal.ts
│       └── storage.ts
└── tests/
    └── unit.test.ts
```

 > **Ausencias / límites**: existe `README.md` y se agregó `.github/workflows/ci.yml` para CI; no se acreditan pruebas E2E de navegador (Playwright/Cypress) ni `Dockerfile`. La integración de GitHub se realiza por conector, por lo que no se dispone de `.git/` local en este entorno.

### 2.3 Inventario y función de cada archivo importante

#### Backend (`server.ts` y `server/`)
| Archivo | Líneas | Función exacta |
| :--- | ---: | :--- |
| `server.ts` | 1.371 | Entry point Express + `http.Server` + `WebSocketServer`. Monta middlewares de seguridad (`trust proxy`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, validación `Origin`), rate limiters escalonados, endpoints `/api/*`, puentes WebSocket `/ws/live` y `/ws/translate`, Vite middleware en dev o `dist/` en producción (`PORT \|\| 3000`). |
| `server/auth.ts` | 299 | Carga `firebase-applet-config.json`, inicializa `firebase-admin/app`, verifica Firebase ID tokens (`verifyIdToken`), exige `email_verified === true`, valida membresía de organización **en vivo** contra la REST API de Firestore usando el Bearer token del propio usuario (`verifyLiveOrgMembership`, *fail-closed* sin confiar en claims obsoletos), expone `requireAuth`, `verifyBearerToken`, `paidModelsEnabled()`. |
| `server/gemini.ts` | 180 | Instancia dos clientes `@google/genai`: `ai` (Interactions + Embeddings) y `liveAi` (`apiVersion: "v1beta"` para Live API). Helpers: `extractFullOutputText`, `extractThoughtSummaries`, `extractSources` (filtra URLs con `isSafeHttpUrl`), `formatGeminiError`, `cosineSimilarity`, `isValidModelId`. |
| `server/legalCorpus.ts` | 335 | Catálogo normativo paraguayo estático (`PARAGUAY_LEGAL_CORPUS`, **26 normas**) con `id`, `citation`, `title`, `area`, `year`, `status`, `organ`, `statusNote`, `summary`, `sourceLabel`, `sourceUrl`. |
| `server/security.ts` | 544 | Rate limiter en memoria por ventana deslizante (`createRateLimiter`, `checkSlidingLimit`), validación estricta de `Origin` (`isAllowedOrigin`), registro de propiedad de sesiones Deep Research en memoria con TTL 24h (`registerResearchOwner`, `verifyResearchOwner`), validación de archivos por extensión + MIME + magic bytes (`validateDocumentFile`, `isPdfMagic`, `isZipMagic`, `looksLikeText`, `isAllowedMediaMagic`), defensa anti zip-bomb (`assertSafeZipArchive`: máx. 500 entradas / 50 MB), extractor seguro XML para XLSX (`extractTextFromXlsxSafe`) y esquemas Zod para todos los endpoints. |

#### Frontend (`src/`)
| Archivo | Líneas | Función exacta |
| :--- | ---: | :--- |
| `src/main.tsx` | 5 | Bootstrap React 19 con `createRoot`. |
| `src/App.tsx` | 1.550 | Shell principal, menú lateral + encabezado responsive, `NAV_ITEMS` (10 vistas), sincronización URL/History, estado de Auth Google, organizaciones, suscripciones en tiempo real a Firestore, cola offline (`pendingOps`), paginación por cursor, tema claro/oscuro (`lex_ia_py_theme`), carga de `/api/capabilities` y `/api/corpus`. |
| `src/firebase.ts` | 231 | Inicializa Firebase App, Firestore (`persistentLocalCache` + `persistentMultipleTabManager` con fallback), Storage y Auth (`browserLocalPersistence` + `GoogleAuthProvider` con `prompt: "select_account"`). Incluye `clearCacheIfAccountSwitched`, `clearCacheOnSignOut`, `formatFriendlyFirestoreError` y `testAuthenticatedConnection`. |
| `src/types.ts` | 307 | Tipos TypeScript compartidos (`AppView`, `OrgRole`, `SubscriptionPlan`, `Organization`, `OrgMember`, `AuditLogEntry`, `UsageSummary`, `ServerCapabilities`, `ChatThread`, `SavedDocumentRecord`, `SavedDraft`, `CustomSemanticDoc`, `LegalStatus`, `LegalCorpusItem`, `SemanticResultItem`, `SavedResearch`, `SavedVisual`, `SavedVoiceSession`, `SavedCalculation`, `PendingSyncOp`, `MigrationReport`). |
| `src/index.css` | — | Tailwind v4 (`@import "tailwindcss";`), `@custom-variant dark`, tokens `@theme` (Fraunces, Plus Jakarta Sans, IBM Plex Mono, `#162B4D`, `#9E1B32`, `#F6F7F9`), overrides `.dark` y tipografía `.legal-prose` + estilos `@media print`. |
| `src/components/OverviewView.tsx` | 353 | Panel principal editorial con hero, métricas dinámicas (consultas, expedientes, borradores, `corpusCount`), tarjetas de acceso rápido, marco normativo de referencia (10 normas) y actividad reciente. |
| `src/components/ChatView.tsx` | 729 | Consultor jurídico multi-turno por streaming SSE (`/api/chat`), selector de especialidad (7 roles), selector de modelo (2 gratuitos + 1 pago oculto/deshabilitado), toggle búsqueda web, renombrar/eliminar/buscar hilos, copiar/exportar y envío a Redactor legal. |
| `src/components/DocumentsView.tsx` | 624 | Carga de PDF/DOCX/XLSX/PPTX/TXT/CSV (máx. 20 MB), análisis estructurado JSON (`/api/documents/analyze`), subida opcional a Storage, preguntas de seguimiento (`/api/documents/ask`), renombrar/eliminar expedientes. |
| `src/components/DraftsView.tsx` | 440 | Redactor judicial/contractual (`/api/drafts/generate`) con 8 tipos documentales, modo rápido, vista previa/edición Markdown, persistencia, filtro, copia y exportación. |
| `src/components/ResearchView.tsx` | 554 | Investigación web fundamentada (`/api/research/web`) con 4 enfoques y panel de fuentes citadas; pestaña Deep Research (`/api/research/deep` + polling `/api/research/deep/:id`) con `deepThoughts`, `deepQueries` y `deepSources` (gateada cuando `paidModelsEnabled=false`). |
| `src/components/SemanticSearchView.tsx` | 514 | Búsqueda semántica y multimodal (`/api/search/semantic`), **Biblioteca jurídica oficial de referencia** (`/api/corpus` con filtros por estado y texto, sin requerir login) y CRUD de notas/cláusulas propias. |
| `src/components/VoiceLiveView.tsx` | 494 | Cliente WebSocket para voz conversacional (`/ws/live`) y traducción simultánea (`/ws/translate`) con captura PCM16 16 kHz, reproducción PCM, transcripción en vivo, guardado en Firestore y exportación. |
| `src/components/VisualsView.tsx` | 254 | Generación de diagramas/láminas legales (`/api/images/generate`, tamaños 1K/2K/4K, ratios 16:9/4:3/1:1/3:4), subida opcional a Storage y galería. Desactivada si `ENABLE_PAID_MODELS !== "true"`. |
| `src/components/CalculatorsView.tsx` | 663 | Calculadora laboral paraguaya (salario mínimo vigente e histórico, IPS 9%/16,5%, preaviso, indemnización, estabilidad 10 años, aguinaldo, vacaciones) y calculadora de plazos procesales (feriados Ley 7544/2025, Semana Santa, decretos trasladables, feria judicial CSJ de enero, plazo de gracia Art. 150 CPC), explicación IA (`/api/quick`) y guardado en Firestore. |
| `src/components/AccountView.tsx` | 537 | Gestión de perfil, conectividad, selector y creación de estudios/organizaciones, lectura de miembros/auditLogs/usage, migración resumible local → Firestore, reintento de cola offline, exportación JSON de todos los datos y eliminación de cuenta/datos. |
| `src/components/ExportButtons.tsx` | 57 | Botonera de exportación TXT, DOCX y PDF (vía impresión segura). |
| `src/components/MarkdownContent.tsx` | 35 | Renderizador `react-markdown` + `remark-gfm` con enlaces externos seguros (`rel="noopener noreferrer"`). |
| `src/components/ConfirmDialog.tsx` | 59 | Modal reutilizable de confirmación para borrados. |
| `src/components/ErrorBoundary.tsx` | 52 | Límite de errores React en español. |

#### Utilidades (`src/utils/`)
| Archivo | Líneas | Función exacta |
| :--- | ---: | :--- |
| `src/utils/api.ts` | 76 | `authenticatedFetch` (adjunta `Authorization: Bearer` + `x-org-id`), `getFreshIdToken`, `fetchServerCapabilities`, `buildWsEndpoint`. |
| `src/utils/audio.ts` | 91 | Conversión Float32 ↔ PCM16 Base64 y clase `PcmPlayer` (Web Audio API). |
| `src/utils/export.ts` | 202 | Exportación segura a TXT, DOCX (`docx` nativo), PDF vía `#lex-print-root` usando `textContent` (sin `innerHTML`) y JSON. |
| `src/utils/firestoreSync.ts` | 1.583 | Capa CRUD y suscripciones `onSnapshot` para las 15 rutas Firestore, `withRetry`, `writeBatch` atómico para chats+mensajes y orgs+miembros, subida/borrado opcional en Storage, logs de auditoría, métricas mensuales de uso, exportación y borrado total de cuenta. |
| `src/utils/migration.ts` | 228 | Resumen y migración idempotente/reanudable (`runResumableMigration`) de `localStorage` a Firestore con deduplicación (`partitionMigrationItems`) y checkpoint. |
| `src/utils/paraguayLegal.ts` | 385 | Constantes salariales/IPS, algoritmo de Pascua (Meeus/Jones/Butcher), feriados fijos + decretos 2025/2026, feria judicial de enero, `calculateParaguayLabor`, `calculateParaguayDeadline`. |
| `src/utils/storage.ts` | 175 | Persistencia local tipada (`localStorage`), cola offline (`pendingOps`), checkpoint de migración, decretos feriados extra y formateadores (`formatShortDate`, `formatGuaranies`, `formatBytes`). |

### 2.4 Mapa de endpoints HTTP y WebSocket (`server.ts`)

| Método / Ruta | Línea | Auth | Rate Limiter | Estado / Notas |
| :--- | ---: | :--- | :--- | :--- |
| `GET /api/health` | 238 | Pública | Ninguno | Responde `{ ok, timestamp }` |
| `GET /api/corpus` | 242 | Pública | Ninguno | Devuelve las 26 normas de `PARAGUAY_LEGAL_CORPUS` |
| `GET /api/capabilities` | 246 | Pública | Ninguno | Devuelve `paidModelsEnabled` y flags por módulo |
| `POST /api/chat` | 267 | `requireAuth` | `standardAiLimiter` (40/min user, 80/min IP) | SSE streaming, soporta `google_search` |
| `POST /api/quick` | 368 | `requireAuth` | `standardAiLimiter` | Explicación rápida con `gemini-3.5-flash-lite` |
| `POST /api/documents/analyze` | 399 | `requireAuth` | `heavyAiLimiter` (12/min user, 24/min IP) | Multer memoria 20 MB, salida JSON estructurada |
| `POST /api/documents/ask` | 541 | `requireAuth` | `standardAiLimiter` | Preguntas sobre expediente o texto extraído |
| `POST /api/drafts/generate` | 619 | `requireAuth` | `heavyAiLimiter` | Validación `DraftRequestSchema` |
| `POST /api/research/web` | 666 | `requireAuth` | `researchLimiter` (8/5 min user, 16/5 min IP) | `gemini-helium` + `google_search` |
| `POST /api/research/deep` | 723 | `requireAuth` | `researchLimiter` | Gateada (`403 PAID_MODEL_DISABLED` si flag off) |
| `GET /api/research/deep/:id` | 781 | `requireAuth` | `standardAiLimiter` | Ownership en memoria + gateada por flag pago |
| `POST /api/search/semantic` | 830 | `requireAuth` | `heavyAiLimiter` | Embeddings `gemini-embedding-2` (texto + media) |
| `POST /api/images/generate` | 969 | `requireAuth` | `heavyAiLimiter` | Gateada (`403 PAID_MODEL_DISABLED` si flag off) |
| `WS /ws/live` | 1107 | Primer frame `{type:"auth", token, orgId}` | 20 upgrades/min IP, 5 WS/IP, 2 WS/user, 60 msg/s | `gemini-4-live`, TTL 15 min, máx 256 KB/frame |
| `WS /ws/translate` | 1107 | Primer frame `{type:"auth", token, orgId}` | Igual a `/ws/live` | `gemini-4-live-translate`, TTL 15 min |
| `GET *` (solo prod) | 1357 | Pública | Ninguno | Sirve `dist/index.html` |

---

## 3. FIREBASE Y GOOGLE CLOUD

### 3.1 Configuración del proyecto (valores no secretos)

| Parámetro | Valor real comprobado | Archivo |
| :--- | :--- | :--- |
| **`projectId`** | `lexia-paraguay-saas` | `.firebaserc`, `firebase-applet-config.json` |
| **`authDomain`** | `lexia-paraguay-saas.firebaseapp.com` | `firebase-applet-config.json` |
| **`firestoreDatabaseId`** | `(default)` | `firebase-applet-config.json` |
| **`storageBucket`** | `lexia-paraguay-saas.firebasestorage.app` | `firebase-applet-config.json` *(no inicializado en consola)* |
| **`messagingSenderId`** | `310370623954` | `firebase-applet-config.json` |
| **`appId`** | `1:310370623954:web:8f8f4392bd8af52a40280b` | `firebase-applet-config.json` |
| **`measurementId`** | `G-9V1JSC2V2V` | `firebase-applet-config.json` |
| **`apiKey`** | `[PRESENTE - OCULTO]` | `firebase-applet-config.json` |
| **`oAuthClientId` / `recaptchaSiteKey`** | Vacíos (`""`) | `firebase-applet-config.json` |
| **Referencias al proyecto antiguo** | **0 referencias activas** a `gen-lang-client-0670487500`. Solo `lex-ia-paraguay-test` en los tests de emulador (`firestore.rules.test.ts:28`, `storage.rules.test.ts:26`). | `grep` en todo el repo |

### 3.2 Authentication y proveedores
- **Proveedor implementado en código**: Google Sign-In (`GoogleAuthProvider` con `prompt: "select_account"` y `browserLocalPersistence`).
- **Exigencia de correo verificado**: tanto `firestore.rules`, `storage.rules` como `server/auth.ts` exigen `email_verified === true`.
- **Dominios autorizados**: según el historial del proyecto, los dominios de AI Studio (`ais-dev-...` y `ais-pre-...`) ya fueron agregados en Firebase Authentication; **no verificable en vivo desde este contenedor** porque Firebase CLI no está autenticado.
- **Otros proveedores (email/password, SSO, MFA)**: no implementados.

### 3.3 Colecciones, subcolecciones y reglas de Firestore (`firestore.rules`, 597 líneas)

- **Denegación por defecto**: `match /{document=**} { allow read, write: if false; }` (`firestore.rules:6`).
- **15 rutas declaradas** (alineadas con `firebase-blueprint.json`):

| Ruta | Operaciones | Regla principal |
| :--- | :--- | :--- |
| `/users/{userId}/profile/{docId}` | get, create, update, delete | Solo `isOwner(userId)` + `uid` inmutable (`list` denegado) |
| `/users/{userId}/chats/{chatId}` | get, list, create, update, delete | `isOwner(userId)` + filtro `ownerId` en `list` |
| `/users/{userId}/chats/{chatId}/messages/{messageId}` | get, list, create, delete | Requiere documento padre existente (`exists(...)`); inmutable en `update` |
| `/users/{userId}/documents/{documentId}` | get, list, create, update, delete | `isOwner(userId)` + límites de arrays/strings |
| `/users/{userId}/documents/{documentId}/qa/{qaId}` | get, list, create, delete | Requiere expediente padre; inmutable |
| `/users/{userId}/drafts/{draftId}` | get, list, create, update, delete | `isOwner(userId)` + `content <= 50.000` |
| `/users/{userId}/corpus/{corpusId}` | get, list, create, update, delete | `isOwner(userId)` + `summary <= 10.000` |
| `/users/{userId}/researches/{researchId}` | get, list, create, update, delete | `isOwner(userId)` + `mode in ['web','deep']` |
| `/users/{userId}/visuals/{visualId}` | get, list, create, delete | `isOwner(userId)` (no editable) |
| `/users/{userId}/voiceSessions/{sessionId}` | get, list, create, update, delete | `isOwner(userId)` |
| `/users/{userId}/calculations/{calcId}` | get, list, create, delete | `isOwner(userId)` |
| `/organizations/{orgId}` | get, list, create, update, delete | `get` permite `isOrgMember(orgId)` o bootstrap de `personal_{uid}` inexistente (`resource == null`); `list` exige `request.auth.uid in resource.data.memberUids`; `create` exige `plan == 'gratuito'`, `memberCount == 1`, `existsAfter` en `members/{uid}`; `delete` solo `ownerId` |
| `/organizations/{orgId}/members/{memberUid}` | get, list, create, update, delete | Sincronización atómica con `organizations/{orgId}.memberUids` vía `getAfter`; impide degradar/eliminar al `owner` |
| `/organizations/{orgId}/auditLogs/{logId}` | get, list, create | Inmutable (`update, delete: if false`) |
| `/organizations/{orgId}/usage/{monthKey}` | get, create, update | `list, delete: if false`; contadores monotónicos no decrecientes (`0..10.000.000`) |

### 3.4 Índices compuestos (`firestore.indexes.json`)
Existen **10 índices compuestos** (`queryScope: COLLECTION`), todos por `ownerId ASC`:
1. `chats`: `ownerId ASC`, `updatedAt DESC`, `__name__ DESC`
2. `messages`: `ownerId ASC`, `orderIndex ASC`
3. `documents`: `ownerId ASC`, `updatedAt DESC`, `__name__ DESC`
4. `qa`: `ownerId ASC`, `createdAt ASC`
5. `drafts`: `ownerId ASC`, `updatedAt DESC`, `__name__ DESC`
6. `corpus`: `ownerId ASC`, `updatedAt DESC`, `__name__ DESC`
7. `researches`: `ownerId ASC`, `updatedAt DESC`
8. `visuals`: `ownerId ASC`, `createdAt DESC`
9. `voiceSessions`: `ownerId ASC`, `updatedAt DESC`
10. `calculations`: `ownerId ASC`, `createdAt DESC`

> **Estado de despliegue en Firebase real**: **DESPLEGADOS**. El usuario confirmó `Deploy complete!` el 26-12-2026 para `firestore.rules` e `firestore.indexes.json` en `lexia-paraguay-saas`. No repetir el despliegue sin revisar cambios. Storage no se habilitó ni desplegó.

### 3.5 Servicios existentes y ausentes
- **Cloud Functions**: **no existen** (toda la lógica servidor vive en `server.ts`).
- **Firebase Storage**: reglas listas (`storage.rules`, 45 líneas) para `/users/{userId}/documents/{docId}/{fileName}` (20 MB, PDF/DOCX/XLSX/PPTX/TXT/CSV) y `/users/{userId}/visuals/{fileName}` (10 MB, PNG/JPEG/WebP), pero el bucket **no está inicializado** en el proyecto Firebase según las restricciones vigentes.
- **Emuladores configurados (`firebase.json`)**: Auth `9099`, Firestore `8080`, Storage `9199`, UI `4000`.

### 3.6 Variables de entorno requeridas (solo nombres, nunca valores)

| Nombre | Uso | Estado en runtime actual |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Clave Gemini en servidor (`server/gemini.ts`) | **Presente** en `env` |
| `APP_URL` | URL pública del servicio para validar `Origin` (`server/security.ts`) | **Presente** en `env` |
| `PORT` | Puerto HTTP/WS (default `3000`) | **Presente** en `env` |
| `NODE_ENV` | Modo `production` vs desarrollo | **Presente** en `env` |
| `ENABLE_PAID_MODELS` | Habilita `gemini-4-carbon`, Deep Research e imágenes (`"true"`) | **No definida** (equivalente a `false`) |
| `DISABLE_HMR` | Control HMR/watch en `vite.config.ts` | No listada por filtro anterior |
| `FIREBASE_PROJECT_ID` / `GOOGLE_CLOUD_PROJECT` | Fallback opcional en `server/auth.ts` si falta `firebase-applet-config.json` | Opcional / no definida |
| `FIRESTORE_DATABASE_ID` | Fallback opcional en `server/auth.ts` | Opcional / no definida |
| `FIRESTORE_EMULATOR_HOST` | Redirige `verifyLiveOrgMembership` al emulador | Opcional / no definida |

### 3.7 Incompatibilidades o detalles técnicos detectados
1. **COMPLETADO — carga de entorno**: `server.ts` inicia con `import "dotenv/config"` antes de cargar módulos que inicializan Gemini (commit `59fd739`). La carga local de `.env` ya no depende del orden tardío de `dotenv.config()`.
2. **Script de inicio**: `start` usa `node --experimental-strip-types server.ts` (Node 22). El smoke test de CI confirmó el arranque en `NODE_ENV=production`, `/api/health`, corpus y rechazo 401 sin token; no se probaron secretos reales ni WebSocket autenticado.
3. **Almacenamiento de organizaciones**: el modelo de datos actual guarda **todos los registros legales bajo `/users/{userId}/...`** con un campo `orgId`, **no** bajo `/organizations/{orgId}/...`. En consecuencia, aunque existen organizaciones, miembros y RBAC (`owner`, `admin`, `abogado`, `asistente`, `lectura`), **dos abogados del mismo estudio aún no pueden leer ni compartir expedientes entre sí** desde las reglas actuales de Firestore (las reglas de `/users/{userId}/...` bloquean todo acceso que no sea del propietario).

---

## 4. FUNCIONALIDADES DE LA APLICACIÓN

| Módulo / Vista (`AppView`) | Acciones / Componentes clave | Estado |
| :--- | :--- | :--- |
| **Panel principal** (`overview`) | Hero editorial, métricas dinámicas (chats, docs, drafts, `corpusCount`), tarjetas de navegación, 10 normas de referencia, actividad reciente. | **Implementada** |
| **Consultor jurídico** (`chat`) | Streaming SSE multi-turno, 7 especialidades, selector de modelo (Helium / Flash Lite; Carbon gateado), búsqueda web toggle, crear/renombrar/eliminar/buscar hilos, copiar, exportar TXT/DOCX/PDF, enviar a Redactor. | **Implementada** *(requiere prueba autenticada E2E en navegador)* |
| **Expedientes** (`documents`) | Subida PDF/DOCX/XLSX/PPTX/TXT/CSV (20 MB), validación magic-bytes + anti zip-bomb, análisis JSON estructurado, Q&A de seguimiento, renombrar/eliminar, exportación. | **Implementada** *(subida binaria a Storage pendiente de inicializar bucket; fallback no bloqueante activo)* |
| **Redactor legal** (`drafts`) | 8 plantillas (alquiler, laboral, demanda civil, amparo, intimación, poder, dictamen, estatuto EAS Ley 6480/2020), modo rápido, editor/vista previa Markdown, guardar, buscar, eliminar, exportar. | **Implementada** *(requiere prueba autenticada E2E)* |
| **Investigación** (`research`) | Pestaña **Web fundamentada** (4 enfoques + fuentes citadas + historial) **Implementada**. Pestaña **Deep Research** (polling, `deepThoughts`, `deepQueries`, `deepSources`, planificación colaborativa) **Parcialmente habilitada / gateada** por `ENABLE_PAID_MODELS`. | **Implementada (web) / Gateada (deep)** |
| **Búsqueda semántica y Biblioteca** (`search`) | Búsqueda vectorial texto/imagen/audio/video (`gemini-embedding-2`), **Biblioteca jurídica oficial** (26 normas con filtros por estado/texto, accesible sin login), CRUD de notas propias con `status`/órgano. | **Implementada** *(requiere prueba autenticada para embeddings)* |
| **Voz y traducción** (`voice`) | Conversación en vivo (`/ws/live`) y traducción simultánea (`/ws/translate` incl. español, guaraní, portugués, inglés, alemán, francés), voces predefinidas, transcripción en vivo, guardado y exportación. | **Implementada** *(no verificable end-to-end sin micrófono + token Firebase + acceso Live API)* |
| **Estudio visual** (`visuals`) | Generación de láminas/diagramas (1K/2K/4K, ratios) y galería con borrado. | **Gateada** (`403 PAID_MODEL_DISABLED` sin facturación + Storage no inicializado) |
| **Calculadoras** (`calculators`) | Liquidación laboral (salario mínimo 2025/2026, IPS, preaviso, indemnización, estabilidad 10 años, vacaciones, aguinaldo), plazos procesales (feriados Ley 7544/2025, Semana Santa, decretos, feria enero, Art. 150 CPC), feriados extra en `localStorage`, explicación IA (`/api/quick`), guardado y exportación. | **Implementada** |
| **Cuenta y estudio** (`account`) | Perfil (`displayName`), estado de conexión/Firestore, crear y cambiar organización, gestión de miembros por UID (alta, cambio de rol y revocación), auditLogs/uso mensual, migración resumible local → nube, reintento cola offline, exportar JSON total, eliminar cuenta/datos. | **Implementada parcialmente** *(invitaciones por correo con aceptación verificable y colaboración de expedientes siguen pendientes)* |
| **Modo claro / oscuro** | Botón Sol/Luna en encabezado, `@custom-variant dark` + overrides `.dark`, persistido en `localStorage` (`lex_ia_py_theme`). | **Implementada** |
| **Compartir expedientes entre miembros de un estudio** | Lectura/escritura colaborativa multiusuario de chats, documentos, borradores dentro de una misma `orgId`. | **No implementada** *(datos viven bajo `/users/{uid}/...`)* |
| **Gestión de facturación / planes** | UI de suscripción (`gratuito`, `profesional`, `estudio`). | **No implementada** *(campo `plan` fijo en `'gratuito'` por `firestore.rules:481` y sin pasarela de pagos)* |

---

## 5. INTELIGENCIA ARTIFICIAL

### 5.1 Modelos y APIs (`@google/genai ^2.4.0`)

| Función | Modelo ID exacto | API utilizada | Gate de facturación |
| :--- | :--- | :--- | :--- |
| Chat jurídico / Análisis doc / Q&A doc / Redacción / Investigación web | `gemini-helium` | `ai.interactions.create` | Gratuito (activo) |
| Chat rápido / Redacción rápida / Explicación calculadoras | `gemini-3.5-flash-lite` | `ai.interactions.create` (`thinking_level: "minimal"`) | Gratuito (activo) |
| Chat pensamiento alto | `gemini-4-carbon` | `ai.interactions.create` | **Pago** (desactivado) |
| `gemini-4-neon` | — | Retirado del allowlist porque no existe selector ni ruta activa en la UI. |
| Agente Deep Research | `deep-research-preview-04-2026` | `ai.interactions.create` (`background: true`) + `.get` | **Pago** (desactivado) |
| Búsqueda semántica / multimodal | `gemini-embedding-2` | `ai.models.embedContent` | Activo |
| Generación de imágenes legales | `gemini-nano-banana-3` | `ai.interactions.create` (`response_format: image`) | **Pago** (desactivado) |
| Voz conversacional | `gemini-4-live` | `liveAi.live.connect` (`v1beta`) | Activo |
| Traducción simultánea | `gemini-4-live-translate` | `liveAi.live.connect` (`v1beta`) | Activo |

### 5.2 Prompts, RAG, memoria y límites
- **Prompts y especialidades (`server.ts:141-175`)**: `buildRoleInstruction(role)` define 7 perfiles (`general`, `constitucional`, `civil`, `laboral`, `penal`, `tributario`, `administrativo`). Impone: priorizar `bacn.gov.py`, `pj.gov.py`, `csj.gov.py`, `gacetaoficial.gov.py`, `silpy.congreso.gov.py`, `dnit.gov.py`, `dncp.gov.py`; citar norma/año/artículo/resolución/órgano/URL; etiquetar `[VIGENTE]`, `[MODIFICADA]`, `[DEROGADA]`, `[JURISPRUDENCIA]`, `[PROYECTO]`; prohibición expresa de inventar normas o enlaces.
- **Sistema RAG / Embeddings**: **RAG ligero en memoria**, no base vectorial persistente. `server.ts` mantiene `corpusEmbeddingCache` en RAM para las 26 fichas de `PARAGUAY_LEGAL_CORPUS`; el chat jurídico recupera hasta cinco fichas por similitud semántica y las incorpora al contexto del modelo. La búsqueda semántica calcula embeddings al vuelo para notas propias (`customDocs`, máx. 30) y consultas texto/media, ordena por coseno y devuelve top 12. **No indexa automáticamente los PDFs/DOCX subidos en Expedientes.**
- **Memoria y conversaciones**: todas las llamadas `ai.interactions.create` usan **`store: false`** (sin estado en servidores Gemini). El contexto multi-turno envía los últimos **16 mensajes** desde el cliente (`/api/chat`, `server.ts:284`). La persistencia real vive en Firestore (`/users/{uid}/chats/{chatId}/messages/{messageId}`) o `localStorage` en modo invitado.
- **Conexión web y legislación**: herramienta nativa `tools: [{ type: "google_search" }]` en `/api/chat` (opcional) y `/api/research/web` (siempre activa). **No existe scraper, RSS ni conector directo API** a BACN/CSJ/SILPY.
- **Manejo de errores y límites**: `formatGeminiError()` traduce `401`, `403`, `429`, `404` y errores genéricos a mensajes en español sin filtrar trazas internas ni secretos. Rate limiters en memoria (no compartidos entre réplicas Cloud Run): estándar `40/min user · 80/min IP`, pesado `12/min user · 24/min IP`, investigación `8/5min user · 16/5min IP`, WebSocket `20 upgrades/min IP · 5 WS/IP · 2 WS/user · 60 msg/s · 6.000 tramas / 15 min`.

---

## 6. DERECHO PARAGUAYO

### 6.1 Estado del corpus normativo (`server/legalCorpus.ts`, 26 entradas)
- **Por estado**: `vigente`: **13**, `modificada`: **12**, `derogada`: **1** (`Ley N° 4017/2010`), `jurisprudencia`: **0**, `proyecto`: **0**.
- **Por área**: Laboral (5), Constitucional (3), Civil y Comercial (3), Derecho Digital (2), Procesal Civil (1), Penal (1), Societario y Compliance (1), Societario (1), Tributario (1), Tributario y Aduanero (1), Administrativo (1), Consumidor (1), Familia y Niñez (1), Datos y Compliance (1), Penal y Familia (1), Derecho Público y Procesal (1), Organización Judicial (1).
- **Normas clave verificadas y corregidas**:
  - `ley-6480-eas` — **Ley N° 6480/2020** (EAS, `vigente`, MIC/SUACE/BACN).
  - `ley-6446-bf` — **Ley N° 6446/2019** (Beneficiarios Finales, `vigente`, MEF/BACN).
  - `ley-7143-dnit` — **Ley N° 7143/2023** (DNIT, `vigente`, fusiona ex SET y DNA).
  - `ley-6822-confianza` — **Ley N° 6822/2021** (Servicios de Confianza / Firma electrónica, `vigente`, deroga Ley 4017/2010 y 4610/2012).
  - `ley-4017-firma` — **Ley N° 4017/2010** (`derogada`, conservada como referencia histórica).
  - `ley-7021-dnct` — **Ley N° 7021/2022** (Contrataciones Públicas, `vigente`, deroga Ley 2051/2003).
  - `ley-7544-feriados` — **Ley N° 7544/2025** (`vigente`, feriados nacionales, móviles y asuetos).
  - `decreto-6225-salario-2026` — **Decreto N° 6.225/2026 y Res. MTESS N° 670/2026** (`vigente`, salario mínimo desde julio de 2026).
  - `acordada-1870-feria-2027` — **Acordada CSJ N° 1870/2026** (`vigente`, nómina de magistrados de Feria Judicial 2027).
  - `cp-art-187` — **Código Penal (Ley N° 1160/97), Art. 187 y 192** (`modificada`, reforma Ley 3440/2008).

### 6.2 Calculadoras y constantes jurídicas (`src/utils/paraguayLegal.ts`)
- **Salario mínimo**: `2026-07` (`Gs. 3.044.000`, jornal `117.077`, Decreto N° 6.225 / Res. MTESS N° 670/2026) y `2025-07` (`Gs. 2.899.048`, jornal `111.502`, Decreto N° 4.122 / Res. MTESS N° 677/2025). *(Nota: se recomienda contraste periódico en MTESS/Gaceta Oficial para asegurar vigencia posterior).*
- **IPS**: obrero `9%`, patronal `16,5%` (Decreto Ley N° 1860/1950, Ley N° 375/56, Ley N° 427/1973).
- **Feriados y plazos**: feriados fijos (`Ley N° 7544/2025`), Semana Santa dinámica (Meeus/Jones/Butcher), decretos 2025 (`3.047/2024`) y 2026 (`6.215/2026`), feria judicial CSJ de enero, plazo de gracia hasta 9:00 hs (`Art. 150 CPC`) y soporte de feriados extra cargables por el usuario.

### 6.3 Vacíos y limitaciones reales
- **Cero conexión directa/API** con `bacn.gov.py`, `pj.gov.py`, `csj.gov.py`, `gacetaoficial.gov.py`, `silpy.congreso.gov.py`, `dnit.gov.py` o `dncp.gov.py`; la actualización en tiempo real depende exclusivamente de `google_search` de Gemini.
- **Sin base local de jurisprudencia (0 fallos indexados)** ni proyectos de ley (`0`).
- **Sin articulado íntegro** de códigos (solo resúmenes curados de 26 fichas clave).
- **URLs de fuentes**: las 26 fichas cuentan con URL HTTPS; las tres referencias que antes apuntaban al portal raíz (`ley-6480-eas`, `ley-4017-firma`, `ley-7143-dnit`) ahora enlazan a sus fichas individuales de BACN.
- **Actualización manual**: no hay pipeline automático de ingesta, versionado normativo ni alertas de reforma/derogación.

---

## 7. SEGURIDAD

| Dimensión | Evaluación comprobada |
| :--- | :--- |
| **Autenticación** | `requireAuth` verifica Firebase ID Token con `firebase-admin` + `email_verified === true` en todas las rutas IA. WebSocket autentica por primer frame JSON (`auth`), nunca por query string. |
| **Autorización / RBAC** | `verifyLiveOrgMembership()` consulta Firestore REST en tiempo real con el token del usuario y falla cerrado (`503`/`403`), bloqueando revocados sin depender de claims obsoletos. Roles válidos: `owner`, `admin`, `abogado`, `asistente`, `lectura`. |
| **Aislamiento de usuarios** | Estricto en `firestore.rules` y `storage.rules` bajo `/users/{uid}/...`. Caché IndexedDB se purga al detectar cambio de UID (`clearCacheIfAccountSwitched`); el último UID se conserva al cerrar sesión como marcador para que la siguiente cuenta distinta active esa limpieza. |
| **Aislamiento de organizaciones** | Estricto para `/organizations/{orgId}` y subcolecciones (`members`, `auditLogs`, `usage`). Invariantes `getAfter` evitan desincronización de `memberUids` y bloquean degradar al `owner` o hacer *squatting* de `personal_{uid}`. |
| **Validación de entradas y archivos** | Zod en todos los endpoints JSON. Archivos limitados a 20 MB en memoria (`multer`), extensión + MIME + magic bytes, anti zip-bomb (`assertSafeZipArchive`), extractor XML seguro sin `eval` ni librerías vulnerables (`xlsx` fue reemplazada por `jszip`). |
| **Protección XSS / Secretos** | Cero `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `document.write` o `AIza` en `src/`/`server/`. `export.ts` construye `#lex-print-root` con `textContent`. `GEMINI_API_KEY` solo en servidor. |
| **Headers y CORS** | `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: microphone=(self)`, `x-powered-by` deshabilitado, validación estricta de `Origin` (sin wildcard CORS). No envía `X-Frame-Options` por compatibilidad con el iframe de AI Studio. |
| **Riesgos identificados** | (1) **Rate limiters y `researchOwners` en memoria**: se reinician al redesplegar y no se comparten entre múltiples instancias Cloud Run. (2) **Sin CSP (`Content-Security-Policy`)** explícita. (3) **Sin `checkRevoked: true`** en `verifyIdToken` (decisión deliberada para no exigir IAM de service account en proyectos sin permisos admin). (4) **No se comparten documentos entre miembros de la misma org** (todos viven bajo `/users/{uid}/`). (5) **`storage.rules` usa `contentType` enviado por cliente** (mitigado parcialmente en backend por magic bytes; Storage no está habilitado). (6) **`localStorage` almacena borradores/chats en modo invitado** sin cifrado adicional en dispositivos compartidos. (7) La exportación se amplió para paginar colecciones y adjuntar mensajes/Q&A; aún requiere prueba real con grandes volúmenes. |

---

## 8. PRUEBAS Y CALIDAD

| Verificación | Resultado comprobado | Alcance / Vigencia |
| :--- | :--- | :--- |
| **CI GitHub Actions (commit `3637540`, run #46)** | **PASS** | `npm ci`; `tsc --noEmit`; 16/16 unit tests; `vite build`; smoke test de servidor en producción; 15/15 reglas en emuladores (12 Firestore + 3 Storage). Acciones actualizadas a versiones v5 compatibles con Node 24. [Run #46](https://github.com/paranderi2014-1/App_web/actions/runs/51917530748). |
| **Build de producción** | **PASS** | Vite 8.4.6 generó `dist/`; se eliminó la advertencia de `__dirname` migrando a `import.meta.dirname`. Persiste advertencia no bloqueante por bundle JS >500 kB. |
| **Smoke test del servidor** | **PASS** | Node 22, `NODE_ENV=production`, `/api/health` responde 200, `/api/corpus` entrega 26 fichas y `/api/chat` sin token responde 401. Se usó clave Gemini ficticia; no valida Google OAuth ni Gemini autenticado. |
| **Pruebas E2E / Google Sign-In real / Gemini autenticado** | **NO ejecutadas / No verificables** | Requieren sesión Google interactiva, secretos válidos y entorno de ejecución conectado. |
| **Compatibilidad de entorno** | **ADVERTENCIA** | CI usa Node 22.24.0, mientras algunas dependencias Firebase declaran `>=24.12.0`; npm emite `EBADENGINE` no fatal. El smoke test confirma arranque básico en Node 22; revisar compatibilidad completa antes de publicar. |

---

## 9. ESTADO DE DESPLIEGUE

- **Servicios activos actualmente**: servidor de desarrollo Express + Vite en puerto `3000` (AI Studio).
- **URL de vista previa (Dev)**: `https://ais-dev-goaxra37j7yfma2igaxuuq-315980011142.us-east1.run.app`
- **URL compartida (Preview)**: `https://ais-pre-goaxra37j7yfma2igaxuuq-315980011142.us-east1.run.app`
- **Dominio de producción personalizado**: **no configurado / no verificable**.
- **Configuraciones pendientes**:
  1. **COMPLETADO**: desplegar `firestore.rules` y `firestore.indexes.json` en `lexia-paraguay-saas`; el usuario confirmó `Deploy complete!` el 26-12-2026.
  2. **PENDIENTE**: verificar en Firebase Console Google Sign-In habilitado, `(default)` en modo producción y dominios autorizados (`ais-dev`, `ais-pre` y dominio final). La resolución del error OAuth `invalid_client` se reserva para el cierre.
  3. **PARCIAL**: script `start` usa `node --experimental-strip-types server.ts` (Node 22); falta ejecutar el arranque real en producción con secretos válidos.
  4. **NO HABILITADO A PROPÓSITO**: Storage y sus reglas requieren decisión expresa y verificación de costos; no se desplegaron.
  5. **DESACTIVADO**: modelos pagos y facturación no se habilitaron.
- **Requisitos mínimos para publicar**: prueba real de Google Sign-In + prueba end-to-end de Chat/Expedientes/Redacción/Investigación + validación del comando `start` en modo `NODE_ENV=production` + verificación de dominios autorizados y secretos.

---

## 10. TAREAS PENDIENTES (PRIORIZADAS)

### Críticos
1. **COMPLETADO**: despliegue de `firestore.rules` e índices confirmado por el usuario el 26-12-2026; no repetir sin cambios revisados.
2. **Validar flujo real de producción en navegador**: login con Google, creación de `users/{uid}/profile/info` + `organizations/personal_{uid}` + `members/{uid}`, persistencia entre recargas/dispositivos y llamadas autenticadas reales a Gemini.
3. **PARCIAL**: `node --experimental-strip-types server.ts` pasó smoke test de arranque en `NODE_ENV=production` dentro de CI; siguen pendientes secretos reales, login Google y llamadas Gemini autenticadas.

### Altos
4. **COMPLETADO EN CÓDIGO**: `server.ts` inicia con `import "dotenv/config"` antes de importar módulos que leen `GEMINI_API_KEY` (commit `59fd739`).
5. **PARCIAL / IMPLEMENTADO EN CÓDIGO**: `AccountView.tsx` permite alta por UID, cambio de roles y revocación; altas/bajas usan transacciones para mantener `memberUids` y `memberCount`. Falta invitación por correo con aceptación verificable.
6. **PENDIENTE DE DECISIÓN FUNCIONAL**: definir si los abogados de una organización deben compartir expedientes. Actualmente los expedientes permanecen aislados bajo `/users/{uid}/`; no se relajaron reglas ni se compartieron datos por defecto.
7. **COMPLETADO**: código sincronizado y actualizado directamente en `paranderi2014-1/App_web`, rama `main`; se mantiene el trabajo directo en la rama principal.
8. **Inicializar Firebase Storage y desplegar `storage.rules`** cuando se autorice almacenar archivos originales (PDF/DOCX/imágenes) en la nube.

### Medios
9. **Persistir estado de rate limiters y propiedad de Deep Research** (ej. Firestore/Redis) si el servicio escala a múltiples réplicas Cloud Run.
10. **Ampliar el corpus y RAG**: incorporar textos íntegros de artículos clave, jurisprudencia real de la CSJ (`csj.gov.py` / `pj.gov.py`), resoluciones DNIT/DNCP y URLs directas verificadas de BACN para `ley-6480-eas`, `ley-4017-firma` y `ley-7143-dnit`.
11. **Indexar semánticamente los documentos subidos en Expedientes** para RAG documental real sobre el archivo propio del usuario.
12. **Agregar cabecera `Content-Security-Policy` (CSP)** compatible con el iframe de AI Studio y Firebase Auth/Google Fonts.
13. **PARCIAL**: README creado/actualizado y CI agregado; ESLint sigue limitado a reglas Firebase. Falta configurar lint de TypeScript/React y pruebas E2E de navegador.
14. **Verificación periódica de constantes legales (`src/utils/paraguayLegal.ts`)**: confirmar vigencia actual de salario mínimo (`Gs. 3.044.000` / Decreto N° 6.225) y feriados decretados del año en curso.

### Bajos
15. **COMPLETADO**: nombre de paquete actualizado a `lex-ia-paraguay` en `package.json` y lockfiles.
16. **COMPLETADO**: se retiró `gemini-4-neon` de la lista de modelos permitidos y del allowlist de pago porque no se expone en capacidades; se actualizó `.env.example`.
17. Reevaluar si se requiere UI de planes/facturación (actualmente `plan` está bloqueado en `'gratuito'`).
18. Considerar cifrado o advertencia más visible en modo invitado sobre persistencia local en dispositivos compartidos.
19. Evaluar migración de `ScriptProcessorNode` (deprecado en navegadores modernos) a `AudioWorkletNode` en `VoiceLiveView.tsx`.

---

## 11. ARCHIVOS Y DOCUMENTACIÓN RELEVANTES

| Archivo | Rol | Relación con el resto del proyecto |
| :--- | :--- | :--- |
| `metadata.json` | Identidad y capacidades AI Studio | Debe mantenerse sincronizado con `index.html` (`<title>`, `<meta>`). |
| `package.json` / `bun.lock` | Dependencias y scripts | Base para `vite build`, `tsc --noEmit`, `node --experimental-strip-types server.ts` y pruebas. |
| `tsconfig.json` | Reglas TypeScript | Usado por `npm run lint` (`tsc --noEmit`); define alias `@/*`. |
| `vite.config.ts` | Build frontend y copia de `src/assets` | Montado como middleware en `server.ts` (dev) y productor de `dist/` (prod). |
| `firebase-applet-config.json` | Identificadores públicos del proyecto Firebase | Leído por `src/firebase.ts` (cliente) y `server/auth.ts` (servidor). |
| `.firebaserc` / `firebase.json` | Proyecto CLI y rutas de emuladores/reglas | Vincula CLI a `lexia-paraguay-saas` y mapea `firestore.rules`, `firestore.indexes.json`, `storage.rules`. |
| `firebase-blueprint.json` | Esquema lógico de las 15 entidades Firestore | Fuente documental que refleja las validaciones de `firestore.rules`. |
| `firestore.rules` / `storage.rules` | Seguridad en servidor Firebase | Validadas por `eslint.config.mjs`, `firestore.rules.test.ts` y `storage.rules.test.ts`. |
| `firestore.indexes.json` | 10 índices compuestos Firestore | Requeridos por las consultas paginadas de `src/utils/firestoreSync.ts`. |
| `security_spec.md` | Especificación de invariantes y "Dirty Dozen" | Documentación de diseño de reglas (nota: redactada antes de añadir `researches`, `visuals`, `voiceSessions`, `calculations` y `organizations`). |
| `eslint.config.mjs` | Linting exclusivo de reglas Firebase | Evalúa `firestore.rules` vía `@firebase/eslint-plugin-security-rules`. |
| `.env.example` | Plantilla de variables sin secretos | Documenta `GEMINI_API_KEY`, `APP_URL`, `ENABLE_PAID_MODELS`. |
| `server/legalCorpus.ts` | Catálogo normativo y fuente de `/api/corpus` | Alimenta embeddings de `server.ts`, `SemanticSearchView.tsx`, `OverviewView.tsx` y `tests/unit.test.ts`. |
| `server/gemini.ts` | Clientes Gemini y parsers de citas/errores | Importado por `server.ts`. |
| `server/auth.ts` | Middleware Auth + membresías en vivo | Protege todas las rutas IA y WebSocket de `server.ts`. |
| `server/security.ts` | Validación Zod, archivos, rate limits y origen | Importado por `server.ts` y probado por `tests/unit.test.ts`. |

> **Actualización documental**: `security_spec.md` fue ampliado el 26-12-2026 para incluir las rutas actuales, controles de acceso, estado real de despliegue y pendientes de persistencia y colaboración.

---

## 12. PLAN FINAL DE TERMINACIÓN (SIN RECONSTRUIR)

1. **COMPLETADO**: Firestore Rules e índices ya desplegados en `lexia-paraguay-saas` el 26-12-2026. No repetir el despliegue sin cambios revisados.
2. **PARCIAL**: carga de entorno corregida; `npm run build` y `npm run start` en modo producción pasan smoke test de CI con clave ficticia. Falta validar con secretos reales y autenticación interactiva.
3. **Prueba integral real (Smoke Test E2E)**: iniciar sesión con Google en la URL desplegada, validar bootstrap `personal_{uid}`, ejecutar al menos una operación real en Chat Ley Py, Expedientes (PDF/DOCX), Redactor, Investigación web, Búsqueda semántica, Calculadoras y Cuenta (exportación JSON + modo oscuro + recarga).
4. **Habilitación opcional de Storage y modelos pagos**: solo cuando decidas activar facturación, inicializar Storage + desplegar `storage.rules` y configurar `ENABLE_PAID_MODELS="true"`.
5. **Evolución SaaS multiusuario** *(fase siguiente)*: completar invitaciones por correo con aceptación verificable y definir si los expedientes del estudio pasarán a rutas compartidas bajo `/organizations/{orgId}/...`.
6. **PARCIAL**: `security_spec.md` y README actualizados; CI PASS en `main` (run #46, incluye smoke test y emuladores). Siguen pendientes lint completo de TypeScript/React, pruebas E2E de navegador y ampliación de jurisprudencia real con fuentes oficiales.
7. **Publicación controlada**: publicar una vez completados los pasos 1–3, verificando dominio autorizado en Firebase Auth y cuotas de Gemini/Firestore.

---
*Informe actualizado el 26-12-2026. CI run #61 confirma typecheck, 23 pruebas unitarias, build, smoke test del servidor y 15 pruebas de reglas en emuladores. Siguen pendientes autenticación Google/OAuth, Gemini autenticado, pruebas E2E y completar la cobertura jurídica.*


---

## 13. BIBLIOTECA JURÍDICA — FASE PILOTO (26-12-2026)

### Implementado en `main`
- Nuevo módulo `server/legalLibrary.ts`: búsqueda local por artículo, texto y documento; separación de texto base, leyes modificatorias, derogaciones y decisiones judiciales; etiquetas explícitas de verificación.
- Nuevas rutas autenticadas:
  - `POST /api/legal/library/search`
  - `GET /api/legal/library/documents/:id`
- Nueva pestaña «Biblioteca documental» en Investigación Legal.
- Corpus `data/legal/paraguay-cpc-1337-1988.json`: reproducción textual de referencia del Código Procesal Civil, Ley N.º 1.337/1988; 836 segmentos de artículos identificados, con cuatro números no detectados por el extractor (39, 344, 402 y 716). El texto proviene de PDF alojado en CONATEL; no se certifica como reproducción íntegra oficial ni como texto consolidado. La ficha BACN enlaza el mismo código.
- Modificatorias incorporadas con extractos relevantes y enlaces BACN: Ley N.º 4419/2011 (art. 409), Ley N.º 4867/2013 (art. 173), Ley N.º 5330/2014 (art. 701).
- Ley N.º 7424/2025, art. 200 inc. c): identifica la derogación del art. 701 del CPC y de la modificación por Ley 5330/2014.
- Nueva alerta: la Gaceta Oficial N.º 342, de 22-12-2026, registra Ley N.º 7758/2026, que modifica y amplía el art. 187 de la Ley 7424/2025. Como su articulado íntegro no fue recuperado, **el efecto temporal de la derogación del art. 701 queda sin determinar**. El sistema no debe afirmar que ya opera.
- Un registro de jurisprudencia CSJ se incorporó como prueba de recuperación. La extracción contiene errores de OCR; queda excluida de citas automáticas hasta cotejo del original.

### Verificación técnica
- CI run #61: PASS en TypeScript, 23/23 pruebas unitarias, build de producción, smoke test del servidor y 15/15 pruebas de reglas en emuladores.
- Run: https://github.com/paranderi2014-1/App_web/actions/runs/52017997373
- Commit funcional: `db7707b6151c33cba7a0371b6987bf62c2cdd6f7`; correcciones posteriores de búsqueda y tipado en `25d371d1ff964fd3016cfaadaecdf82adeac90d0`.

### Limitaciones jurídicas y próximos pasos
1. Recuperar el texto íntegro de Ley 7758/2026 desde Gaceta Oficial N.º 342 y determinar el efecto temporal sobre el art. 200 inc. c) de Ley 7424/2025.
2. Cotejar artículo por artículo el PDF del CPC con la ficha y el PDF descargable de BACN; resolver los cuatro segmentos no detectados.
3. Completar la búsqueda exhaustiva de todas las modificatorias, derogaciones, suspensiones e interpretaciones aplicables al CPC antes de construir una versión consolidada.
4. Incorporar recuperación directa de textos íntegros de BACN/CSJ y metadatos verificables de jurisprudencia (Sala, Acuerdo y Sentencia, fecha, expediente, materia y texto original).
5. Crear y revisar jurídicamente una batería de 100 consultas normativas y 100 consultas jurisprudenciales.

**Estado:** biblioteca piloto funcional en código y validada técnicamente; cobertura jurídica parcial; consolidación y vigencia de normas no certificadas.


### Actualización jurídica complementaria — Ley 7758/2026 y entrada en vigor de Ley 7424/2025

- **Ley 7424/2025:** el ejemplar de la Gaceta Oficial N.º 10 está fechado el 14-01-2025. Su artículo 187 original establece entrada en vigor a medianoche del mismo día y mes del año siguiente a su publicación; el cálculo arroja **14-01-2026**.
- **Ley 7424/2025, art. 200 inc. c):** dispone la derogación del artículo 701 del CPC y de su modificación por Ley 5330/2014. La derogación se registra como formalmente vigente desde 14-01-2026.
- **Ley 7758/2026:** promulgada 21-12-2026 y publicada en Gaceta Oficial N.º 342 el 22-12-2026. Su texto íntegro recuperado modifica el artículo 187, conserva la fórmula de entrada en vigor y añade que la aplicación plena de la Ley 7424 se ejecutará gradualmente desde su entrada en vigor en 2026 hasta alcanzar operatividad integral en 2030, conforme a un Plan Maestro aprobado por la CSJ.
- **Cautela interpretativa:** la Ley 7758 no sustituye la fecha calculada de entrada en vigor, pero introduce una implementación gradual. La extensión concreta de esa gradualidad al efecto derogatorio del art. 200 inc. c) debe contrastarse con el Plan Maestro y las disposiciones de implementación de la CSJ. LexIA debe mostrar la derogación y la fecha calculada, sin ocultar esta reserva.

Fuentes primarias:
- Gaceta Oficial N.º 10, 14-01-2025 — Ley 7424: https://www.pj.gov.py/descargas/ID1-29_ley_7424.pdf
- Gaceta Oficial N.º 342, 22-12-2026 — Ley 7758: https://www.gacetaoficial.gov.py/index/getDocumento/98035
