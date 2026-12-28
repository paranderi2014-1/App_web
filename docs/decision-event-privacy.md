# REM-28 — Decisión sobre eventos jurídicos y telemetría

Estado: **no incorporar un bus/event store adicional en esta fase**.

## Decisión

Se conserva el streaming SSE existente para entregar respuestas del chat en tiempo real. No se crea una infraestructura adicional de eventos de dominio ni se habilita telemetría jurídica persistente, porque todavía no existe una justificación funcional aprobada ni un análisis de costo/privacidad que habilite ese cambio.

## Regla obligatoria para cualquier evento futuro

Un evento de dominio solo podrá transportar metadatos operativos:
- identificador aleatorio del evento;
- tipo de operación y estado;
- fecha/hora;
- identificador opaco del recurso;
- hash o referencia segura cuando sea indispensable;
- identificador seudonimizado del actor.

Queda prohibido incluir en eventos, logs, métricas o payloads de telemetría:
- texto de demandas, escritos, contratos o expedientes;
- nombres, documentos de identidad, domicilios, teléfonos, correos o datos de clientes;
- contenido de conversaciones o fragmentos RAG;
- citas privadas, estrategia procesal o datos probatorios;
- tokens, credenciales, URLs firmadas o secretos.

## Separación de funciones

- El SSE de chat es un canal de transporte de contenido solicitado por el usuario, autenticado y efímero; no debe confundirse con telemetría ni conservar el contenido como evento.
- Los registros de auditoría pueden documentar actor, acción, tipo de recurso, ID opaco y fecha, sin copiar contenido jurídico.
- Los eventos de actualización normativa deben transportar únicamente identificadores de fuente, hashes, estado de revisión y enlace oficial público; nunca el texto completo de la norma.

## Condiciones para reconsiderar

Reabrir esta decisión únicamente con: caso de uso concreto, inventario de eventos, análisis de datos personales, retención y borrado, controles de acceso, estimación de costo, y aprobación expresa antes de activar persistencia o publicación.
