# Documento 4 — Conflicto de sincronización: `server/legalSources.ts`

## 1. Metadatos e identidad del archivo

- **Ruta exacta del archivo:** `server/legalSources.ts`
- **Repositorio GitHub comparado:** `paranderi2014-1/App_web` (rama `main`)
- **Commit base de GitHub:** `df9e9916bf29fda23e63352bf946b85847c8f92d` (2026-12-26T22:27:56Z) — _docs: update legal library audit with CI run 61_
- **Fecha de extracción documental:** 2026-12-27T06:01:33.112Z
- **Estado de la tarea:** Solo lectura / extracción comparativa (no se modificó ningún archivo del proyecto ni se ejecutaron cambios en GitHub).

| Métrica | Versión actual de GitHub | Versión actual de Google AI Studio |
| :--- | :--- | :--- |
| Líneas | 20 | 196 |
| Bytes | 818 | 6657 |
| SHA-256 | `cedf08fa0ad8291882d3b15ceb174f64e54405a2272a3ed90a50d752db54b7b5` | `a582e7cae2ca9a63b91c9ff51a7e54bdc083db8b872afcbfa515c95827e5767f` |

---

## 2. Diferencias entre ambas versiones por secciones

| Líneas GitHub | Líneas AI Studio | Sección | Resumen exacto del cambio |
| :--- | :--- | :--- | :--- |
| (no existe) | 1–113 | Tipos y catálogo oficial de 8 portales prioritarios | AI Studio agrega `SourceHierarchy`, `OfficialSourceCategory`, `OfficialParaguaySourceInfo` y `OFFICIAL_PARAGUAY_SOURCE_CATALOG` con los 8 portales prioritarios (BACN, Gaceta Oficial, CSJ Legislación, CSJ Jurisprudencia, PJ, CSJ Gestión, CSJ Portal y CSJ Ingresos Judiciales) con orden de fallback y capacidades. |
| 1–7 | 115–121 | Allowlist `OFFICIAL_PARAGUAY_LEGAL_HOSTS` | Idéntica en ambas versiones (20 dominios `.gov.py` oficiales). |
| (no existe) | 123–141 | Lista `PRIMARY_HOSTS` | AI Studio define los 17 dominios primarios para distinguir jerarquía primaria vs. secundaria (`silpy.congreso.gov.py` y `congreso.gov.py` quedan como `secundaria` para proyectos/antecedentes). |
| 9–20 | 143–154 | Función `isOfficialParaguayLegalSource(rawUrl)` | Idéntica carácter por carácter en ambas versiones (solo HTTPS, sin usuario/clave/puerto, host exacto o subdominio de la allowlist). |
| (no existe) | 156–196 | Funciones `classifySourceHierarchy` y `selectPrioritySources` | AI Studio añade clasificación de jerarquía (`primaria` | `secundaria` | `no_autorizada`) y selección ordenada de fuentes prioritarias para cadena de respaldo. |

### Diff unificado completo (`diff -u`)

