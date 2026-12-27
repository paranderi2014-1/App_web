# Documento 3 — Conflicto de sincronización: `tests/unit.test.ts`

## 1. Metadatos e identidad del archivo

- **Ruta exacta del archivo:** `tests/unit.test.ts`
- **Repositorio GitHub comparado:** `paranderi2014-1/App_web` (rama `main`)
- **Commit base de GitHub:** `df9e9916bf29fda23e63352bf946b85847c8f92d` (2026-12-26T22:27:56Z) — _docs: update legal library audit with CI run 61_
- **Fecha de extracción documental:** 2026-12-27T06:01:33.112Z
- **Estado de la tarea:** Solo lectura / extracción comparativa (no se modificó ningún archivo del proyecto ni se ejecutaron cambios en GitHub).

| Métrica | Versión actual de GitHub | Versión actual de Google AI Studio |
| :--- | :--- | :--- |
| Líneas | 315 | 660 |
| Bytes | 15678 | 28320 |
| SHA-256 | `58517dbb6563b82af79ebc8435f8c34fa43aac44686148830c614c410c0847c8` | `acded3120290c1f2de03c4471a2febb303f629dd8fea6d9daf8fe7b8dd43074f` |

---

## 2. Diferencias entre ambas versiones por secciones

| Líneas GitHub | Líneas AI Studio | Sección | Resumen exacto del cambio |
| :--- | :--- | :--- | :--- |
| 25–31 | 25–52 | Importaciones | AI Studio importa `node:fs`, `node:os`, `node:path`, además de `classifySourceHierarchy`, `OFFICIAL_PARAGUAY_SOURCE_CATALOG` desde `../server/legalSources.ts` y los 4 módulos nuevos (`legalSafety.ts`, `legalCache.ts`, `legalConnectors.ts`, `legalResearchEngine.ts`). |
| 32–315 | 53–336 | 23 pruebas existentes | Idénticas línea por línea en ambas versiones (seguridad de archivos, rate limit, Deep Research, validación Zod, cálculos laborales/feriados/feria judicial, migración, XLSX, `verifyLiveOrgMembership`, corpus de 26 normas, `isOfficialParaguayLegalSource` y las 6 pruebas de biblioteca piloto CPC/Ley 7424/Ley 7758/CSJ 58859). |
| (no existe) | 337–660 | 12 pruebas nuevas (10 escenarios + catálogo + seguridad) | AI Studio añade `makeTempStore()` aislado en `/tmp` y 12 tests: catálogo de 8 portales/jerarquía, escenario 1 (`vigente_verificada`), escenario 2 (`modificada` + CPC art. 173), escenario 3 (`derogada` + Ley 4017/2010), escenario 4 (`pendiente_entrada_en_vigor`), escenario 5 (`implementacion_gradual` Ley 7424/2025 + Ley 7758/2026 hasta 2030), escenario 6 (jurisprudencia CSJ 58859 + aviso OCR), escenario 7 (fuente inaccesible + fallback), escenario 8 (contradicción normativa), escenario 9 (caché modificada SHA-256), escenario 10 (evidencia insuficiente) y seguridad (bloqueo de redirección no oficial, strip de HTML/scripts y redacción de PII). |

### Diff unificado completo (`diff -u`)

````diff
--- github/tests/unit.test.ts@df9e991
+++ aistudio/tests/unit.test.ts
@@ -25,9 +25,30 @@
 } from "../src/utils/paraguayLegal.ts";
 import { partitionMigrationItems } from "../src/utils/migration.ts";
 import { verifyLiveOrgMembership } from "../server/auth.ts";
+import fs from "node:fs";
+import os from "node:os";
+import path from "node:path";
 import { PARAGUAY_LEGAL_CORPUS } from "../server/legalCorpus.ts";
-import { isOfficialParaguayLegalSource } from "../server/legalSources.ts";
+import {
+  classifySourceHierarchy,
+  isOfficialParaguayLegalSource,
+  OFFICIAL_PARAGUAY_SOURCE_CATALOG,
+} from "../server/legalSources.ts";
 import { getLegalLibraryDocument, searchLegalLibrary } from "../server/legalLibrary.ts";
