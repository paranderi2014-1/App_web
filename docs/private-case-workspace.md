# Espacio privado de expedientes

## Identidad y asociación
Los expedientes nuevos reciben un caseId UUID permanente. El número de expediente es un dato descriptivo, no una clave. La interfaz y el contexto de preguntas no agrupan documentos por número. La asociación de un documento nuevo a un expediente existente exige selección expresa del expediente maestro y se persiste por caseId. El servidor RAG exige un caseId idéntico para consultas con varios documentos. Firestore impide cambiar o retirar un caseId una vez asignado; los registros heredados sin caseId pueden recibirlo una sola vez.

## Privacidad de IA
Por defecto, ALLOW_EXTERNAL_AI_PROCESSING=false bloquea chat general, asistente rápido, investigación web/profunda, verificaciones jurídicas remotas, monitorización externa, generación de imágenes y voz/traducción. ALLOW_EXTERNAL_DOCUMENT_AI=false bloquea análisis, indexación, reindexación, preguntas documentales, generación de escritos, análisis de demandas y búsqueda semántica documental. Son controles independientes y requieren opt-in explícito en el servidor. store:false no impide la transmisión a un proveedor.

## Bóveda local y recuperación
Cronología, matriz de hechos, matriz de pruebas, texto extraído y comparaciones se guardan en IndexedDB cifrados con AES-256-GCM. La clave CryptoKey no exportable se almacena en IndexedDB del mismo navegador. La bóveda serializa escrituras, usa revisiones optimistas por expediente para detectar modificaciones concurrentes desde otras pestañas y bloquea nuevas operaciones si el descifrado falla o falta la clave, para no sobrescribir datos con una clave nueva.

Cada expediente puede exportarse como respaldo JSON cifrado con AES-GCM y una contraseña independiente derivada mediante PBKDF2. La restauración verifica la contraseña y el caseId antes de guardar. Si la clave local se perdió pero quedan registros cifrados, el sistema solicita confirmación antes de eliminar esos registros irrecuperables y restaurar el respaldo seleccionado. Los demás expedientes requieren sus propios respaldos. Sin la contraseña no puede recuperarse un respaldo.

El almacén es local a ese navegador/dispositivo. No se sincroniza entre dispositivos. El cifrado no protege frente a un dispositivo comprometido ni frente a código malicioso ejecutado en el mismo origen.

## Procesamiento local
DOCX, XLSX, PPTX, TXT y CSV se extraen en el navegador. PDF utiliza extracción heurística limitada que puede omitir texto con fuentes/CMaps, tablas, columnas o contenido escaneado. No se incluye OCR. El análisis semántico local mediante un modelo LLM no está habilitado.

## Cronología y vencimientos
La cronología es append-only en la interfaz. Los vencimientos siguen usando la ficha existente de actuaciones, que exige registrar fuente y confirmación profesional antes de etiquetar una fecha como verificada. El sistema no calcula automáticamente plazos judiciales ni reemplaza la verificación de notificaciones y cómputos.

## Comparación y versiones
La comparación textual usa subsecuencia común más larga (LCS) para respetar orden y multiplicidad de líneas, con una estrategia lineal de coincidencias ordenadas para entradas extensas. Calcula huellas SHA-256 del texto extraído. No equivale a pericia documental, autenticación, cotejo de firmas ni determinación de adulteración.