````diff
--- github/server/legalSources.ts@df9e991
+++ aistudio/server/legalSources.ts
@@ -1,3 +1,116 @@
+export type SourceHierarchy = "primaria" | "secundaria" | "no_autorizada";
+
+export type OfficialSourceCategory =
+  | "legislacion"
+  | "publicacion_oficial"
+  | "poder_judicial"
+  | "gestion_csj"
+  | "jurisprudencia"
+  | "ingresos_judiciales";
+
+export interface OfficialParaguaySourceInfo {
+  id: string;
+  label: string;
+  url: string;
+  host: string;
+  category: OfficialSourceCategory;
+  hierarchy: "primaria" | "secundaria";
+  fallbackOrder: number;
+  capabilities: string[];
+  description: string;
+}
+
+export const OFFICIAL_PARAGUAY_SOURCE_CATALOG: readonly OfficialParaguaySourceInfo[] = [
+  {
+    id: "bacn",
+    label: "BACN — Biblioteca y Archivo Central del Congreso Nacional",
+    url: "https://www.bacn.gov.py/leyes-paraguayas",
+    host: "bacn.gov.py",
+    category: "legislacion",
+    hierarchy: "primaria",
+    fallbackOrder: 1,
+    capabilities: ["leyes", "texto_base", "archivo_pdf"],
+    description: "Fuente primaria de texto de leyes nacionales sancionadas y promulgadas.",
+  },
+  {
+    id: "gaceta_oficial",
+    label: "Gaceta Oficial de la Presidencia de la República",
+    url: "https://www.gacetaoficial.gov.py/",
+    host: "gacetaoficial.gov.py",
+    category: "publicacion_oficial",
+    hierarchy: "primaria",
+    fallbackOrder: 2,
+    capabilities: ["publicacion_oficial", "fecha_publicacion", "decretos", "leyes"],
+    description: "Fuente primaria para constatar publicación oficial, número de Gaceta y cómputo de entrada en vigor.",
+  },
+  {
+    id: "csj_legislacion",
+    label: "CSJ — Base de Legislación y Relaciones Normativas",
+    url: "https://www.csj.gov.py/legislacion/",
+    host: "csj.gov.py",
+    category: "legislacion",
+    hierarchy: "primaria",
+    fallbackOrder: 3,
+    capabilities: ["vigencia", "modificaciones", "derogaciones", "reglamentaciones"],
+    description: "Fuente primaria judicial para contrastar vigencia, modificaciones, ampliaciones y derogaciones.",
+  },
+  {
+    id: "csj_jurisprudencia",
+    label: "CSJ — Base de Jurisprudencia",
+    url: "https://www.csj.gov.py/jurisprudencia/",
+    host: "csj.gov.py",
+    category: "jurisprudencia",
+    hierarchy: "primaria",
+    fallbackOrder: 4,
+    capabilities: ["acuerdos_y_sentencias", "jurisprudencia", "salas_csj"],
+    description: "Fuente primaria de jurisprudencia y Acuerdos y Sentencias de la Corte Suprema de Justicia.",
+  },
+  {
+    id: "pj",
+    label: "Poder Judicial del Paraguay",
+    url: "https://www.pj.gov.py/",
+    host: "pj.gov.py",
+    category: "poder_judicial",
+    hierarchy: "primaria",
+    fallbackOrder: 5,
+    capabilities: ["acordadas", "comunicados_oficiales", "feria_judicial", "noticias_judiciales"],
+    description: "Portal institucional oficial del Poder Judicial (acordadas, resoluciones y avisos procesales).",
+  },
+  {
+    id: "csj_gestion",
+    label: "CSJ — Gestión y Servicios Judiciales",
+    url: "https://www.csj.gov.py/gestion/",
+    host: "csj.gov.py",
+    category: "gestion_csj",
+    hierarchy: "primaria",
+    fallbackOrder: 6,
+    capabilities: ["gestion_judicial", "tramites", "acordadas_operativas", "implementacion_gradual"],
+    description: "Portal oficial de gestión judicial, implementación operativa y acordadas administrativas de la CSJ.",
+  },
+  {
+    id: "csj_portal",
+    label: "CSJ — Portal Institucional",
+    url: "https://www.csj.gov.py/portal",
+    host: "csj.gov.py",
+    category: "poder_judicial",
+    hierarchy: "primaria",
+    fallbackOrder: 7,
+    capabilities: ["resoluciones_csj", "institucional", "avisos"],
+    description: "Portal principal de la Corte Suprema de Justicia de la República del Paraguay.",
+  },
+  {
+    id: "csj_ingresos",
+    label: "CSJ — Ingresos Judiciales",
+    url: "https://apps.csj.gov.py/ingresos-judiciales",
+    host: "apps.csj.gov.py",
+    category: "ingresos_judiciales",
+    hierarchy: "primaria",
+    fallbackOrder: 8,
+    capabilities: ["tasas_judiciales", "ingresos_judiciales", "liquidaciones_web"],
+    description: "Sistema oficial de ingresos judiciales, tasas y liquidaciones electrónicas de la CSJ.",
+  },
+];
+
 const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
   "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
   "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
