# Lex IA Paraguay

Plataforma LegalTech para el trabajo jurídico paraguayo: chat, análisis de expedientes, redacción, investigación, biblioteca semántica, calculadoras y voz.

## Requisitos

- Node.js 24.12.0 o superior (versión mínima declarada por `package.json` y Firebase SDK).
- Una clave `GEMINI_API_KEY` configurada como variable de entorno del servidor o en el gestor de secretos del entorno de ejecución.
- Proyecto Firebase configurado en `firebase-applet-config.json` para Authentication y Cloud Firestore.

## Desarrollo

```bash
npm ci
npm run dev
```

El servidor Express + Vite escucha en el puerto indicado por `PORT` (por defecto, 3000).

## Producción

```bash
npm ci
npm run build
NODE_ENV=production npm run start
```

El comando de inicio usa `node --experimental-strip-types` en Node.js 24.12.0 o superior para ejecutar `server.ts` con el tipado eliminado. Los módulos de servidor usan sintaxis TypeScript compatible con el modo strip-only; no se deben introducir enums ni otras construcciones que requieran transformación sin cambiar el proceso de build.

## Variables del servidor

| Variable | Uso |
| --- | --- |
| `GEMINI_API_KEY` | Clave privada para llamadas Gemini; nunca debe exponerse al frontend. |
| `APP_URL` | URL pública del servicio, usada en validaciones de origen. |
| `PORT` | Puerto HTTP (predeterminado: 3000). |
| `NODE_ENV` | Establecer en `production` para servir `dist/`. |
| `ENABLE_PAID_MODELS` | Predeterminado/desactivado: `false`. No habilitar sin autorización de facturación. |

Copiar `.env.example` como referencia, pero guardar secretos reales fuera del repositorio. No subir archivos `.env`, credenciales de servicio ni tokens.

## Firebase

- Proyecto de aplicación: `lexia-paraguay-saas`.
- Firestore Rules e índices de la versión base: desplegados en el proyecto indicado (confirmación operativa del 26-12-2026). Los cambios de `caseId` y el índice adicional incorporados en la rama del PR #3 son cambios pendientes de despliegue; no se consideran aplicados al proyecto real.
- Storage: no se considera habilitado ni desplegado. Las funciones de almacenamiento persistente quedan sujetas a su habilitación y pruebas separadas.
- Las reglas de Storage no deben desplegarse ni inicializarse automáticamente desde CI.

Para una modificación futura de reglas o índices, revisar primero el diff y desplegar explícitamente al proyecto correcto:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project lexia-paraguay-saas
```

## Comprobaciones

```bash
npm run lint
npm test
npm run build
```

Las pruebas de reglas usan Firebase Emulator Suite y Java:

```bash
npm run test:rules
```

## Seguridad y límites operativos

- Los endpoints de IA requieren Firebase ID Token y correo verificado.
- El acceso a organizaciones se valida contra la membresía vigente en Firestore.
- No habilitar modelos pagos, facturación, Storage ni servicios externos con costo sin autorización expresa.
- Los documentos personales permanecen aislados por UID; la colaboración de expedientes entre miembros requiere un diseño explícito de permisos compartidos.
- No introducir secretos, datos de clientes ni expedientes reales en pruebas automatizadas.