+import {
+  analyzeLegalQueryIntent,
+  buildCitationVerificationReport,
+  classifyTemporalStatus,
+  detectVersionConflicts,
+  NORMATIVE_STATUSES,
+} from "../server/legalSafety.ts";
+import { LegalMetadataStore, redactSensitivePreview } from "../server/legalCache.ts";
+import {
+  extractSafeTextFromHtml,
+  fetchOfficialSource,
+  probeOfficialSourcesWithFallback,
+} from "../server/legalConnectors.ts";
+import { prepareDynamicLegalContext } from "../server/legalResearchEngine.ts";
 
 test("security: PDF magic bytes reject spoofed extensions", () => {
   const fakePdf = Buffer.from("not a pdf at all");
@@ -313,3 +334,327 @@
 
 
 test("legal library: Law 7424 repeal date is calculated from Gazette 10 and Law 7758 gradual clause is retained",()=>{const r=getLegalLibraryDocument("py-law-7424-2025-art-200-c");const l=getLegalLibraryDocument("py-law-7758-2026");assert.equal(r?.calculatedEffectiveDate,"14-01-2026");assert.ok(String(r?.versionStatus).includes("GRADUAL_IMPLEMENTATION_SCOPE"));assert.ok(String(l?.text).includes("operatividad integral en el año 2030"));});
+
+// ---------------------------------------------------------------------------
+// Dynamic Legal Research & Safety Architecture — 10 Required Scenarios + Security
+// ---------------------------------------------------------------------------
+function makeTempStore() {
+  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lexia-legal-test-"));
+  const storePath = path.join(dir, "store.json");
+  return {
+    store: new LegalMetadataStore(storePath),
+    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
+  };
+}
+
+test("legal sources catalog: includes all 8 priority official portals with hierarchy", () => {
+  const required = [
+    "https://www.bacn.gov.py/leyes-paraguayas",
+    "https://www.gacetaoficial.gov.py/",
+    "https://www.pj.gov.py/",
+    "https://www.csj.gov.py/gestion/",
+    "https://www.csj.gov.py/portal",
+    "https://www.csj.gov.py/jurisprudencia/",
+    "https://www.csj.gov.py/legislacion/",
+    "https://apps.csj.gov.py/ingresos-judiciales",
+  ];
+  const urls = new Set(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => s.url));
+  for (const u of required) {
+    assert.ok(urls.has(u), `Missing priority official URL: ${u}`);
+    assert.equal(isOfficialParaguayLegalSource(u), true);
+    assert.equal(classifySourceHierarchy(u), "primaria");
+  }
+  assert.equal(classifySourceHierarchy("https://silpy.congreso.gov.py/"), "secundaria");
+  assert.equal(classifySourceHierarchy("https://blog-juridico.example.com/"), "no_autorizada");
+  assert.equal(NORMATIVE_STATUSES.length, 8);
+});
+
+test("scenario 1 (vigente): verified primary norm classifies as vigente_verificada", () => {
+  const assessed = classifyTemporalStatus(
+    {
+      sanctionDate: "2021-11-18",
+      promulgationDate: "2021-12-03",
+      publicationDate: "2021-12-06",
+      entryIntoForceDate: "2022-01-01",
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+    },
+    "2026-12-26"
+  );
+  assert.equal(assessed.status, "vigente_verificada");
+  assert.ok(assessed.datesSummary.some((d) => d.includes("Sanción: 2021-11-18")));
+  assert.ok(assessed.datesSummary.some((d) => d.includes("Publicación oficial: 2021-12-06")));
+  assert.ok(assessed.datesSummary.some((d) => d.includes("Entrada en vigor: 2022-01-01")));
+});
+
+test("scenario 2 (modificada): modified norm and CPC art. 173 keep base and amendment separate", async () => {
+  const assessed = classifyTemporalStatus(
+    {
+      publicationDate: "1988-11-04",
+      modifiedBy: ["Ley N.º 4867/2013"],
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+    },
+    "2026-12-26"
+  );
+  assert.equal(assessed.status, "modificada");
+
+  const { store, cleanup } = makeTempStore();
+  try {
+    const dyn = await prepareDynamicLegalContext("Vigencia actual del artículo 173 del CPC", {
+      module: "test",
+      store,
+      enableLiveProbe: false,
+    });
+    assert.equal(dyn.intent.needsLiveVerification, true);
+    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.id === "py-law-1337-1988-art-173"));
+    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.citation.includes("4867/2013")));
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 3 (derogada): repealed norm (Ley 4017/2010 & CPC art. 701) surfaces repeal status", async () => {
+  const assessed = classifyTemporalStatus(
+    {
+      repealDate: "2022-01-01",
+      repealedBy: ["Ley N.º 6822/2021"],
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+    },
+    "2026-12-26"
+  );
+  assert.equal(assessed.status, "derogada");
+
+  const { store, cleanup } = makeTempStore();
+  try {
+    const dyn = await prepareDynamicLegalContext("¿Sigue vigente la Ley 4017/2010 de firma digital?", {
+      module: "test",
+      store,
+      enableLiveProbe: false,
+    });
+    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.id === "py-law-4017-2010" && h.status === "derogada"));
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 4 (pendiente_entrada_en_vigor): future entry-into-force date is not treated as enforceable", () => {
+  const assessed = classifyTemporalStatus(
+    {
+      sanctionDate: "2026-11-10",
+      promulgationDate: "2026-12-01",
+      publicationDate: "2026-12-05",
+      entryIntoForceDate: "2027-07-01",
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+    },
+    "2026-12-26"
+  );
+  assert.equal(assessed.status, "pendiente_entrada_en_vigor");
+  assert.ok(assessed.effectiveApplicationNote.includes("aún no es exigible"));
+});
+
+test("scenario 5 (implementacion_gradual): Law 7424/2025 + Law 7758/2026 distinguish formal validity vs gradual operativity to 2030", async () => {
+  const assessed = classifyTemporalStatus(
+    {
+      publicationDate: "2025-01-14",
+      entryIntoForceDate: "2026-01-14",
+      repealDate: "2026-01-14",
+      gradualImplementation: true,
+      gradualEndYear: 2030,
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+    },
+    "2026-12-26"
+  );
+  assert.equal(assessed.status, "implementacion_gradual");
+  assert.ok(assessed.effectiveApplicationNote.includes("Plan Maestro"));
+
+  const { store, cleanup } = makeTempStore();
+  try {
+    const dyn = await prepareDynamicLegalContext("Derogación del artículo 701 CPC Ley 7424/2025 y Ley 7758/2026", {
+      module: "test",
+      store,
+      enableLiveProbe: false,
+    });
+    assert.ok(dyn.legalTrace.temporalNotes.some((n) => n.status === "implementacion_gradual"));
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 6 (jurisprudencia): CSJ query activates jurisprudence route and keeps OCR warning visible", async () => {
+  const intent = analyzeLegalQueryIntent("Buscar jurisprudencia CSJ codigo 58859 Sala Constitucional");
+  assert.equal(intent.jurisprudenceRisk, true);
+  assert.ok(intent.recommendedSourceIds.includes("csj_jurisprudencia"));
+
+  const { store, cleanup } = makeTempStore();
+  try {
+    const dyn = await prepareDynamicLegalContext("CSJ 58859 Andrés Rafael Díaz Arza", {
+      module: "test",
+      store,
+      enableLiveProbe: false,
+    });
+    const hit = dyn.legalTrace.auxiliaryHits.find((h) => h.id === "py-csj-58859");
+    assert.ok(hit);
+    assert.equal(hit?.status, "no_comprobada");
+    assert.ok(String(hit?.warning).includes("OCR"));
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 7 (fuente inaccesible): unreachable portal triggers fallback chain and records limitation explicitly", async () => {
+  const { store, cleanup } = makeTempStore();
+  try {
+    const fakeFetch: typeof fetch = async (input) => {
+      const url = String(input);
+      if (url.includes("bacn.gov.py")) {
+        const err = new Error("Timeout");
+        err.name = "AbortError";
+        throw err;
+      }
+      return new Response("<html><title>CSJ Legislación</title><body>Ley vigente de prueba</body></html>", {
+        status: 200,
+        headers: { "content-type": "text/html; charset=utf-8" },
+      });
+    };
+
+    const probe = await probeOfficialSourcesWithFallback(
+      OFFICIAL_PARAGUAY_SOURCE_CATALOG.slice(0, 3),
+      { store, fetchImpl: fakeFetch, maxReachable: 1, timeoutMs: 1000 }
+    );
+    assert.equal(probe.unreachableSources.length, 1);
+    assert.ok(probe.unreachableSources[0].url.includes("bacn.gov.py"));
+    assert.equal(probe.reachableSources.length, 1);
+    assert.ok(probe.reachableSources[0].url.includes("gacetaoficial.gov.py"));
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 8 (contradicción normativa): conflicting statuses, hashes, and dates are reported explicitly", () => {
+  const conflicts = detectVersionConflicts([
+    {
+      normKey: "Ley 7021/2022",
+      sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas",
+      status: "vigente_verificada",
+      effectiveDate: "2023-01-01",
+      contentHash: "aaa111",
+    },
+    {
+      normKey: "Ley 7021/2022",
+      sourceUrl: "https://www.gacetaoficial.gov.py/",
+      status: "modificada",
+      effectiveDate: "2023-09-11",
+      contentHash: "bbb222",
+    },
+  ]);
+  assert.ok(conflicts.some((c) => c.kind === "status_contradiction"));
+  assert.ok(conflicts.some((c) => c.kind === "content_hash_mismatch"));
+  assert.ok(conflicts.some((c) => c.kind === "effective_date_mismatch"));
+
+  const report = buildCitationVerificationReport({
+    sources: [{ url: "https://www.bacn.gov.py/leyes-paraguayas", verifiedLive: true }],
+    excludedSourceCount: 0,
+    conflicts,
+  });
+  assert.equal(report.overallStatus, "no_comprobada");
+});
+
+test("scenario 9 (caché modificada): SHA-256 hash change invalidates cached copy and blocks vigente_verificada claim", async () => {
+  const { store, cleanup } = makeTempStore();
+  try {
+    const targetUrl = "https://www.gacetaoficial.gov.py/";
+    const first = await fetchOfficialSource(targetUrl, {
+      store,
+      fetchImpl: async () =>
+        new Response("<html><title>Gaceta</title><body>Texto versión 1</body></html>", {
+          status: 200,
+          headers: { "content-type": "text/html" },
+        }),
+      ttlMs: 1000,
+      nowMs: 1_000_000,
+    });
+    assert.equal(first.changedSinceCache, false);
+
+    // Within TTL -> returns cached hit without calling fetch
+    const hit = await fetchOfficialSource(targetUrl, {
+      store,
+      fetchImpl: async () => {
+        throw new Error("Should not fetch while fresh");
+      },
+      nowMs: 1_000_500,
+    });
+    assert.equal(hit.fromCache, true);
+
+    // After TTL expires with modified official text -> detects change & invalidates validity
+    const updated = await fetchOfficialSource(targetUrl, {
+      store,
+      fetchImpl: async () =>
+        new Response("<html><title>Gaceta</title><body>Texto versión 2 con reforma</body></html>", {
+          status: 200,
+          headers: { "content-type": "text/html" },
+        }),
+      ttlMs: 1000,
+      nowMs: 1_005_000,
+    });
+    assert.equal(updated.changedSinceCache, true);
+    assert.equal(updated.verificationStatus, "no_comprobada");
+    assert.notEqual(updated.previousContentHash, updated.contentHash);
+
+    const temporal = classifyTemporalStatus({
+      verifiedOfficial: true,
+      sourceHierarchy: "primaria",
+      changedSinceCache: true,
+    });
+    assert.equal(temporal.status, "no_comprobada");
+  } finally {
+    cleanup();
+  }
+});
+
+test("scenario 10 (evidencia insuficiente): empty sources, snippet-only, and secondary sources stay no_comprobada", () => {
+  const report = buildCitationVerificationReport({
+    sources: [],
+    excludedSourceCount: 2,
+  });
+  assert.equal(report.overallStatus, "no_comprobada");
+  assert.ok(report.warnings.some((w) => w.includes("No existe evidencia oficial suficiente")));
+  assert.ok(report.warnings.some((w) => w.includes("excluyeron 2")));
+
+  const snippet = classifyTemporalStatus({ snippetOnly: true, verifiedOfficial: true, sourceHierarchy: "primaria" });
+  assert.equal(snippet.status, "no_comprobada");
+});
+
+test("security: connector blocks non-official redirects, strips scripts from HTML, and redacts trace PII", async () => {
+  const { store, cleanup } = makeTempStore();
+  try {
+    const blocked = await fetchOfficialSource("https://www.gacetaoficial.gov.py/", {
+      store,
+      fetchImpl: async () =>
+        new Response(null, {
+          status: 302,
+          headers: { location: "https://evil.example.com/phish" },
+        }),
+    });
+    assert.equal(blocked.reachable, false);
+    assert.ok(blocked.error?.includes("Redirección bloqueada"));
+
+    const extracted = extractSafeTextFromHtml(
+      "<html><head><title>Norma &amp; Ley</title><script>alert(1)</script><style>.x{}</style></head><body><p>Artículo 1</p></body></html>"
+    );
+    assert.equal(extracted.title, "Norma & Ley");
+    assert.equal(extracted.text.includes("alert(1)"), false);
+    assert.ok(extracted.text.includes("Artículo 1"));
+
+    const redacted = redactSensitivePreview("Cliente juan@estudio.com.py RUC 80012345-6 CI 1234567 tel 0981123456");
+    assert.equal(redacted.includes("juan@estudio.com.py"), false);
+    assert.equal(redacted.includes("80012345-6"), false);
+    assert.equal(redacted.includes("1234567"), false);
+  } finally {
+    cleanup();
+  }
+});
+
````

---

## 3. Funciones, mejoras y dependencias por versión

### 3.1. Versión actual de GitHub

**Funciones y características:**
- 23 pruebas unitarias cubriendo seguridad de uploads, rate limiting, ownership de Deep Research, Zod, derecho laboral/procesal paraguayo, migración, `verifyLiveOrgMembership`, corpus curado, validación de URLs oficiales y biblioteca documental piloto (CPC 1337/1988, Ley 4867/2013, Ley 5330/2014, Ley 7424/2025, Ley 7758/2026, CSJ 58859).

**Dependencias:**
- `node:test`, `node:assert/strict`, `jszip`.
- Módulos: `../server/security.ts`, `../src/utils/paraguayLegal.ts`, `../src/utils/migration.ts`, `../server/auth.ts`, `../server/legalCorpus.ts`, `../server/legalSources.ts`, `../server/legalLibrary.ts`.

### 3.2. Versión actual de Google AI Studio

**Funciones, mejoras y características:**
- Conserva intactas las 23 pruebas originales de GitHub.
- Agrega 12 pruebas automatizadas deterministas (sin red real ni contaminación del repositorio, usando `/tmp` y `fetchImpl` simulado) que validan los 10 escenarios jurídicos obligatorios, el catálogo de 8 portales, la protección contra redirecciones externas, la sanitización HTML y la redacción de PII en trazas.
- Total verificado en AI Studio: 35/35 aprobadas.

**Dependencias:**
- Todas las dependencias de la versión de GitHub.
- Módulos nativos de Node añadidos: `node:fs`, `node:os`, `node:path`.
- Exports nuevos de `../server/legalSources.ts`: `classifySourceHierarchy`, `OFFICIAL_PARAGUAY_SOURCE_CATALOG`.
- Nuevos módulos requeridos (NO existen en GitHub — HTTP 404): `../server/legalSafety.ts`, `../server/legalCache.ts`, `../server/legalConnectors.ts`, `../server/legalResearchEngine.ts`.

---

## 4. Riesgos de reemplazar una versión por otra

### 4.1. Riesgo de reemplazar Google AI Studio con la versión de GitHub
- Se pierde toda la cobertura automatizada de los 10 escenarios jurídicos obligatorios, del catálogo de 8 portales, de la invalidación de caché por SHA-256, del fallback ante portales caídos, del bloqueo de redirecciones externas y de la redacción de PII.

### 4.2. Riesgo de reemplazar GitHub con la versión de Google AI Studio
- Si se integra en GitHub sin subir `server/legalSources.ts` (versión AI Studio) y los 4 módulos nuevos (`legalSafety.ts`, `legalCache.ts`, `legalConnectors.ts`, `legalResearchEngine.ts`), `npm test` y el workflow CI `.github/workflows/ci.yml` fallarán inmediatamente al importar los módulos.

---

## 5. Posibles incompatibilidades con los demás archivos del proyecto

- Requiere `server/legalSources.ts` (versión AI Studio) y los 4 archivos nuevos hoy ausentes en GitHub `main`.
- Se ejecuta mediante `node --experimental-strip-types` (vía `package.json`, idéntico en ambos lados); todos los imports usan extensión `.ts` explícita.
- No contamina `data/legal/` porque cada prueba que instancia `LegalMetadataStore` usa un directorio temporal en `os.tmpdir()` y lo elimina en `finally`.

### Estado general verificado en GitHub `main` frente a Google AI Studio
- **Archivos nuevos de AI Studio ausentes en GitHub (HTTP 404):** `server/legalSafety.ts`, `server/legalCache.ts`, `server/legalConnectors.ts`, `server/legalResearchEngine.ts`, `src/components/LegalTracePanel.tsx`.
- **Otros archivos existentes con diferencias entre GitHub y AI Studio:** `src/types.ts` (307L vs 413L), `src/components/ChatView.tsx` (729L vs 742L), `src/components/DraftsView.tsx` (440L vs 448L), `src/components/DocumentsView.tsx` (624L vs 632L), `src/components/SemanticSearchView.tsx` (514L vs 559L), `src/components/CalculatorsView.tsx` (663L vs 669L), `src/components/AccountView.tsx` (724L vs 844L), `src/components/OverviewView.tsx` (353L vs 375L).
- **Archivos base idénticos en ambos lados:** `server/legalLibrary.ts`, `server/legalCorpus.ts`, `.github/workflows/ci.yml`, `package.json`.

---

## 6. Código COMPLETO — Versión actual de GitHub (`tests/unit.test.ts`)

> Commit `df9e9916bf29fda23e63352bf946b85847c8f92d` · 315 líneas · 15678 bytes · SHA-256: `58517dbb6563b82af79ebc8435f8c34fa43aac44686148830c614c410c0847c8`

````ts
import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  assertSafeZipArchive,
  checkSlidingLimit,
  extractTextFromXlsxSafe,
  isAllowedMediaMagic,
  isPdfMagic,
  isZipMagic,
  resetRateLimitsForTest,
  validateDocumentFile,
  registerResearchOwner,
  verifyResearchOwner,
  DraftRequestSchema,
  isAllowedOrigin,
} from "../server/security.ts";
import {
  calculateParaguayDeadline,
  calculateParaguayLabor,
  getEasterSunday,
  getParaguayHolidaysForYear,
  isFeriaJudicial,
  MINIMUM_WAGE_PRESETS,
} from "../src/utils/paraguayLegal.ts";
import { partitionMigrationItems } from "../src/utils/migration.ts";
import { verifyLiveOrgMembership } from "../server/auth.ts";
import { PARAGUAY_LEGAL_CORPUS } from "../server/legalCorpus.ts";
import { isOfficialParaguayLegalSource } from "../server/legalSources.ts";
import { getLegalLibraryDocument, searchLegalLibrary } from "../server/legalLibrary.ts";

test("security: PDF magic bytes reject spoofed extensions", () => {
  const fakePdf = Buffer.from("not a pdf at all");
  assert.equal(isPdfMagic(fakePdf), false);
  const res = validateDocumentFile("contract.pdf", "application/pdf", fakePdf);
  assert.equal(res.ok, false);

  const realPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
  assert.equal(isPdfMagic(realPdf), true);
  const okRes = validateDocumentFile("contract.pdf", "application/pdf", realPdf);
  assert.equal(okRes.ok, true);
});

test("security: Office OOXML rejects non-ZIP payloads and validates safe archives", async () => {
  const fakeDocx = Buffer.from("<html>evil</html>");
  assert.equal(isZipMagic(fakeDocx), false);
  assert.equal(
    validateDocumentFile("evil.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fakeDocx).ok,
    false
  );

  const zip = new JSZip();
  zip.file("test.txt", "Contenido jurídico de prueba");
  const validZip = await zip.generateAsync({ type: "nodebuffer" });
  assert.equal(isZipMagic(validZip), true);
  const loaded = await assertSafeZipArchive(validZip);
  assert.ok(loaded.files["test.txt"]);
});

test("security: TXT rejects binary NUL payloads and unsupported extensions are denied", () => {
  const binary = Buffer.from([0x41, 0x00, 0x42, 0x43]);
  assert.equal(validateDocumentFile("notes.txt", "text/plain", binary).ok, false);
  assert.equal(validateDocumentFile("script.exe", "application/octet-stream", Buffer.from("MZ")).ok, false);
});

test("security: media magic bytes detect valid PNG/JPEG and reject spoofed image", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(isAllowedMediaMagic(png, "image/png"), true);
  assert.equal(isAllowedMediaMagic(Buffer.from("not png"), "image/png"), false);
});

test("security: sliding-window rate limiter enforces thresholds cleanly", () => {
  resetRateLimitsForTest();
  const base = 1_000_000;
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base).allowed, true);
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 1000).allowed, true);
  const blocked = checkSlidingLimit("u:1", 2, 10_000, base + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  // After window expires, allowed again
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 11_000).allowed, true);
});