@@ -6,6 +119,26 @@
   "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py", "set.gov.py",
 ];
 
+const PRIMARY_HOSTS = [
+  "bacn.gov.py",
+  "gacetaoficial.gov.py",
+  "csj.gov.py",
+  "pj.gov.py",
+  "presidencia.gov.py",
+  "dnit.gov.py",
+  "dncp.gov.py",
+  "mtess.gov.py",
+  "bcp.gov.py",
+  "mef.gov.py",
+  "tsje.gov.py",
+  "contraloria.gov.py",
+  "ministeriopublico.gov.py",
+  "defensoriapublica.gov.py",
+  "mspbs.gov.py",
+  "mre.gov.py",
+  "mic.gov.py",
+];
+
 export function isOfficialParaguayLegalSource(rawUrl: string): boolean {
   try {
     const url = new URL(rawUrl);
@@ -18,3 +151,46 @@
     return false;
   }
 }
+
+export function classifySourceHierarchy(rawUrl: string): SourceHierarchy {
+  if (!isOfficialParaguayLegalSource(rawUrl)) return "no_autorizada";
+  try {
+    const host = new URL(rawUrl).hostname.toLowerCase();
+    // SILpy / Congreso tracks bills (proyectos) and legislative history, not consolidated enacted law validity
+    if (host === "silpy.congreso.gov.py" || host.endsWith(".silpy.congreso.gov.py")) {
+      return "secundaria";
+    }
+    if (PRIMARY_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
+      return "primaria";
+    }
+    return "secundaria";
+  } catch {
+    return "no_autorizada";
+  }
+}
+
+export function selectPrioritySources(
+  preferredIds: string[] = [],
+  limit = 4
+): OfficialParaguaySourceInfo[] {
+  const byId = new Map(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => [s.id, s]));
+  const selected: OfficialParaguaySourceInfo[] = [];
+  const seen = new Set<string>();
+
+  for (const id of preferredIds) {
+    const found = byId.get(id);
+    if (found && !seen.has(found.id)) {
+      seen.add(found.id);
+      selected.push(found);
+    }
+  }
+  const ordered = [...OFFICIAL_PARAGUAY_SOURCE_CATALOG].sort((a, b) => a.fallbackOrder - b.fallbackOrder);
+  for (const src of ordered) {
+    if (!seen.has(src.id)) {
+      seen.add(src.id);
+      selected.push(src);
+    }
+  }
+  return selected.slice(0, Math.max(1, Math.min(limit, OFFICIAL_PARAGUAY_SOURCE_CATALOG.length)));
+}
+
````

---

## 3. Funciones, mejoras y dependencias por versión

### 3.1. Versión actual de GitHub

**Funciones y características:**
- Allowlist de 20 dominios oficiales paraguayos `.gov.py`.
- Validador estricto `isOfficialParaguayLegalSource(rawUrl)` (HTTPS obligatorio, sin credenciales embebidas, sin puerto personalizado, coincidencia exacta o por subdominio).

**Dependencias:**
- Ninguna dependencia externa ni local (solo `URL` estándar de Node/JS).

### 3.2. Versión actual de Google AI Studio

**Funciones, mejoras y características:**
- Conserva idénticas la allowlist de 20 dominios y la función `isOfficialParaguayLegalSource`.
- Agrega catálogo estructurado `OFFICIAL_PARAGUAY_SOURCE_CATALOG` con los 8 portales oficiales prioritarios, categorías, capacidades y `fallbackOrder`.
- Agrega `classifySourceHierarchy` para diferenciar fuentes primarias de secundarias (`silpy.congreso.gov.py` / `congreso.gov.py`) y no autorizadas.
- Agrega `selectPrioritySources` para priorizar y construir la cadena de respaldo por materia.

