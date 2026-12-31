# Espacio privado de expedientes

## Identidad
Los expedientes nuevos reciben un caseId UUID permanente. Los documentos se consultan por caseId; el número de expediente queda como dato descriptivo y mecanismo de compatibilidad para registros anteriores. La consulta heredada por número amplía su límite a 500 registros y se conserva la consulta por ID.

## Privacidad local
Cronología, matriz de hechos, matriz de pruebas, texto extraído y resultados comparativos se guardan en IndexedDB cifrados con AES-256-GCM. La clave CryptoKey no exportable se almacena en IndexedDB del mismo navegador. Estos datos no se envían a Firebase ni a un proveedor de IA.

El almacén es local a ese navegador/dispositivo. Borrar los datos del sitio puede destruir la clave y los registros. El cifrado no protege frente a un dispositivo comprometido ni frente a código malicioso ejecutado en el mismo origen. No hay sincronización entre dispositivos ni recuperación remota.

## Procesamiento local
DOCX, XLSX, PPTX, TXT y CSV se extraen en el navegador. PDF utiliza extracción heurística limitada que puede omitir texto con fuentes/CMaps, tablas, columnas o contenido escaneado. No se incluye OCR. El análisis semántico local mediante un modelo LLM no está habilitado; los endpoints externos permanecen bloqueados por defecto.

## Cronología y vencimientos
La cronología local es append-only en la interfaz. Los vencimientos siguen usando la ficha existente de actuaciones, que exige registrar fuente y confirmación profesional antes de etiquetar una fecha como verificada. El sistema no calcula automáticamente plazos judiciales ni reemplaza la verificación de notificaciones y cómputos.

## Comparación y versiones
La comparación extrae texto localmente, identifica líneas agregadas/eliminadas y calcula huellas SHA-256 del texto extraído. La similitud es aproximada y no equivale a pericia documental, autenticación, cotejo de firmas ni determinación de adulteración.