test("security: Deep Research ownership prevents cross-user access", () => {
  registerResearchOwner("int_123", "uid_a", "personal_uid_a");
  assert.equal(verifyResearchOwner("int_123", "uid_a", "personal_uid_a"), true);
  assert.equal(verifyResearchOwner("int_123", "uid_b", "personal_uid_b"), false);
  assert.equal(verifyResearchOwner("int_123", "uid_a", "other_org"), false);
  assert.equal(verifyResearchOwner("int_missing", "uid_a", "personal_uid_a"), false);
});

test("validation: DraftRequestSchema rejects non-string fields safely without throwing", () => {
  const bad = DraftRequestSchema.safeParse({ parties: 12345, facts: {} });
  assert.equal(bad.success, false);
  const empty = DraftRequestSchema.safeParse({ parties: "  ", facts: "", terms: "" });
  assert.equal(empty.success, false);
  const valid = DraftRequestSchema.safeParse({ parties: "Juan Pérez c/ Empresa S.A." });
  assert.equal(valid.success, true);
});

test("paraguay legal: minimum wage presets, IPS 9%, and labor liquidation", () => {
  const currentWage = MINIMUM_WAGE_PRESETS[0];
  assert.equal(currentWage.monthlyPyg, 3_044_000);

  const calc = calculateParaguayLabor({
    salary: 3_044_000,
    years: 6,
    months: 8, // >6 months => rounds up to 7 years indemnity
    dismissalType: "injustificado",
    daysWorkedMonth: 15,
    monthsWorkedYear: 6,
    includeNotice: true,
    deductIps: true,
  });

  assert.equal(calc.preavisoDays, 60); // > 60 and <= 120 months
  assert.equal(calc.seniorityYearsForIndemnity, 7);
  assert.equal(calc.isStable, false);
  assert.ok(calc.ipsWorkerDeduction > 0);
  assert.ok(Math.abs(calc.netTotal - (calc.grossTotal - calc.ipsWorkerDeduction)) < 0.01);
});