**Dependencias:**
- Ninguna dependencia externa ni local (solo `URL` estándar de Node/JS). 100% compatible con Node 22 `--experimental-strip-types`.

---

## 4. Riesgos de reemplazar una versión por otra

### 4.1. Riesgo de reemplazar Google AI Studio con la versión de GitHub
- Rompe inmediatamente la compilación y el arranque de `server.ts`, `server/legalSafety.ts`, `server/legalCache.ts`, `server/legalConnectors.ts`, `server/legalResearchEngine.ts` y `tests/unit.test.ts` en AI Studio.
- Se pierde el catálogo de los 8 portales oficiales prioritarios, el orden de fallback y la clasificación primaria/secundaria.

### 4.2. Riesgo de reemplazar GitHub con la versión de Google AI Studio
- Riesgo técnico prácticamente nulo respecto a compatibilidad hacia atrás: conserva el 100% de la lógica y firma de `isOfficialParaguayLegalSource`, sin añadir dependencias.
- Única consideración jurídica a revisar: en `PRIMARY_HOSTS` se incluyó `mic.gov.py`, `mspbs.gov.py`, `mre.gov.py`, etc. y se dejó `congreso.gov.py`/`silpy.congreso.gov.py` como `secundaria` (tratados como trámites legislativos/proyectos). Validar si ese criterio coincide con la política editorial del proyecto.

---

## 5. Posibles incompatibilidades con los demás archivos del proyecto

- Ninguna incompatibilidad con los archivos actuales de GitHub (es una ampliación estrictamente aditiva y compatible hacia atrás).
- Es dependencia base obligatoria de: `server.ts`, `server/legalSafety.ts`, `server/legalCache.ts`, `server/legalConnectors.ts`, `server/legalResearchEngine.ts` y `tests/unit.test.ts`.

### Estado general verificado en GitHub `main` frente a Google AI Studio
- **Archivos nuevos de AI Studio ausentes en GitHub (HTTP 404):** `server/legalSafety.ts`, `server/legalCache.ts`, `server/legalConnectors.ts`, `server/legalResearchEngine.ts`, `src/components/LegalTracePanel.tsx`.
- **Otros archivos existentes con diferencias entre GitHub y AI Studio:** `src/types.ts` (307L vs 413L), `src/components/ChatView.tsx` (729L vs 742L), `src/components/DraftsView.tsx` (440L vs 448L), `src/components/DocumentsView.tsx` (624L vs 632L), `src/components/SemanticSearchView.tsx` (514L vs 559L), `src/components/CalculatorsView.tsx` (663L vs 669L), `src/components/AccountView.tsx` (724L vs 844L), `src/components/OverviewView.tsx` (353L vs 375L).
- **Archivos base idénticos en ambos lados:** `server/legalLibrary.ts`, `server/legalCorpus.ts`, `.github/workflows/ci.yml`, `package.json`.

---

## 6. Código COMPLETO — Versión actual de GitHub (`server/legalSources.ts`)

> Commit `df9e9916bf29fda23e63352bf946b85847c8f92d` · 20 líneas · 818 bytes · SHA-256: `cedf08fa0ad8291882d3b15ceb174f64e54405a2272a3ed90a50d752db54b7b5`

````ts
const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
  "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
  "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
  "dnit.gov.py", "dncp.gov.py", "mtess.gov.py", "mic.gov.py", "mef.gov.py",
  "bcp.gov.py", "mspbs.gov.py", "mre.gov.py", "ministeriopublico.gov.py",
  "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py", "set.gov.py",
];

export function isOfficialParaguayLegalSource(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return OFFICIAL_PARAGUAY_LEGAL_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}
````

