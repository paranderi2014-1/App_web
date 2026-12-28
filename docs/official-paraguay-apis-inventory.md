# REM-30 — Inventario de APIs oficiales paraguayas

Fecha de inventario: 28-12-2026.
Estado: **ninguna API pública oficial quedó acreditada como API documentada en el código revisado**.

## 1. Criterio

Un portal web, una URL de descarga PDF, un endpoint interno observado en una página o una respuesta HTML no se consideran automáticamente una API pública. Para registrar una API como existente se requiere documentación oficial, contrato de uso, autenticación si corresponde, formato de respuesta y evidencia de acceso autorizado.

## 2. Integraciones verificadas en el repositorio

| Fuente | Integración actual observada | ¿API oficial documentada acreditada? | Estado |
| --- | --- | --- | --- |
| BACN | Consulta HTTP de páginas oficiales y búsqueda Google Search desde Gemini | No | Portal web; API N/D |
| Gaceta Oficial | Consulta HTTP de páginas/documentos oficiales | No | Portal web/documentos; API N/D |
| CSJ Legislación | Consulta HTTP de portal y verificación de URL | No | Portal web; API N/D |
| CSJ Jurisprudencia | Consulta HTTP de fichas/documentos públicos | No | Portal web; API N/D |
| Poder Judicial | Consulta HTTP de portal institucional | No | Portal web; API N/D |
| TSJE | Catálogo institucional y consulta web | No | Portal web; API N/D |
| DNIT | Catálogo institucional y consulta web | No | Portal web; API N/D |
| DNCP | Catálogo institucional y consulta web | No | Portal web; API N/D |
| MTESS | Catálogo institucional y consulta web | No | Portal web; API N/D |

El conector actual `server/legalConnectors.ts` ejecuta solicitudes HTTPS con límites, redirecciones controladas, caché, hash y extracción de texto HTML. No constituye por sí mismo una integración API de cada institución.

## 3. Inventario de capacidades existentes

- `fetchOfficialSource`: recuperación HTTPS genérica de fuentes autorizadas.
- `probeOfficialSourcesWithFallback`: comprobación de disponibilidad y cadena de fallback.
- `OFFICIAL_PARAGUAY_SOURCE_CATALOG`: directorio de portales, categorías y capacidades declaradas.
- Google Search de Gemini: localización de documentos y páginas; no debe describirse como API propia de BACN, CSJ o Gaceta.
- No se encontró en el alcance revisado un cliente oficial OpenAPI/REST, esquema Swagger, token institucional ni contrato API autenticado de las entidades citadas.

## 4. Verificación pendiente por organismo

Para cada institución se debe localizar y archivar, antes de integrar:
1. documentación oficial de API o servicio de datos;
2. autoridad responsable y condiciones de uso;
3. endpoints documentados, métodos y parámetros;
4. autenticación, límites y política de disponibilidad;
5. formatos de datos y versionado;
6. restricciones de reutilización y conservación;
7. mecanismo de atribución y trazabilidad.

Si no existe documentación oficial, mantener extracción web controlada y etiquetarla como tal. No construir URLs de endpoints internos inferidos ni simular una API.

## 5. Próximo paso permitido

Investigar de forma individual cada portal y registrar evidencia documental. Solo implementar un cliente cuando exista contrato oficial comprobable y se haya evaluado seguridad, estabilidad y costo. El estado de todas las APIs no documentadas permanece **N/D — no determinada**, no «inexistente».