test("paraguay legal: Semana Santa, decree holidays, and CSJ January judicial recess", () => {
  // 2026 Easter Sunday is April 5, 2026 => Jueves Santo Apr 2, Viernes Santo Apr 3
  const easter2026 = getEasterSunday(2026);
  assert.equal(easter2026.getMonth(), 3);
  assert.equal(easter2026.getDate(), 5);

  const h2026 = getParaguayHolidaysForYear(2026);
  assert.ok(h2026.some((h) => h.date === "2026-04-02" && h.name === "Jueves Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-04-03" && h.name === "Viernes Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-06-22")); // Decreto 6.215/2026

  assert.equal(isFeriaJudicial(new Date(2026, 0, 15)), true);
  assert.equal(isFeriaJudicial(new Date(2026, 1, 1)), false);

  const dl = calculateParaguayDeadline({
    startDate: "2026-01-02",
    daysCount: 5,
    dayType: "habiles",
    includeFeriaJudicial: true,
  });
  assert.ok(dl !== null);
  assert.ok(dl!.skippedFeriaDays >= 20);
  assert.ok(dl!.dueDateIso.startsWith("2026-02-"));
});

test("migration: partitionMigrationItems deduplicates local, remote, and checkpoint entries", () => {
  const local = [
    { id: "a", title: "1" },
    { id: "b", title: "2" },
    { id: "b", title: "dup" },
    { id: "c", title: "3" },
    { id: "d", title: "4" },
  ];
  const remote = new Set(["b"]);
  const checkpoint = new Set(["draft:c"]);
  const res = partitionMigrationItems(local, remote, checkpoint, "draft");
  assert.deepEqual(res.toMigrate.map((x) => x.id), ["a", "d"]);
  assert.equal(res.skipped.length, 3);
});

test("security: JSZip XLSX extractor parses sharedStrings, inline strings, and numbers safely", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/sharedStrings.xml",
    `<?xml version="1.0"?><sst><si><t>Expediente &amp; Parte</t></si><si><t>Monto Gs.</t></si></sst>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook><sheets><sheet name="Liquidación" sheetId="1"/></sheets></workbook>`
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Demanda &lt;Prueba&gt;</t></is></c><c r="B2"><v>3044000</v></c></row></sheetData></worksheet>`
  );
  const xlsxBuf = await zip.generateAsync({ type: "nodebuffer" });
  const text = await extractTextFromXlsxSafe(xlsxBuf);
  assert.ok(text.includes("--- Hoja: Liquidación ---"));
  assert.ok(text.includes("Expediente & Parte, Monto Gs."));
  assert.ok(text.includes("Demanda <Prueba>, 3044000"));
});

test("security: verifyLiveOrgMembership checks live Firestore doc and fails closed", async () => {
  // 1. Personal workspace succeeds without remote lookup
  let called = false;
  const personal = await verifyLiveOrgMembership("tok", "uid_123", "personal_uid_123", async () => {
    called = true;
    return new Response("{}", { status: 500 });
  });
  assert.equal(personal.ok, true);
  assert.equal(called, false);

  // 2. Active org member returns live role
  const active = await verifyLiveOrgMembership("tok_live", "uid_123", "org_estudio_1", async (url, init) => {
    assert.ok(String(url).includes("/organizations/org_estudio_1/members/uid_123"));
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer tok_live");
    return new Response(
      JSON.stringify({
        fields: {
          uid: { stringValue: "uid_123" },
          role: { stringValue: "abogado" },
        },
      }),
      { status: 200 }
    );
  });
  assert.equal(active.ok, true);
  if (active.ok) {
    assert.equal(active.orgRole, "abogado");
  }

  // 3. Revoked / removed member (404 or 403) MUST be denied regardless of old token claims
  const revoked = await verifyLiveOrgMembership("tok_stale_claim", "uid_123", "org_estudio_1", async () => {
    return new Response(JSON.stringify({ error: { status: "NOT_FOUND" } }), { status: 404 });
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.status, 403);

  // 4. Invalid membership UID or unknown role rejected
  const badRole = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_123" }, role: { stringValue: "superroot" } } }),
      { status: 200 }
    );
  });
  assert.equal(badRole.ok, false);
  if (!badRole.ok) assert.equal(badRole.code, "ORG_MEMBERSHIP_INVALID");

  // 5. Network / Firestore outage fails closed with 503 (never falls back to stale claims)
  const outage = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    throw new Error("network down");
  });
  assert.equal(outage.ok, false);
  if (!outage.ok) assert.equal(outage.status, 503);
});

test("security: verifyLiveOrgMembership targets lexia-paraguay-saas (default) database", async () => {
  let capturedUrl = "";
  const res = await verifyLiveOrgMembership("tok", "uid_1", "org_test", async (url) => {
    capturedUrl = String(url);
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_1" }, role: { stringValue: "owner" } } }),
      { status: 200 }
    );
  });
  assert.equal(res.ok, true);
  assert.ok(capturedUrl.includes("/projects/lexia-paraguay-saas/databases/(default)/documents/organizations/org_test/members/uid_1"));
});

test("security: assertSafeZipArchive rejects archives exceeding 500 entries", async () => {
  const zip = new JSZip();
  for (let i = 0; i < 505; i++) {
    zip.file(`f_${i}.txt`, "x");
  }
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  await assert.rejects(() => assertSafeZipArchive(buf));
});

test("security: isAllowedOrigin accepts same-host / localhost and blocks cross-origin", () => {
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "http://localhost:3000" } } as any), true);
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "https://evil.example.com" } } as any), false);
});

test("legal corpus: unique IDs, valid official HTTPS URLs, legal statuses, and corrected Paraguayan norms", () => {
  const validStatuses = new Set(["vigente", "modificada", "derogada", "jurisprudencia", "proyecto"]);
  const seenIds = new Set<string>();
  for (const item of PARAGUAY_LEGAL_CORPUS) {
    assert.equal(seenIds.has(item.id), false, `Duplicate corpus id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(item.sourceUrl.startsWith("https://"), `Invalid URL for ${item.id}`);
    assert.ok(validStatuses.has(item.status), `Invalid status for ${item.id}: ${item.status}`);
    assert.ok(item.organ.trim().length > 0, `Missing organ for ${item.id}`);
  }

  const byId = new Map(PARAGUAY_LEGAL_CORPUS.map((i) => [i.id, i]));
  assert.ok(byId.get("ley-6480-eas")?.citation.includes("6480/2020"));
  assert.equal(byId.get("ley-6480-eas")?.status, "vigente");
  assert.ok(byId.get("ley-6446-bf")?.title.toLowerCase().includes("beneficiarios finales"));
  assert.equal(byId.get("ley-4017-firma")?.status, "derogada");
  assert.equal(byId.get("ley-6822-confianza")?.status, "vigente");
  assert.ok(byId.get("ley-7143-dnit")?.citation.includes("7143/2023"));
  assert.ok(byId.get("ley-7544-feriados")?.citation.includes("7544/2025"));
  assert.ok(byId.get("ley-6480-eas")?.sourceUrl.includes("/leyes-paraguayas/9100/"));
  assert.ok(byId.get("ley-4017-firma")?.sourceUrl.includes("/leyes-paraguayas/3550/"));
  assert.ok(byId.get("ley-7143-dnit")?.sourceUrl.includes("/leyes-paraguayas/12282/"));
  assert.ok(byId.get("decreto-6225-salario-2026")?.citation.includes("6.225/2026"));
  assert.ok(byId.get("acordada-1870-feria-2027")?.sourceUrl.includes("pj.gov.py"));
  assert.ok(byId.get("cp-art-187")?.citation.includes("187"));
  assert.ok(!byId.get("cp-art-187")?.citation.includes("184a"));
});