---

## 7. Código COMPLETO — Versión actual de Google AI Studio (`server/legalSources.ts`)

> 196 líneas · 6657 bytes · SHA-256: `a582e7cae2ca9a63b91c9ff51a7e54bdc083db8b872afcbfa515c95827e5767f`

````ts
export type SourceHierarchy = "primaria" | "secundaria" | "no_autorizada";

export type OfficialSourceCategory =
  | "legislacion"
  | "publicacion_oficial"
  | "poder_judicial"
  | "gestion_csj"
  | "jurisprudencia"
  | "ingresos_judiciales";

export interface OfficialParaguaySourceInfo {
  id: string;
  label: string;
  url: string;
  host: string;
  category: OfficialSourceCategory;
  hierarchy: "primaria" | "secundaria";
  fallbackOrder: number;
  capabilities: string[];
  description: string;
}

export const OFFICIAL_PARAGUAY_SOURCE_CATALOG: readonly OfficialParaguaySourceInfo[] = [
  {
    id: "bacn",
    label: "BACN — Biblioteca y Archivo Central del Congreso Nacional",
    url: "https://www.bacn.gov.py/leyes-paraguayas",
    host: "bacn.gov.py",
    category: "legislacion",
    hierarchy: "primaria",
    fallbackOrder: 1,
    capabilities: ["leyes", "texto_base", "archivo_pdf"],
    description: "Fuente primaria de texto de leyes nacionales sancionadas y promulgadas.",
  },
  {
    id: "gaceta_oficial",
    label: "Gaceta Oficial de la Presidencia de la República",
    url: "https://www.gacetaoficial.gov.py/",
    host: "gacetaoficial.gov.py",
    category: "publicacion_oficial",
    hierarchy: "primaria",
    fallbackOrder: 2,
    capabilities: ["publicacion_oficial", "fecha_publicacion", "decretos", "leyes"],
    description: "Fuente primaria para constatar publicación oficial, número de Gaceta y cómputo de entrada en vigor.",
  },
  {
    id: "csj_legislacion",
    label: "CSJ — Base de Legislación y Relaciones Normativas",
    url: "https://www.csj.gov.py/legislacion/",
    host: "csj.gov.py",
    category: "legislacion",
    hierarchy: "primaria",
    fallbackOrder: 3,
    capabilities: ["vigencia", "modificaciones", "derogaciones", "reglamentaciones"],
    description: "Fuente primaria judicial para contrastar vigencia, modificaciones, ampliaciones y derogaciones.",
  },
  {
    id: "csj_jurisprudencia",
    label: "CSJ — Base de Jurisprudencia",
    url: "https://www.csj.gov.py/jurisprudencia/",
    host: "csj.gov.py",
    category: "jurisprudencia",
    hierarchy: "primaria",
    fallbackOrder: 4,
    capabilities: ["acuerdos_y_sentencias", "jurisprudencia", "salas_csj"],
    description: "Fuente primaria de jurisprudencia y Acuerdos y Sentencias de la Corte Suprema de Justicia.",
  },
  {
    id: "pj",
    label: "Poder Judicial del Paraguay",
    url: "https://www.pj.gov.py/",
    host: "pj.gov.py",
    category: "poder_judicial",
    hierarchy: "primaria",
    fallbackOrder: 5,
    capabilities: ["acordadas", "comunicados_oficiales", "feria_judicial", "noticias_judiciales"],
    description: "Portal institucional oficial del Poder Judicial (acordadas, resoluciones y avisos procesales).",
  },
  {
    id: "csj_gestion",
    label: "CSJ — Gestión y Servicios Judiciales",
    url: "https://www.csj.gov.py/gestion/",
    host: "csj.gov.py",
    category: "gestion_csj",
    hierarchy: "primaria",
    fallbackOrder: 6,
    capabilities: ["gestion_judicial", "tramites", "acordadas_operativas", "implementacion_gradual"],
    description: "Portal oficial de gestión judicial, implementación operativa y acordadas administrativas de la CSJ.",
  },
  {
    id: "csj_portal",
    label: "CSJ — Portal Institucional",
    url: "https://www.csj.gov.py/portal",
    host: "csj.gov.py",
    category: "poder_judicial",
    hierarchy: "primaria",
    fallbackOrder: 7,
    capabilities: ["resoluciones_csj", "institucional", "avisos"],
    description: "Portal principal de la Corte Suprema de Justicia de la República del Paraguay.",
  },
  {
    id: "csj_ingresos",
    label: "CSJ — Ingresos Judiciales",
    url: "https://apps.csj.gov.py/ingresos-judiciales",
    host: "apps.csj.gov.py",
    category: "ingresos_judiciales",
    hierarchy: "primaria",
    fallbackOrder: 8,
    capabilities: ["tasas_judiciales", "ingresos_judiciales", "liquidaciones_web"],
    description: "Sistema oficial de ingresos judiciales, tasas y liquidaciones electrónicas de la CSJ.",
  },
];

const OFFICIAL_PARAGUAY_LEGAL_HOSTS = [
  "bacn.gov.py", "csj.gov.py", "pj.gov.py", "gacetaoficial.gov.py",
  "silpy.congreso.gov.py", "congreso.gov.py", "presidencia.gov.py",
  "dnit.gov.py", "dncp.gov.py", "mtess.gov.py", "mic.gov.py", "mef.gov.py",
  "bcp.gov.py", "mspbs.gov.py", "mre.gov.py", "ministeriopublico.gov.py",
  "defensoriapublica.gov.py", "tsje.gov.py", "contraloria.gov.py", "set.gov.py",
];

const PRIMARY_HOSTS = [
  "bacn.gov.py",
  "gacetaoficial.gov.py",
  "csj.gov.py",
  "pj.gov.py",
  "presidencia.gov.py",
  "dnit.gov.py",
  "dncp.gov.py",
  "mtess.gov.py",
  "bcp.gov.py",
  "mef.gov.py",
  "tsje.gov.py",
  "contraloria.gov.py",
  "ministeriopublico.gov.py",
  "defensoriapublica.gov.py",
  "mspbs.gov.py",
  "mre.gov.py",
  "mic.gov.py",
];

export function isOfficialParaguayLegalSource(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return OFFICIAL_PARAGUAY_LEGAL_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

export function classifySourceHierarchy(rawUrl: string): SourceHierarchy {
  if (!isOfficialParaguayLegalSource(rawUrl)) return "no_autorizada";
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    // SILpy / Congreso tracks bills (proyectos) and legislative history, not consolidated enacted law validity
    if (host === "silpy.congreso.gov.py" || host.endsWith(".silpy.congreso.gov.py")) {
      return "secundaria";
    }
    if (PRIMARY_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      return "primaria";
    }
    return "secundaria";
  } catch {
    return "no_autorizada";
  }
}

export function selectPrioritySources(
  preferredIds: string[] = [],
  limit = 4
): OfficialParaguaySourceInfo[] {
  const byId = new Map(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => [s.id, s]));
  const selected: OfficialParaguaySourceInfo[] = [];
  const seen = new Set<string>();

  for (const id of preferredIds) {
    const found = byId.get(id);
    if (found && !seen.has(found.id)) {
      seen.add(found.id);
      selected.push(found);
    }
  }
  const ordered = [...OFFICIAL_PARAGUAY_SOURCE_CATALOG].sort((a, b) => a.fallbackOrder - b.fallbackOrder);
  for (const src of ordered) {
    if (!seen.has(src.id)) {
      seen.add(src.id);
      selected.push(src);
    }
  }
  return selected.slice(0, Math.max(1, Math.min(limit, OFFICIAL_PARAGUAY_SOURCE_CATALOG.length)));
}

````