test("legal sources: only HTTPS official Paraguayan institutional domains are accepted", () => {
  assert.equal(isOfficialParaguayLegalSource("https://www.bacn.gov.py/leyes-paraguayas/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://www.csj.gov.py/legislacion/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://pj.gov.py/jurisprudencia"), true);
  assert.equal(isOfficialParaguayLegalSource("http://www.bacn.gov.py/leyes"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py.evil.example/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://evil-bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://user:pass@bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py:8443/"), false);
  assert.equal(isOfficialParaguayLegalSource("not-a-url"), false);
});


test("legal library: CPC full text is indexed without claiming current consolidation",()=>{const doc=getLegalLibraryDocument("py-law-1337-1988");assert.ok(doc);assert.equal(doc?.versionStatus,"ORIGINAL_TEXT_NOT_CONSOLIDATED");assert.ok(typeof doc?.text==="string"&&doc.text.length>300000);assert.ok((doc?.articles as Array<unknown>)?.length>800);});
test("legal library: article 173 returns base text and identified amendment separately",()=>{const r=searchLegalLibrary("artículo 173");assert.ok(r.hits.some(h=>h.kind==="article"&&h.articleNumber==="173"));assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 4867/2013"));});
test("legal library: article 701 surfaces express repeal by Law 7424/2025",()=>{const r=searchLegalLibrary("artículo 701");assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 5330/2014"));assert.ok(r.hits.some(h=>h.kind==="repeal"&&String(h.citation).includes("7424/2025")));});
test("legal library: CSJ case keeps OCR warning visible",()=>{const d=getLegalLibraryDocument("py-csj-58859");assert.equal(d?.textQuality,"OCR_AND_LAYOUT_ERRORS_PRESENT");assert.ok(String(d?.citationWarning).includes("OCR"));});


test("legal library: Law 7758/2026 is surfaced as a timing issue, not as a repeal conclusion",()=>{const r=searchLegalLibrary("artículo 701");const h=r.hits.find(x=>x.id==="py-law-7758-2026");assert.ok(h);assert.equal(h.kind,"entry_into_force_amendment");assert.ok(String(h.versionStatus).includes("GRADUAL_TO_2030"));});


test("legal library: Law 7424 repeal date is calculated from Gazette 10 and Law 7758 gradual clause is retained",()=>{const r=getLegalLibraryDocument("py-law-7424-2025-art-200-c");const l=getLegalLibraryDocument("py-law-7758-2026");assert.equal(r?.calculatedEffectiveDate,"14-01-2026");assert.ok(String(r?.versionStatus).includes("GRADUAL_IMPLEMENTATION_SCOPE"));assert.ok(String(l?.text).includes("operatividad integral en el año 2030"));});
````

---

## 7. Código COMPLETO — Versión actual de Google AI Studio (`tests/unit.test.ts`)

> 660 líneas · 28320 bytes · SHA-256: `acded3120290c1f2de03c4471a2febb303f629dd8fea6d9daf8fe7b8dd43074f`

````ts
import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  assertSafeZipArchive,
  checkSlidingLimit,
  extractTextFromXlsxSafe,
  isAllowedMediaMagic,
  isPdfMagic,
  isZipMagic,
  resetRateLimitsForTest,
  validateDocumentFile,
  registerResearchOwner,
  verifyResearchOwner,
  DraftRequestSchema,
  isAllowedOrigin,
} from "../server/security.ts";
import {
  calculateParaguayDeadline,
  calculateParaguayLabor,
  getEasterSunday,
  getParaguayHolidaysForYear,
  isFeriaJudicial,
  MINIMUM_WAGE_PRESETS,
} from "../src/utils/paraguayLegal.ts";
import { partitionMigrationItems } from "../src/utils/migration.ts";
import { verifyLiveOrgMembership } from "../server/auth.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PARAGUAY_LEGAL_CORPUS } from "../server/legalCorpus.ts";
import {
  classifySourceHierarchy,
  isOfficialParaguayLegalSource,
  OFFICIAL_PARAGUAY_SOURCE_CATALOG,
} from "../server/legalSources.ts";
import { getLegalLibraryDocument, searchLegalLibrary } from "../server/legalLibrary.ts";
import {
  analyzeLegalQueryIntent,
  buildCitationVerificationReport,
  classifyTemporalStatus,
  detectVersionConflicts,
  NORMATIVE_STATUSES,
} from "../server/legalSafety.ts";
import { LegalMetadataStore, redactSensitivePreview } from "../server/legalCache.ts";
import {
  extractSafeTextFromHtml,
  fetchOfficialSource,
  probeOfficialSourcesWithFallback,
} from "../server/legalConnectors.ts";
import { prepareDynamicLegalContext } from "../server/legalResearchEngine.ts";

test("security: PDF magic bytes reject spoofed extensions", () => {
  const fakePdf = Buffer.from("not a pdf at all");
  assert.equal(isPdfMagic(fakePdf), false);
  const res = validateDocumentFile("contract.pdf", "application/pdf", fakePdf);
  assert.equal(res.ok, false);

  const realPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
  assert.equal(isPdfMagic(realPdf), true);
  const okRes = validateDocumentFile("contract.pdf", "application/pdf", realPdf);
  assert.equal(okRes.ok, true);
});

test("security: Office OOXML rejects non-ZIP payloads and validates safe archives", async () => {
  const fakeDocx = Buffer.from("<html>evil</html>");
  assert.equal(isZipMagic(fakeDocx), false);
  assert.equal(
    validateDocumentFile("evil.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fakeDocx).ok,
    false
  );

  const zip = new JSZip();
  zip.file("test.txt", "Contenido jurídico de prueba");
  const validZip = await zip.generateAsync({ type: "nodebuffer" });
  assert.equal(isZipMagic(validZip), true);
  const loaded = await assertSafeZipArchive(validZip);
  assert.ok(loaded.files["test.txt"]);
});

test("security: TXT rejects binary NUL payloads and unsupported extensions are denied", () => {
  const binary = Buffer.from([0x41, 0x00, 0x42, 0x43]);
  assert.equal(validateDocumentFile("notes.txt", "text/plain", binary).ok, false);
  assert.equal(validateDocumentFile("script.exe", "application/octet-stream", Buffer.from("MZ")).ok, false);
});

test("security: media magic bytes detect valid PNG/JPEG and reject spoofed image", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(isAllowedMediaMagic(png, "image/png"), true);
  assert.equal(isAllowedMediaMagic(Buffer.from("not png"), "image/png"), false);
});

test("security: sliding-window rate limiter enforces thresholds cleanly", () => {
  resetRateLimitsForTest();
  const base = 1_000_000;
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base).allowed, true);
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 1000).allowed, true);
  const blocked = checkSlidingLimit("u:1", 2, 10_000, base + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  // After window expires, allowed again
  assert.equal(checkSlidingLimit("u:1", 2, 10_000, base + 11_000).allowed, true);
});

test("security: Deep Research ownership prevents cross-user access", () => {
  registerResearchOwner("int_123", "uid_a", "personal_uid_a");
  assert.equal(verifyResearchOwner("int_123", "uid_a", "personal_uid_a"), true);
  assert.equal(verifyResearchOwner("int_123", "uid_b", "personal_uid_b"), false);
  assert.equal(verifyResearchOwner("int_123", "uid_a", "other_org"), false);
  assert.equal(verifyResearchOwner("int_missing", "uid_a", "personal_uid_a"), false);
});

test("validation: DraftRequestSchema rejects non-string fields safely without throwing", () => {
  const bad = DraftRequestSchema.safeParse({ parties: 12345, facts: {} });
  assert.equal(bad.success, false);
  const empty = DraftRequestSchema.safeParse({ parties: "  ", facts: "", terms: "" });
  assert.equal(empty.success, false);
  const valid = DraftRequestSchema.safeParse({ parties: "Juan Pérez c/ Empresa S.A." });
  assert.equal(valid.success, true);
});

test("paraguay legal: minimum wage presets, IPS 9%, and labor liquidation", () => {
  const currentWage = MINIMUM_WAGE_PRESETS[0];
  assert.equal(currentWage.monthlyPyg, 3_044_000);

  const calc = calculateParaguayLabor({
    salary: 3_044_000,
    years: 6,
    months: 8, // >6 months => rounds up to 7 years indemnity
    dismissalType: "injustificado",
    daysWorkedMonth: 15,
    monthsWorkedYear: 6,
    includeNotice: true,
    deductIps: true,
  });

  assert.equal(calc.preavisoDays, 60); // > 60 and <= 120 months
  assert.equal(calc.seniorityYearsForIndemnity, 7);
  assert.equal(calc.isStable, false);
  assert.ok(calc.ipsWorkerDeduction > 0);
  assert.ok(Math.abs(calc.netTotal - (calc.grossTotal - calc.ipsWorkerDeduction)) < 0.01);
});

test("paraguay legal: Semana Santa, decree holidays, and CSJ January judicial recess", () => {
  // 2026 Easter Sunday is April 5, 2026 => Jueves Santo Apr 2, Viernes Santo Apr 3
  const easter2026 = getEasterSunday(2026);
  assert.equal(easter2026.getMonth(), 3);
  assert.equal(easter2026.getDate(), 5);

  const h2026 = getParaguayHolidaysForYear(2026);
  assert.ok(h2026.some((h) => h.date === "2026-04-02" && h.name === "Jueves Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-04-03" && h.name === "Viernes Santo"));
  assert.ok(h2026.some((h) => h.date === "2026-06-22")); // Decreto 6.215/2026

  assert.equal(isFeriaJudicial(new Date(2026, 0, 15)), true);
  assert.equal(isFeriaJudicial(new Date(2026, 1, 1)), false);

  const dl = calculateParaguayDeadline({
    startDate: "2026-01-02",
    daysCount: 5,
    dayType: "habiles",
    includeFeriaJudicial: true,
  });
  assert.ok(dl !== null);
  assert.ok(dl!.skippedFeriaDays >= 20);
  assert.ok(dl!.dueDateIso.startsWith("2026-02-"));
});

test("migration: partitionMigrationItems deduplicates local, remote, and checkpoint entries", () => {
  const local = [
    { id: "a", title: "1" },
    { id: "b", title: "2" },
    { id: "b", title: "dup" },
    { id: "c", title: "3" },
    { id: "d", title: "4" },
  ];
  const remote = new Set(["b"]);
  const checkpoint = new Set(["draft:c"]);
  const res = partitionMigrationItems(local, remote, checkpoint, "draft");
  assert.deepEqual(res.toMigrate.map((x) => x.id), ["a", "d"]);
  assert.equal(res.skipped.length, 3);
});

test("security: JSZip XLSX extractor parses sharedStrings, inline strings, and numbers safely", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/sharedStrings.xml",
    `<?xml version="1.0"?><sst><si><t>Expediente &amp; Parte</t></si><si><t>Monto Gs.</t></si></sst>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook><sheets><sheet name="Liquidación" sheetId="1"/></sheets></workbook>`
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Demanda &lt;Prueba&gt;</t></is></c><c r="B2"><v>3044000</v></c></row></sheetData></worksheet>`
  );
  const xlsxBuf = await zip.generateAsync({ type: "nodebuffer" });
  const text = await extractTextFromXlsxSafe(xlsxBuf);
  assert.ok(text.includes("--- Hoja: Liquidación ---"));
  assert.ok(text.includes("Expediente & Parte, Monto Gs."));
  assert.ok(text.includes("Demanda <Prueba>, 3044000"));
});

test("security: verifyLiveOrgMembership checks live Firestore doc and fails closed", async () => {
  // 1. Personal workspace succeeds without remote lookup
  let called = false;
  const personal = await verifyLiveOrgMembership("tok", "uid_123", "personal_uid_123", async () => {
    called = true;
    return new Response("{}", { status: 500 });
  });
  assert.equal(personal.ok, true);
  assert.equal(called, false);

  // 2. Active org member returns live role
  const active = await verifyLiveOrgMembership("tok_live", "uid_123", "org_estudio_1", async (url, init) => {
    assert.ok(String(url).includes("/organizations/org_estudio_1/members/uid_123"));
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer tok_live");
    return new Response(
      JSON.stringify({
        fields: {
          uid: { stringValue: "uid_123" },
          role: { stringValue: "abogado" },
        },
      }),
      { status: 200 }
    );
  });
  assert.equal(active.ok, true);
  if (active.ok) {
    assert.equal(active.orgRole, "abogado");
  }

  // 3. Revoked / removed member (404 or 403) MUST be denied regardless of old token claims
  const revoked = await verifyLiveOrgMembership("tok_stale_claim", "uid_123", "org_estudio_1", async () => {
    return new Response(JSON.stringify({ error: { status: "NOT_FOUND" } }), { status: 404 });
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.status, 403);

  // 4. Invalid membership UID or unknown role rejected
  const badRole = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_123" }, role: { stringValue: "superroot" } } }),
      { status: 200 }
    );
  });
  assert.equal(badRole.ok, false);
  if (!badRole.ok) assert.equal(badRole.code, "ORG_MEMBERSHIP_INVALID");

  // 5. Network / Firestore outage fails closed with 503 (never falls back to stale claims)
  const outage = await verifyLiveOrgMembership("tok", "uid_123", "org_estudio_1", async () => {
    throw new Error("network down");
  });
  assert.equal(outage.ok, false);
  if (!outage.ok) assert.equal(outage.status, 503);
});

test("security: verifyLiveOrgMembership targets lexia-paraguay-saas (default) database", async () => {
  let capturedUrl = "";
  const res = await verifyLiveOrgMembership("tok", "uid_1", "org_test", async (url) => {
    capturedUrl = String(url);
    return new Response(
      JSON.stringify({ fields: { uid: { stringValue: "uid_1" }, role: { stringValue: "owner" } } }),
      { status: 200 }
    );
  });
  assert.equal(res.ok, true);
  assert.ok(capturedUrl.includes("/projects/lexia-paraguay-saas/databases/(default)/documents/organizations/org_test/members/uid_1"));
});

test("security: assertSafeZipArchive rejects archives exceeding 500 entries", async () => {
  const zip = new JSZip();
  for (let i = 0; i < 505; i++) {
    zip.file(`f_${i}.txt`, "x");
  }
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  await assert.rejects(() => assertSafeZipArchive(buf));
});

test("security: isAllowedOrigin accepts same-host / localhost and blocks cross-origin", () => {
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "http://localhost:3000" } } as any), true);
  assert.equal(isAllowedOrigin({ headers: { host: "localhost:3000", origin: "https://evil.example.com" } } as any), false);
});

test("legal corpus: unique IDs, valid official HTTPS URLs, legal statuses, and corrected Paraguayan norms", () => {
  const validStatuses = new Set(["vigente", "modificada", "derogada", "jurisprudencia", "proyecto"]);
  const seenIds = new Set<string>();
  for (const item of PARAGUAY_LEGAL_CORPUS) {
    assert.equal(seenIds.has(item.id), false, `Duplicate corpus id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(item.sourceUrl.startsWith("https://"), `Invalid URL for ${item.id}`);
    assert.ok(validStatuses.has(item.status), `Invalid status for ${item.id}: ${item.status}`);
    assert.ok(item.organ.trim().length > 0, `Missing organ for ${item.id}`);
  }

  const byId = new Map(PARAGUAY_LEGAL_CORPUS.map((i) => [i.id, i]));
  assert.ok(byId.get("ley-6480-eas")?.citation.includes("6480/2020"));
  assert.equal(byId.get("ley-6480-eas")?.status, "vigente");
  assert.ok(byId.get("ley-6446-bf")?.title.toLowerCase().includes("beneficiarios finales"));
  assert.equal(byId.get("ley-4017-firma")?.status, "derogada");
  assert.equal(byId.get("ley-6822-confianza")?.status, "vigente");
  assert.ok(byId.get("ley-7143-dnit")?.citation.includes("7143/2023"));
  assert.ok(byId.get("ley-7544-feriados")?.citation.includes("7544/2025"));
  assert.ok(byId.get("ley-6480-eas")?.sourceUrl.includes("/leyes-paraguayas/9100/"));
  assert.ok(byId.get("ley-4017-firma")?.sourceUrl.includes("/leyes-paraguayas/3550/"));
  assert.ok(byId.get("ley-7143-dnit")?.sourceUrl.includes("/leyes-paraguayas/12282/"));
  assert.ok(byId.get("decreto-6225-salario-2026")?.citation.includes("6.225/2026"));
  assert.ok(byId.get("acordada-1870-feria-2027")?.sourceUrl.includes("pj.gov.py"));
  assert.ok(byId.get("cp-art-187")?.citation.includes("187"));
  assert.ok(!byId.get("cp-art-187")?.citation.includes("184a"));
});

test("legal sources: only HTTPS official Paraguayan institutional domains are accepted", () => {
  assert.equal(isOfficialParaguayLegalSource("https://www.bacn.gov.py/leyes-paraguayas/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://www.csj.gov.py/legislacion/"), true);
  assert.equal(isOfficialParaguayLegalSource("https://pj.gov.py/jurisprudencia"), true);
  assert.equal(isOfficialParaguayLegalSource("http://www.bacn.gov.py/leyes"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py.evil.example/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://evil-bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://user:pass@bacn.gov.py/"), false);
  assert.equal(isOfficialParaguayLegalSource("https://bacn.gov.py:8443/"), false);
  assert.equal(isOfficialParaguayLegalSource("not-a-url"), false);
});


test("legal library: CPC full text is indexed without claiming current consolidation",()=>{const doc=getLegalLibraryDocument("py-law-1337-1988");assert.ok(doc);assert.equal(doc?.versionStatus,"ORIGINAL_TEXT_NOT_CONSOLIDATED");assert.ok(typeof doc?.text==="string"&&doc.text.length>300000);assert.ok((doc?.articles as Array<unknown>)?.length>800);});
test("legal library: article 173 returns base text and identified amendment separately",()=>{const r=searchLegalLibrary("artículo 173");assert.ok(r.hits.some(h=>h.kind==="article"&&h.articleNumber==="173"));assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 4867/2013"));});
test("legal library: article 701 surfaces express repeal by Law 7424/2025",()=>{const r=searchLegalLibrary("artículo 701");assert.ok(r.hits.some(h=>h.kind==="amendment"&&h.citation==="Ley N.º 5330/2014"));assert.ok(r.hits.some(h=>h.kind==="repeal"&&String(h.citation).includes("7424/2025")));});
test("legal library: CSJ case keeps OCR warning visible",()=>{const d=getLegalLibraryDocument("py-csj-58859");assert.equal(d?.textQuality,"OCR_AND_LAYOUT_ERRORS_PRESENT");assert.ok(String(d?.citationWarning).includes("OCR"));});


test("legal library: Law 7758/2026 is surfaced as a timing issue, not as a repeal conclusion",()=>{const r=searchLegalLibrary("artículo 701");const h=r.hits.find(x=>x.id==="py-law-7758-2026");assert.ok(h);assert.equal(h.kind,"entry_into_force_amendment");assert.ok(String(h.versionStatus).includes("GRADUAL_TO_2030"));});


test("legal library: Law 7424 repeal date is calculated from Gazette 10 and Law 7758 gradual clause is retained",()=>{const r=getLegalLibraryDocument("py-law-7424-2025-art-200-c");const l=getLegalLibraryDocument("py-law-7758-2026");assert.equal(r?.calculatedEffectiveDate,"14-01-2026");assert.ok(String(r?.versionStatus).includes("GRADUAL_IMPLEMENTATION_SCOPE"));assert.ok(String(l?.text).includes("operatividad integral en el año 2030"));});

// ---------------------------------------------------------------------------
// Dynamic Legal Research & Safety Architecture — 10 Required Scenarios + Security
// ---------------------------------------------------------------------------
function makeTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lexia-legal-test-"));
  const storePath = path.join(dir, "store.json");
  return {
    store: new LegalMetadataStore(storePath),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test("legal sources catalog: includes all 8 priority official portals with hierarchy", () => {
  const required = [
    "https://www.bacn.gov.py/leyes-paraguayas",
    "https://www.gacetaoficial.gov.py/",
    "https://www.pj.gov.py/",
    "https://www.csj.gov.py/gestion/",
    "https://www.csj.gov.py/portal",
    "https://www.csj.gov.py/jurisprudencia/",
    "https://www.csj.gov.py/legislacion/",
    "https://apps.csj.gov.py/ingresos-judiciales",
  ];
  const urls = new Set(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => s.url));
  for (const u of required) {
    assert.ok(urls.has(u), `Missing priority official URL: ${u}`);
    assert.equal(isOfficialParaguayLegalSource(u), true);
    assert.equal(classifySourceHierarchy(u), "primaria");
  }
  assert.equal(classifySourceHierarchy("https://silpy.congreso.gov.py/"), "secundaria");
  assert.equal(classifySourceHierarchy("https://blog-juridico.example.com/"), "no_autorizada");
  assert.equal(NORMATIVE_STATUSES.length, 8);
});

test("scenario 1 (vigente): verified primary norm classifies as vigente_verificada", () => {
  const assessed = classifyTemporalStatus(
    {
      sanctionDate: "2021-11-18",
      promulgationDate: "2021-12-03",
      publicationDate: "2021-12-06",
      entryIntoForceDate: "2022-01-01",
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
    },
    "2026-12-26"
  );
  assert.equal(assessed.status, "vigente_verificada");
  assert.ok(assessed.datesSummary.some((d) => d.includes("Sanción: 2021-11-18")));
  assert.ok(assessed.datesSummary.some((d) => d.includes("Publicación oficial: 2021-12-06")));
  assert.ok(assessed.datesSummary.some((d) => d.includes("Entrada en vigor: 2022-01-01")));
});

test("scenario 2 (modificada): modified norm and CPC art. 173 keep base and amendment separate", async () => {
  const assessed = classifyTemporalStatus(
    {
      publicationDate: "1988-11-04",
      modifiedBy: ["Ley N.º 4867/2013"],
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
    },
    "2026-12-26"
  );
  assert.equal(assessed.status, "modificada");

  const { store, cleanup } = makeTempStore();
  try {
    const dyn = await prepareDynamicLegalContext("Vigencia actual del artículo 173 del CPC", {
      module: "test",
      store,
      enableLiveProbe: false,
    });
    assert.equal(dyn.intent.needsLiveVerification, true);
    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.id === "py-law-1337-1988-art-173"));
    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.citation.includes("4867/2013")));
  } finally {
    cleanup();
  }
});

test("scenario 3 (derogada): repealed norm (Ley 4017/2010 & CPC art. 701) surfaces repeal status", async () => {
  const assessed = classifyTemporalStatus(
    {
      repealDate: "2022-01-01",
      repealedBy: ["Ley N.º 6822/2021"],
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
    },
    "2026-12-26"
  );
  assert.equal(assessed.status, "derogada");

  const { store, cleanup } = makeTempStore();
  try {
    const dyn = await prepareDynamicLegalContext("¿Sigue vigente la Ley 4017/2010 de firma digital?", {
      module: "test",
      store,
      enableLiveProbe: false,
    });
    assert.ok(dyn.legalTrace.auxiliaryHits.some((h) => h.id === "py-law-4017-2010" && h.status === "derogada"));
  } finally {
    cleanup();
  }
});

test("scenario 4 (pendiente_entrada_en_vigor): future entry-into-force date is not treated as enforceable", () => {
  const assessed = classifyTemporalStatus(
    {
      sanctionDate: "2026-11-10",
      promulgationDate: "2026-12-01",
      publicationDate: "2026-12-05",
      entryIntoForceDate: "2027-07-01",
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
    },
    "2026-12-26"
  );
  assert.equal(assessed.status, "pendiente_entrada_en_vigor");
  assert.ok(assessed.effectiveApplicationNote.includes("aún no es exigible"));
});

test("scenario 5 (implementacion_gradual): Law 7424/2025 + Law 7758/2026 distinguish formal validity vs gradual operativity to 2030", async () => {
  const assessed = classifyTemporalStatus(
    {
      publicationDate: "2025-01-14",
      entryIntoForceDate: "2026-01-14",
      repealDate: "2026-01-14",
      gradualImplementation: true,
      gradualEndYear: 2030,
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
    },
    "2026-12-26"
  );
  assert.equal(assessed.status, "implementacion_gradual");
  assert.ok(assessed.effectiveApplicationNote.includes("Plan Maestro"));

  const { store, cleanup } = makeTempStore();
  try {
    const dyn = await prepareDynamicLegalContext("Derogación del artículo 701 CPC Ley 7424/2025 y Ley 7758/2026", {
      module: "test",
      store,
      enableLiveProbe: false,
    });
    assert.ok(dyn.legalTrace.temporalNotes.some((n) => n.status === "implementacion_gradual"));
  } finally {
    cleanup();
  }
});

test("scenario 6 (jurisprudencia): CSJ query activates jurisprudence route and keeps OCR warning visible", async () => {
  const intent = analyzeLegalQueryIntent("Buscar jurisprudencia CSJ codigo 58859 Sala Constitucional");
  assert.equal(intent.jurisprudenceRisk, true);
  assert.ok(intent.recommendedSourceIds.includes("csj_jurisprudencia"));

  const { store, cleanup } = makeTempStore();
  try {
    const dyn = await prepareDynamicLegalContext("CSJ 58859 Andrés Rafael Díaz Arza", {
      module: "test",
      store,
      enableLiveProbe: false,
    });
    const hit = dyn.legalTrace.auxiliaryHits.find((h) => h.id === "py-csj-58859");
    assert.ok(hit);
    assert.equal(hit?.status, "no_comprobada");
    assert.ok(String(hit?.warning).includes("OCR"));
  } finally {
    cleanup();
  }
});

test("scenario 7 (fuente inaccesible): unreachable portal triggers fallback chain and records limitation explicitly", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("bacn.gov.py")) {
        const err = new Error("Timeout");
        err.name = "AbortError";
        throw err;
      }
      return new Response("<html><title>CSJ Legislación</title><body>Ley vigente de prueba</body></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };

    const probe = await probeOfficialSourcesWithFallback(
      OFFICIAL_PARAGUAY_SOURCE_CATALOG.slice(0, 3),
      { store, fetchImpl: fakeFetch, maxReachable: 1, timeoutMs: 1000 }
    );
    assert.equal(probe.unreachableSources.length, 1);
    assert.ok(probe.unreachableSources[0].url.includes("bacn.gov.py"));
    assert.equal(probe.reachableSources.length, 1);
    assert.ok(probe.reachableSources[0].url.includes("gacetaoficial.gov.py"));
  } finally {
    cleanup();
  }
});

test("scenario 8 (contradicción normativa): conflicting statuses, hashes, and dates are reported explicitly", () => {
  const conflicts = detectVersionConflicts([
    {
      normKey: "Ley 7021/2022",
      sourceUrl: "https://www.bacn.gov.py/leyes-paraguayas",
      status: "vigente_verificada",
      effectiveDate: "2023-01-01",
      contentHash: "aaa111",
    },
    {
      normKey: "Ley 7021/2022",
      sourceUrl: "https://www.gacetaoficial.gov.py/",
      status: "modificada",
      effectiveDate: "2023-09-11",
      contentHash: "bbb222",
    },
  ]);
  assert.ok(conflicts.some((c) => c.kind === "status_contradiction"));
  assert.ok(conflicts.some((c) => c.kind === "content_hash_mismatch"));
  assert.ok(conflicts.some((c) => c.kind === "effective_date_mismatch"));

  const report = buildCitationVerificationReport({
    sources: [{ url: "https://www.bacn.gov.py/leyes-paraguayas", verifiedLive: true }],
    excludedSourceCount: 0,
    conflicts,
  });
  assert.equal(report.overallStatus, "no_comprobada");
});

test("scenario 9 (caché modificada): SHA-256 hash change invalidates cached copy and blocks vigente_verificada claim", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const targetUrl = "https://www.gacetaoficial.gov.py/";
    const first = await fetchOfficialSource(targetUrl, {
      store,
      fetchImpl: async () =>
        new Response("<html><title>Gaceta</title><body>Texto versión 1</body></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      ttlMs: 1000,
      nowMs: 1_000_000,
    });
    assert.equal(first.changedSinceCache, false);

    // Within TTL -> returns cached hit without calling fetch
    const hit = await fetchOfficialSource(targetUrl, {
      store,
      fetchImpl: async () => {
        throw new Error("Should not fetch while fresh");
      },
      nowMs: 1_000_500,
    });
    assert.equal(hit.fromCache, true);

    // After TTL expires with modified official text -> detects change & invalidates validity
    const updated = await fetchOfficialSource(targetUrl, {
      store,
      fetchImpl: async () =>
        new Response("<html><title>Gaceta</title><body>Texto versión 2 con reforma</body></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      ttlMs: 1000,
      nowMs: 1_005_000,
    });
    assert.equal(updated.changedSinceCache, true);
    assert.equal(updated.verificationStatus, "no_comprobada");
    assert.notEqual(updated.previousContentHash, updated.contentHash);

    const temporal = classifyTemporalStatus({
      verifiedOfficial: true,
      sourceHierarchy: "primaria",
      changedSinceCache: true,
    });
    assert.equal(temporal.status, "no_comprobada");
  } finally {
    cleanup();
  }
});

test("scenario 10 (evidencia insuficiente): empty sources, snippet-only, and secondary sources stay no_comprobada", () => {
  const report = buildCitationVerificationReport({
    sources: [],
    excludedSourceCount: 2,
  });
  assert.equal(report.overallStatus, "no_comprobada");
  assert.ok(report.warnings.some((w) => w.includes("No existe evidencia oficial suficiente")));
  assert.ok(report.warnings.some((w) => w.includes("excluyeron 2")));

  const snippet = classifyTemporalStatus({ snippetOnly: true, verifiedOfficial: true, sourceHierarchy: "primaria" });
  assert.equal(snippet.status, "no_comprobada");
});

test("security: connector blocks non-official redirects, strips scripts from HTML, and redacts trace PII", async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const blocked = await fetchOfficialSource("https://www.gacetaoficial.gov.py/", {
      store,
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.example.com/phish" },
        }),
    });
    assert.equal(blocked.reachable, false);
    assert.ok(blocked.error?.includes("Redirección bloqueada"));

    const extracted = extractSafeTextFromHtml(
      "<html><head><title>Norma &amp; Ley</title><script>alert(1)</script><style>.x{}</style></head><body><p>Artículo 1</p></body></html>"
    );
    assert.equal(extracted.title, "Norma & Ley");
    assert.equal(extracted.text.includes("alert(1)"), false);
    assert.ok(extracted.text.includes("Artículo 1"));

    const redacted = redactSensitivePreview("Cliente juan@estudio.com.py RUC 80012345-6 CI 1234567 tel 0981123456");
    assert.equal(redacted.includes("juan@estudio.com.py"), false);
    assert.equal(redacted.includes("80012345-6"), false);
    assert.equal(redacted.includes("1234567"), false);
  } finally {
    cleanup();
  }
});

````
