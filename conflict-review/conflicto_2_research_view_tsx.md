# Documento 2 — Conflicto de sincronización: `src/components/ResearchView.tsx`

## 1. Metadatos e identidad del archivo

- **Ruta exacta del archivo:** `src/components/ResearchView.tsx`
- **Repositorio GitHub comparado:** `paranderi2014-1/App_web` (rama `main`)
- **Commit base de GitHub:** `df9e9916bf29fda23e63352bf946b85847c8f92d` (2026-12-26T22:27:56Z) — _docs: update legal library audit with CI run 61_
- **Fecha de extracción documental:** 2026-12-27T06:01:33.112Z
- **Estado de la tarea:** Solo lectura / extracción comparativa (no se modificó ningún archivo del proyecto ni se ejecutaron cambios en GitHub).

| Métrica | Versión actual de GitHub | Versión actual de Google AI Studio |
| :--- | :--- | :--- |
| Líneas | 609 | 630 |
| Bytes | 28859 | 30060 |
| SHA-256 | `03df2717aed830a7a6237829049c03aa7b66a324a62c1ed39c8d457f14bf1502` | `40808683b9ef42b57bc2ce5381af23fd869e112c52331f502074be9bef5faf99` |

---

## 2. Diferencias entre ambas versiones por secciones

| Líneas GitHub | Líneas AI Studio | Sección | Resumen exacto del cambio |
| :--- | :--- | :--- | :--- |
| 1–10 | 1–11 | Importaciones | AI Studio importa `LegalTrace` desde `../types.ts` y `LegalTracePanel` desde `./LegalTracePanel.tsx`. |
| 40–50 | 41–52 | Estado local de trazabilidad y aviso de biblioteca | AI Studio agrega `webTrace` (`LegalTrace | null`) y `libraryNotice` (`string`). |
| 97–116 | 100–120 | Ejecución de `runWebResearch` | AI Studio limpia `setWebTrace(null)` al iniciar una búsqueda y guarda `setWebTrace(data.legalTrace ?? null)` al recibir la respuesta de `/api/research/web`. |
| 143–149 | 148–155 | Ejecución de `runLibrarySearch` | AI Studio captura `data.verificationNotice` en `libraryNotice` con mensaje fallback explícito de rol auxiliar. |
| 349–354 | 355–363 | Renderizado del informe web | AI Studio renderiza `<LegalTracePanel trace={webTrace} defaultOpen title="Trazabilidad oficial y control temporal" />` debajo de `<MarkdownContent content={webReport} />`. |
| 372–380 | 381–394 | Panel lateral de fuentes oficiales citadas | AI Studio muestra la etiqueta de jerarquía (`src.hierarchy`: `primaria`/`secundaria`) junto a cada URL oficial. |
| 530–536 | 546–556 | Pestaña Biblioteca Documental | AI Studio muestra el banner ámbar `libraryNotice` (compatible con modo claro y oscuro) sobre los resultados de búsqueda local. |

### Diff unificado completo (`diff -u`)

````diff
--- github/src/components/ResearchView.tsx@df9e991
+++ aistudio/src/components/ResearchView.tsx
@@ -1,10 +1,11 @@
 import { useEffect, useMemo, useRef, useState } from "react";
 import { ExternalLink, Globe, Play, Search, Trash2 } from "lucide-react";
-import type { CitationSource, SavedResearch, ServerCapabilities } from "../types.ts";
+import type { CitationSource, LegalTrace, SavedResearch, ServerCapabilities } from "../types.ts";
 import { authenticatedFetch } from "../utils/api.ts";
 import { formatShortDate } from "../utils/storage.ts";
 import { ConfirmDialog } from "./ConfirmDialog.tsx";
 import { ExportButtons } from "./ExportButtons.tsx";
+import { LegalTracePanel } from "./LegalTracePanel.tsx";
 import { MarkdownContent } from "./MarkdownContent.tsx";
 
 interface ResearchViewProps {
@@ -40,11 +41,13 @@
   const [webError, setWebError] = useState("");
   const [webReport, setWebReport] = useState("");
   const [webSources, setWebSources] = useState<CitationSource[]>([]);
+  const [webTrace, setWebTrace] = useState<LegalTrace | null>(null);
   const [libraryQuery, setLibraryQuery] = useState("");
   const [libraryLoading, setLibraryLoading] = useState(false);
   const [libraryError, setLibraryError] = useState("");
   const [libraryHits, setLibraryHits] = useState<any[]>([]);
   const [libraryDocument, setLibraryDocument] = useState<any | null>(null);
+  const [libraryNotice, setLibraryNotice] = useState("");
 
 
   const [deepPrompt, setDeepPrompt] = useState("");
@@ -97,6 +100,7 @@
     setWebError("");
     setWebReport("");
     setWebSources([]);
+    setWebTrace(null);
 
     try {
       const res = await authenticatedFetch("/api/research/web", {
@@ -110,6 +114,7 @@
       const sources = Array.isArray(data.sources) ? data.sources : [];
       setWebReport(report);
       setWebSources(sources);
+      setWebTrace(data.legalTrace ?? null);
 
       const now = new Date().toISOString();
       onPersistResearch?.({
@@ -143,6 +148,7 @@
       const data = await res.json();
       if (!res.ok) throw new Error(data.error || "No se pudo consultar la biblioteca jurídica.");
       setLibraryHits(Array.isArray(data.hits)?data.hits:[]);
+      setLibraryNotice(data.verificationNotice || "Recurso auxiliar local; no sustituye la verificación oficial de vigencia.");
       if (!Array.isArray(data.hits)||data.hits.length===0) setLibraryError("No se encontraron coincidencias en el corpus documental piloto.");
     } catch(err:any) { setLibraryError(err?.message||"Error al consultar la biblioteca jurídica."); }
     finally { setLibraryLoading(false); }
@@ -349,6 +355,9 @@
                   <ExportButtons title={webQuery.slice(0, 60) || "Investigación"} content={webReport} />
                 </div>
                 <MarkdownContent content={webReport} />
+                {webTrace && (
+                  <LegalTracePanel trace={webTrace} defaultOpen title="Trazabilidad oficial y control temporal" />
+                )}
               </article>
 
               <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
@@ -372,7 +381,14 @@
                           <span className="font-medium leading-snug">{src.title || src.url}</span>
                           <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                         </div>
-                        <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">{src.url}</p>
+                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
+                          <span className="truncate">{src.url}</span>
+                          {src.hierarchy && (
+                            <span className="shrink-0 uppercase text-[9px] font-semibold">
+                              {src.hierarchy}
+                            </span>
+                          )}
+                        </div>
                       </a>
                     ))}
                   </div>
@@ -530,6 +546,11 @@
               <input value={libraryQuery} onChange={(e)=>setLibraryQuery(e.target.value)} placeholder="Ej. artículo 173, acción autónoma de nulidad, artículo 701" className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"/>
               <button type="submit" disabled={libraryLoading||!libraryQuery.trim()} className="px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md">{libraryLoading?"Buscando...":"Buscar en biblioteca"}</button>
             </form>
+            {libraryNotice && (
+              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 px-3 py-2 rounded-md">
+                {libraryNotice}
+              </p>
+            )}
             {libraryError&&<p className="text-xs text-[#9E1B32]">{libraryError}</p>}
             {libraryHits.length>0&&<div className="space-y-3 pt-2">{libraryHits.map(hit=><article key={hit.id} className="border border-[#E5E7EB] rounded-md p-4 space-y-2">
               <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold text-[#111827]">{hit.citation||hit.title}</p><p className="text-[11px] text-[#6B7280]">{hit.kind==="article"?"Artículo — texto base":hit.kind==="amendment"?"Ley modificatoria":hit.kind==="repeal"?"Derogación identificada":hit.kind==="case_law"?"Jurisprudencia":"Documento normativo"} · {hit.versionStatus||hit.verificationStatus}</p></div>{hit.kind==="document"&&<button type="button" onClick={()=>void openLibraryDocument(hit.id)} className="text-xs text-[#162B4D] underline">Abrir texto completo</button>}</div>
````

---

## 3. Funciones, mejoras y dependencias por versión

### 3.1. Versión actual de GitHub

**Funciones y características:**
- Tres pestañas: **Búsqueda web fundamentada** (`/api/research/web`), **Investigación profunda** (`/api/research/deep` + polling, gated por `ENABLE_PAID_MODELS`) y **Biblioteca documental** (`/api/legal/library/search` y `/api/legal/library/documents/:id`).
- Historial persistido en Firestore con búsqueda local y eliminación con confirmación.
- Exportación TXT/DOCX/PDF mediante `ExportButtons`.
- Visualización de fuentes oficiales citadas con enlace externo y nota general de contraste.

**Dependencias:**
- `react`, `lucide-react`.
- Tipos desde `../types.ts`: `CitationSource`, `SavedResearch`, `ServerCapabilities`.
- Utilidades: `../utils/api.ts` (`authenticatedFetch`), `../utils/storage.ts` (`formatShortDate`).
- Componentes: `./ConfirmDialog.tsx`, `./ExportButtons.tsx`, `./MarkdownContent.tsx`.

### 3.2. Versión actual de Google AI Studio

**Funciones, mejoras y características:**
- Conserva el 100% de las pestañas, estados, historial, Deep Research y Biblioteca Documental de GitHub.
- Muestra el panel desplegado de trazabilidad (`LegalTracePanel`) con clasificación de 8 estados, control temporal, conflictos, fuentes inaccesibles y referencias auxiliares.
- Muestra jerarquía de cada enlace oficial (`primaria` / `secundaria`) en el panel lateral.
- Muestra explícitamente el aviso de rol auxiliar (`verificationNotice`) en la Biblioteca Documental piloto.

**Dependencias:**
- Todas las dependencias de la versión de GitHub.
- Nuevo tipo requerido en `../types.ts`: `LegalTrace` (y campo opcional `hierarchy?: SourceHierarchy` en `CitationSource`).
- Nuevo componente requerido: `./LegalTracePanel.tsx` (NO existe en GitHub — HTTP 404 verificado).

---

## 4. Riesgos de reemplazar una versión por otra

### 4.1. Riesgo de reemplazar Google AI Studio con la versión de GitHub
- Se pierde la visualización del `LegalTracePanel` en Investigación Web (conflictos, control temporal, portales inaccesibles y alertas de caché invalidada).
- Se pierde la etiqueta visual de jerarquía (`primaria` / `secundaria`) en cada enlace citado.
- Se pierde el aviso explícito de rol auxiliar en los resultados de Biblioteca Documental.

### 4.2. Riesgo de reemplazar GitHub con la versión de Google AI Studio
- Si se integra en GitHub sin actualizar `src/types.ts` (añadiendo `LegalTrace` y `CitationSource.hierarchy`) ni agregar `src/components/LegalTracePanel.tsx`, fallará `tsc --noEmit` y `vite build`.
- Sin los cambios de `server.ts`, los campos `data.legalTrace`, `src.hierarchy` y `data.verificationNotice` llegarán `undefined` (degrada con seguridad porque usa `?? null` y condicionales, pero no muestra trazabilidad).

---

## 5. Posibles incompatibilidades con los demás archivos del proyecto

- Depende de `src/types.ts` (versión AI Studio: 413 líneas vs. 307 líneas en GitHub).
- Depende de `src/components/LegalTracePanel.tsx` (HTTP 404 en GitHub `main`).
- Compatible con `src/App.tsx` (misma interfaz `ResearchViewProps` en ambas versiones — cero cambios de props).
- No rompe `server/legalLibrary.ts` (idéntico en ambos lados) ni `tests/unit.test.ts`.
- Nota menor de diseño: en `ResearchView.tsx` el panel de `libraryNotice` usa clases `dark:*` de Tailwind mientras los contenedores base usan colores claros con overrides CSS `.dark` en `index.css`; conviene verificar visualmente el contraste en modo claro y oscuro.

### Estado general verificado en GitHub `main` frente a Google AI Studio
- **Archivos nuevos de AI Studio ausentes en GitHub (HTTP 404):** `server/legalSafety.ts`, `server/legalCache.ts`, `server/legalConnectors.ts`, `server/legalResearchEngine.ts`, `src/components/LegalTracePanel.tsx`.
- **Otros archivos existentes con diferencias entre GitHub y AI Studio:** `src/types.ts` (307L vs 413L), `src/components/ChatView.tsx` (729L vs 742L), `src/components/DraftsView.tsx` (440L vs 448L), `src/components/DocumentsView.tsx` (624L vs 632L), `src/components/SemanticSearchView.tsx` (514L vs 559L), `src/components/CalculatorsView.tsx` (663L vs 669L), `src/components/AccountView.tsx` (724L vs 844L), `src/components/OverviewView.tsx` (353L vs 375L).
- **Archivos base idénticos en ambos lados:** `server/legalLibrary.ts`, `server/legalCorpus.ts`, `.github/workflows/ci.yml`, `package.json`.

---

## 6. Código COMPLETO — Versión actual de GitHub (`src/components/ResearchView.tsx`)

> Commit `df9e9916bf29fda23e63352bf946b85847c8f92d` · 609 líneas · 28859 bytes · SHA-256: `03df2717aed830a7a6237829049c03aa7b66a324a62c1ed39c8d457f14bf1502`

````tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Globe, Play, Search, Trash2 } from "lucide-react";
import type { CitationSource, SavedResearch, ServerCapabilities } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface ResearchViewProps {
  researches: SavedResearch[];
  onPersistResearch?: (item: SavedResearch) => void;
  onDeleteResearch?: (id: string) => void;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  capabilities?: ServerCapabilities;
  orgId?: string;
}

const FOCUS_OPTIONS = [
  { id: "legislacion", label: "Legislación y decretos (BACN / Gaceta)" },
  { id: "jurisprudencia", label: "Jurisprudencia (CSJ Paraguay)" },
  { id: "tributario", label: "Tributario (DNIT / Ley 6380)" },
  { id: "general", label: "Fuentes oficiales generales" },
];

export function ResearchView({
  researches,
  onPersistResearch,
  onDeleteResearch,
  isAuthenticated,
  onRequireSignIn,
  capabilities,
  orgId,
}: ResearchViewProps) {
  const [tab, setTab] = useState<"web" | "deep" | "library">("web");
  const [webQuery, setWebQuery] = useState("");
  const [focus, setFocus] = useState("legislacion");
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState("");
  const [webReport, setWebReport] = useState("");
  const [webSources, setWebSources] = useState<CitationSource[]>([]);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [libraryHits, setLibraryHits] = useState<any[]>([]);
  const [libraryDocument, setLibraryDocument] = useState<any | null>(null);


  const [deepPrompt, setDeepPrompt] = useState("");
  const [collaborative, setCollaborative] = useState(true);
  const [deepStatus, setDeepStatus] = useState("");
  const [deepInteractionId, setDeepInteractionId] = useState("");
  const [deepReport, setDeepReport] = useState("");
  const [deepThoughts, setDeepThoughts] = useState<string[]>([]);
  const [deepQueries, setDeepQueries] = useState<string[]>([]);
  const [deepSources, setDeepSources] = useState<CitationSource[]>([]);
  const [deepError, setDeepError] = useState("");
  const [deepBusy, setDeepBusy] = useState(false);

  const [historySearch, setHistorySearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedResearch | null>(null);
  const pollRef = useRef<number | null>(null);

  const deepEnabled = Boolean(capabilities?.models?.deepResearch && capabilities?.paidModelsEnabled);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return researches;
    return researches.filter(
      (r) => r.title.toLowerCase().includes(q) || r.query.toLowerCase().includes(q)
    );
  }, [researches, historySearch]);

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const runWebResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webQuery.trim() || webLoading) return;
    if (!isAuthenticated) {
      setWebError("Inicia sesión con Google para ejecutar investigaciones.");
      onRequireSignIn?.();
      return;
    }
    setWebLoading(true);
    setWebError("");
    setWebReport("");
    setWebSources([]);

    try {
      const res = await authenticatedFetch("/api/research/web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: webQuery.trim(), focus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo completar la investigación.");
      const report = data.report || "";
      const sources = Array.isArray(data.sources) ? data.sources : [];
      setWebReport(report);
      setWebSources(sources);

      const now = new Date().toISOString();
      onPersistResearch?.({
        id: `res-${Date.now()}`,
        mode: "web",
        title: webQuery.trim().slice(0, 110),
        query: webQuery.trim(),
        focus,
        status: "completed",
        report,
        sources,
        thoughts: Array.isArray(data.thoughts) ? data.thoughts : [],
        createdAt: now,
        updatedAt: now,
        orgId,
      });
    } catch (err: any) {
      setWebError(err?.message || "Error al investigar en fuentes web.");
    } finally {
      setWebLoading(false);
    }
  };

  const runLibrarySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!libraryQuery.trim() || libraryLoading) return;
    if (!isAuthenticated) { setLibraryError("Inicia sesión para consultar la biblioteca jurídica."); onRequireSignIn?.(); return; }
    setLibraryLoading(true); setLibraryError(""); setLibraryDocument(null);
    try {
      const res = await authenticatedFetch("/api/legal/library/search", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({query:libraryQuery.trim(),limit:20}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo consultar la biblioteca jurídica.");
      setLibraryHits(Array.isArray(data.hits)?data.hits:[]);
      if (!Array.isArray(data.hits)||data.hits.length===0) setLibraryError("No se encontraron coincidencias en el corpus documental piloto.");
    } catch(err:any) { setLibraryError(err?.message||"Error al consultar la biblioteca jurídica."); }
    finally { setLibraryLoading(false); }
  };
  const openLibraryDocument = async (id:string) => {
    try {
      const res=await authenticatedFetch(`/api/legal/library/documents/${encodeURIComponent(id)}`);
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||"No se pudo abrir el documento.");
      setLibraryDocument(data.document??null);
    } catch(err:any) { setLibraryError(err?.message||"No se pudo abrir el documento completo."); }
  };

  const startPolling = (id: string, recordId: string, promptText: string) => {
    stopPolling();
    const pollOnce = async () => {
      try {
        const res = await authenticatedFetch(`/api/research/deep/${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error consultando el estado.");
        setDeepStatus(data.status || "in_progress");
        const thoughts = Array.isArray(data.thoughts) ? data.thoughts : [];
        const queries = Array.isArray(data.searchQueries) ? data.searchQueries : [];
        const sources = Array.isArray(data.sources) ? data.sources : [];
        setDeepThoughts(thoughts);
        setDeepQueries(queries);
        setDeepSources(sources);
        if (data.report) setDeepReport(data.report);

        if (data.status === "completed") {
          stopPolling();
          setDeepBusy(false);
          const now = new Date().toISOString();
          onPersistResearch?.({
            id: recordId,
            mode: "deep",
            title: promptText.slice(0, 110),
            query: promptText,
            focus: "general",
            status: "completed",
            report: data.report || "",
            sources,
            thoughts,
            interactionId: id,
            createdAt: now,
            updatedAt: now,
            orgId,
          });
        } else if (data.status === "failed" || data.status === "cancelled") {
          stopPolling();
          setDeepBusy(false);
          setDeepError(data.error || "La investigación profunda finalizó con error.");
        }
      } catch (err: any) {
        stopPolling();
        setDeepBusy(false);
        setDeepError(err?.message || "Error de conexión al consultar la investigación.");
      }
    };
    void pollOnce();
    pollRef.current = window.setInterval(() => void pollOnce(), 6000);
  };

  const startDeepResearch = async (approvePlan = false) => {
    if (!deepEnabled) {
      setDeepError(
        "La investigación profunda está desactivada en este servidor porque requiere facturación habilitada (ENABLE_PAID_MODELS=\"true\")."
      );
      return;
    }
    if (!isAuthenticated) {
      setDeepError("Inicia sesión con Google para ejecutar investigaciones profundas.");
      onRequireSignIn?.();
      return;
    }
    if (!approvePlan && !deepPrompt.trim()) return;
    setDeepBusy(true);
    setDeepError("");
    if (!approvePlan) {
      setDeepReport("");
      setDeepThoughts([]);
      setDeepQueries([]);
      setDeepSources([]);
    }
    setDeepStatus("in_progress");

    try {
      const promptText = deepPrompt.trim() || "Ejecuta el plan aprobado.";
      const res = await authenticatedFetch("/api/research/deep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          collaborativePlanning: approvePlan ? false : collaborative,
          previousInteractionId: approvePlan ? deepInteractionId : undefined,
          approvePlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo iniciar la investigación profunda.");
      setDeepInteractionId(data.interactionId);
      startPolling(data.interactionId, `deep-${Date.now()}`, promptText);
    } catch (err: any) {
      setDeepBusy(false);
      setDeepStatus("");
      setDeepError(err?.message || "No se pudo iniciar el agente.");
    }
  };

  const openSaved = (item: SavedResearch) => {
    if (item.mode === "deep") {
      setTab("deep");
      setDeepPrompt(item.query);
      setDeepReport(item.report);
      setDeepSources(item.sources);
      setDeepThoughts(item.thoughts ?? []);
      setDeepStatus(item.status);
    } else {
      setTab("web");
      setWebQuery(item.query);
      setFocus(item.focus);
      setWebReport(item.report);
      setWebSources(item.sources);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">Investigación Legal</h1>
          <p className="text-sm text-[#4B5563]">
            Contrasta vigencia normativa, acordadas y resoluciones administrativas paraguayas con
            citas web verificables e historial guardado en la nube.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            onClick={() => setTab("web")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "web" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Búsqueda web fundamentada
          </button>
          <button
            type="button"
            onClick={() => setTab("deep")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "deep" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Investigación profunda {!deepEnabled ? "(desactivado)" : ""}
          </button>
          <button type="button" onClick={() => setTab("library")} className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${tab==="library"?"bg-white text-[#111827]":"text-[#4B5563]"}`}>Biblioteca documental</button>
        </div>
      </div>

      {tab === "web" ? (
        <div className="space-y-6">
          <form onSubmit={(e) => void runWebResearch(e)} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <textarea
              rows={3}
              value={webQuery}
              onChange={(e) => setWebQuery(e.target.value)}
              placeholder="Ej. Novedades reglamentarias de la Ley N° 7021/2022 y procedimiento de protestas ante la DNCP..."
              className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs font-medium"
              >
                {FOCUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={webLoading || !webQuery.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                {webLoading ? "Investigando..." : "Investigar ahora"}
              </button>
            </div>
            {webError && (
              <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                {webError}
              </p>
            )}
          </form>

          {webReport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <article className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 lg:p-8 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                  <h2 className="text-sm font-semibold text-[#111827]">Informe jurídico</h2>
                  <ExportButtons title={webQuery.slice(0, 60) || "Investigación"} content={webReport} />
                </div>
                <MarkdownContent content={webReport} />
              </article>

              <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Fuentes oficiales citadas ({webSources.length})
                </h2>
                <p className="text-[11px] text-[#6B7280]">Enlaces HTTPS de dominios institucionales paraguayos admitidos. La vigencia de cada norma debe contrastarse en su ficha oficial.</p>
                {webSources.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No se devolvieron enlaces externos.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-xs text-[#162B4D] hover:text-[#9E1B32]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium leading-snug">{src.title || src.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">{src.url}</p>
                      </a>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      ) : tab === "deep" ? (
        <div className="space-y-6">
          {!deepEnabled ? (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-2">
              <p className="text-sm font-semibold text-[#111827]">
                Módulo de pago no habilitado en este entorno
              </p>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                El agente autónomo de investigación profunda (deep-research-preview-04-2026) fue
                desactivado porque no se configuró una clave con facturación habilitada
                (<code>ENABLE_PAID_MODELS=&quot;true&quot;</code>). Utiliza la pestaña «Búsqueda
                web fundamentada» para consultar fuentes oficiales paraguayas.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <textarea
                rows={3}
                value={deepPrompt}
                onChange={(e) => setDeepPrompt(e.target.value)}
                placeholder="Ej. Estudio comparativo sobre protección de datos personales en Paraguay..."
                className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={collaborative}
                    onChange={(e) => setCollaborative(e.target.checked)}
                  />
                  Planificación colaborativa
                </label>
                <div className="flex items-center gap-2">
                  {deepStatus === "completed" && collaborative && deepInteractionId && !deepBusy && (
                    <button
                      type="button"
                      onClick={() => void startDeepResearch(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9E1B32] rounded-md cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Aprobar y ejecutar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void startDeepResearch(false)}
                    disabled={deepBusy || !deepPrompt.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    {deepBusy ? "Investigando..." : "Iniciar investigación"}
                  </button>
                </div>
              </div>
              {deepError && (
                <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                  {deepError}
                </p>
              )}
            </div>
          )}

          {(deepReport || deepThoughts.length > 0 || deepQueries.length > 0 || deepSources.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-4">
                {(deepThoughts.length > 0 || deepQueries.length > 0) && (
                  <details className="bg-white border border-[#E5E7EB] p-4 text-xs text-[#4B5563]">
                    <summary className="font-semibold text-[#111827] cursor-pointer">
                      Razonamiento y consultas ejecutadas ({deepThoughts.length} pasos · {deepQueries.length} búsquedas)
                    </summary>
                    <div className="mt-3 space-y-3">
                      {deepQueries.length > 0 && (
                        <div>
                          <p className="font-medium text-[#111827] mb-1">Consultas realizadas</p>
                          <ul className="list-disc ml-5 space-y-1">
                            {deepQueries.map((q, idx) => (
                              <li key={`${q}-${idx}`}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {deepThoughts.length > 0 && (
                        <div>
                          <p className="font-medium text-[#111827] mb-1">Etapas de análisis</p>
                          <ul className="list-disc ml-5 space-y-1">
                            {deepThoughts.map((t, idx) => (
                              <li key={idx}>{t}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                )}

                {deepReport && (
                  <article className="bg-white border border-[#E5E7EB] p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                      <h2 className="text-sm font-semibold text-[#111827]">
                        Informe profundo ({deepStatus})
                      </h2>
                      <ExportButtons
                        title={deepPrompt.slice(0, 60) || "Investigación profunda"}
                        content={deepReport}
                      />
                    </div>
                    <MarkdownContent content={deepReport} />
                  </article>
                )}
              </div>

              <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Fuentes citadas ({deepSources.length})
                </h2>
                {deepSources.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No se devolvieron enlaces externos.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {deepSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-xs text-[#162B4D] hover:text-[#9E1B32]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium leading-snug">{src.title || src.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">{src.url}</p>
                      </a>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827]">Biblioteca jurídica paraguaya — búsqueda por artículo</h2>
            <p className="text-xs text-[#6B7280]">Corpus piloto: Código Procesal Civil, Ley N.º 1.337/1988, tres leyes modificatorias, derogación del artículo 701 por Ley N.º 7424/2025 y un fallo CSJ. Cobertura parcial; no equivale a una consolidación integral.</p>
            <form onSubmit={(e)=>void runLibrarySearch(e)} className="flex flex-col sm:flex-row gap-2">
              <input value={libraryQuery} onChange={(e)=>setLibraryQuery(e.target.value)} placeholder="Ej. artículo 173, acción autónoma de nulidad, artículo 701" className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"/>
              <button type="submit" disabled={libraryLoading||!libraryQuery.trim()} className="px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md">{libraryLoading?"Buscando...":"Buscar en biblioteca"}</button>
            </form>
            {libraryError&&<p className="text-xs text-[#9E1B32]">{libraryError}</p>}
            {libraryHits.length>0&&<div className="space-y-3 pt-2">{libraryHits.map(hit=><article key={hit.id} className="border border-[#E5E7EB] rounded-md p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold text-[#111827]">{hit.citation||hit.title}</p><p className="text-[11px] text-[#6B7280]">{hit.kind==="article"?"Artículo — texto base":hit.kind==="amendment"?"Ley modificatoria":hit.kind==="repeal"?"Derogación identificada":hit.kind==="case_law"?"Jurisprudencia":"Documento normativo"} · {hit.versionStatus||hit.verificationStatus}</p></div>{hit.kind==="document"&&<button type="button" onClick={()=>void openLibraryDocument(hit.id)} className="text-xs text-[#162B4D] underline">Abrir texto completo</button>}</div>
              {hit.text&&<p className="text-xs text-[#374151] whitespace-pre-wrap line-clamp-10">{hit.text}</p>}
              {hit.citationWarning&&<p className="text-[11px] text-[#9E1B32]">{hit.citationWarning}</p>}
              {hit.sourceUrl&&<a href={hit.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-[#162B4D] underline">Abrir fuente institucional <ExternalLink className="w-3 h-3"/></a>}
            </article>)}</div>}
          </div>
          {libraryDocument&&<article className="bg-white border border-[#E5E7EB] p-5 space-y-3">
            <div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-semibold text-[#111827]">{libraryDocument.citation||libraryDocument.title}</h3><button type="button" onClick={()=>setLibraryDocument(null)} className="text-xs text-[#6B7280] underline">Cerrar</button></div>
            <p className="text-[11px] text-[#9E1B32]">{libraryDocument.versionStatus||libraryDocument.verificationStatus} — no está certificado como texto consolidado ni vigente.</p>
            <div className="max-h-[65vh] overflow-auto border border-[#E5E7EB] p-3"><pre className="text-[11px] leading-relaxed whitespace-pre-wrap font-sans">{libraryDocument.text||"No hay texto íntegro disponible."}</pre></div>
            {libraryDocument.officialSourceUrl&&<a href={libraryDocument.officialSourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#162B4D] underline">Consultar fuente oficial original</a>}
          </article>}
        </div>
      )}

      {/* Persisted Research History */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#111827]">
            Historial de investigaciones ({researches.length})
          </h2>
          <input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Filtrar historial..."
            className="border border-[#D1D5DB] bg-white rounded-md px-3 py-1.5 text-xs"
          />
        </div>
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {filteredHistory.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">No hay investigaciones guardadas aún.</p>
          ) : (
            filteredHistory.map((item) => (
              <div
                key={item.id}
                onClick={() => openSaved(item)}
                className="group px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827] truncate">{item.title}</p>
                  <p className="text-[11px] text-[#6B7280]">
                    {item.mode === "deep" ? "Deep Research" : "Web fundamentada"} ·{" "}
                    {formatShortDate(item.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar investigación"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(item);
                  }}
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta investigación?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}» de tu historial.`}
        onConfirm={() => {
          if (deleteTarget) onDeleteResearch?.(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
````

---

## 7. Código COMPLETO — Versión actual de Google AI Studio (`src/components/ResearchView.tsx`)

> 630 líneas · 30060 bytes · SHA-256: `40808683b9ef42b57bc2ce5381af23fd869e112c52331f502074be9bef5faf99`

````tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Globe, Play, Search, Trash2 } from "lucide-react";
import type { CitationSource, LegalTrace, SavedResearch, ServerCapabilities } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface ResearchViewProps {
  researches: SavedResearch[];
  onPersistResearch?: (item: SavedResearch) => void;
  onDeleteResearch?: (id: string) => void;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  capabilities?: ServerCapabilities;
  orgId?: string;
}

const FOCUS_OPTIONS = [
  { id: "legislacion", label: "Legislación y decretos (BACN / Gaceta)" },
  { id: "jurisprudencia", label: "Jurisprudencia (CSJ Paraguay)" },
  { id: "tributario", label: "Tributario (DNIT / Ley 6380)" },
  { id: "general", label: "Fuentes oficiales generales" },
];

export function ResearchView({
  researches,
  onPersistResearch,
  onDeleteResearch,
  isAuthenticated,
  onRequireSignIn,
  capabilities,
  orgId,
}: ResearchViewProps) {
  const [tab, setTab] = useState<"web" | "deep" | "library">("web");
  const [webQuery, setWebQuery] = useState("");
  const [focus, setFocus] = useState("legislacion");
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState("");
  const [webReport, setWebReport] = useState("");
  const [webSources, setWebSources] = useState<CitationSource[]>([]);
  const [webTrace, setWebTrace] = useState<LegalTrace | null>(null);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [libraryHits, setLibraryHits] = useState<any[]>([]);
  const [libraryDocument, setLibraryDocument] = useState<any | null>(null);
  const [libraryNotice, setLibraryNotice] = useState("");


  const [deepPrompt, setDeepPrompt] = useState("");
  const [collaborative, setCollaborative] = useState(true);
  const [deepStatus, setDeepStatus] = useState("");
  const [deepInteractionId, setDeepInteractionId] = useState("");
  const [deepReport, setDeepReport] = useState("");
  const [deepThoughts, setDeepThoughts] = useState<string[]>([]);
  const [deepQueries, setDeepQueries] = useState<string[]>([]);
  const [deepSources, setDeepSources] = useState<CitationSource[]>([]);
  const [deepError, setDeepError] = useState("");
  const [deepBusy, setDeepBusy] = useState(false);

  const [historySearch, setHistorySearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedResearch | null>(null);
  const pollRef = useRef<number | null>(null);

  const deepEnabled = Boolean(capabilities?.models?.deepResearch && capabilities?.paidModelsEnabled);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return researches;
    return researches.filter(
      (r) => r.title.toLowerCase().includes(q) || r.query.toLowerCase().includes(q)
    );
  }, [researches, historySearch]);

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const runWebResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webQuery.trim() || webLoading) return;
    if (!isAuthenticated) {
      setWebError("Inicia sesión con Google para ejecutar investigaciones.");
      onRequireSignIn?.();
      return;
    }
    setWebLoading(true);
    setWebError("");
    setWebReport("");
    setWebSources([]);
    setWebTrace(null);

    try {
      const res = await authenticatedFetch("/api/research/web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: webQuery.trim(), focus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo completar la investigación.");
      const report = data.report || "";
      const sources = Array.isArray(data.sources) ? data.sources : [];
      setWebReport(report);
      setWebSources(sources);
      setWebTrace(data.legalTrace ?? null);

      const now = new Date().toISOString();
      onPersistResearch?.({
        id: `res-${Date.now()}`,
        mode: "web",
        title: webQuery.trim().slice(0, 110),
        query: webQuery.trim(),
        focus,
        status: "completed",
        report,
        sources,
        thoughts: Array.isArray(data.thoughts) ? data.thoughts : [],
        createdAt: now,
        updatedAt: now,
        orgId,
      });
    } catch (err: any) {
      setWebError(err?.message || "Error al investigar en fuentes web.");
    } finally {
      setWebLoading(false);
    }
  };

  const runLibrarySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!libraryQuery.trim() || libraryLoading) return;
    if (!isAuthenticated) { setLibraryError("Inicia sesión para consultar la biblioteca jurídica."); onRequireSignIn?.(); return; }
    setLibraryLoading(true); setLibraryError(""); setLibraryDocument(null);
    try {
      const res = await authenticatedFetch("/api/legal/library/search", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({query:libraryQuery.trim(),limit:20}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo consultar la biblioteca jurídica.");
      setLibraryHits(Array.isArray(data.hits)?data.hits:[]);
      setLibraryNotice(data.verificationNotice || "Recurso auxiliar local; no sustituye la verificación oficial de vigencia.");
      if (!Array.isArray(data.hits)||data.hits.length===0) setLibraryError("No se encontraron coincidencias en el corpus documental piloto.");
    } catch(err:any) { setLibraryError(err?.message||"Error al consultar la biblioteca jurídica."); }
    finally { setLibraryLoading(false); }
  };
  const openLibraryDocument = async (id:string) => {
    try {
      const res=await authenticatedFetch(`/api/legal/library/documents/${encodeURIComponent(id)}`);
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||"No se pudo abrir el documento.");
      setLibraryDocument(data.document??null);
    } catch(err:any) { setLibraryError(err?.message||"No se pudo abrir el documento completo."); }
  };

  const startPolling = (id: string, recordId: string, promptText: string) => {
    stopPolling();
    const pollOnce = async () => {
      try {
        const res = await authenticatedFetch(`/api/research/deep/${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Error consultando el estado.");
        setDeepStatus(data.status || "in_progress");
        const thoughts = Array.isArray(data.thoughts) ? data.thoughts : [];
        const queries = Array.isArray(data.searchQueries) ? data.searchQueries : [];
        const sources = Array.isArray(data.sources) ? data.sources : [];
        setDeepThoughts(thoughts);
        setDeepQueries(queries);
        setDeepSources(sources);
        if (data.report) setDeepReport(data.report);

        if (data.status === "completed") {
          stopPolling();
          setDeepBusy(false);
          const now = new Date().toISOString();
          onPersistResearch?.({
            id: recordId,
            mode: "deep",
            title: promptText.slice(0, 110),
            query: promptText,
            focus: "general",
            status: "completed",
            report: data.report || "",
            sources,
            thoughts,
            interactionId: id,
            createdAt: now,
            updatedAt: now,
            orgId,
          });
        } else if (data.status === "failed" || data.status === "cancelled") {
          stopPolling();
          setDeepBusy(false);
          setDeepError(data.error || "La investigación profunda finalizó con error.");
        }
      } catch (err: any) {
        stopPolling();
        setDeepBusy(false);
        setDeepError(err?.message || "Error de conexión al consultar la investigación.");
      }
    };
    void pollOnce();
    pollRef.current = window.setInterval(() => void pollOnce(), 6000);
  };

  const startDeepResearch = async (approvePlan = false) => {
    if (!deepEnabled) {
      setDeepError(
        "La investigación profunda está desactivada en este servidor porque requiere facturación habilitada (ENABLE_PAID_MODELS=\"true\")."
      );
      return;
    }
    if (!isAuthenticated) {
      setDeepError("Inicia sesión con Google para ejecutar investigaciones profundas.");
      onRequireSignIn?.();
      return;
    }
    if (!approvePlan && !deepPrompt.trim()) return;
    setDeepBusy(true);
    setDeepError("");
    if (!approvePlan) {
      setDeepReport("");
      setDeepThoughts([]);
      setDeepQueries([]);
      setDeepSources([]);
    }
    setDeepStatus("in_progress");

    try {
      const promptText = deepPrompt.trim() || "Ejecuta el plan aprobado.";
      const res = await authenticatedFetch("/api/research/deep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          collaborativePlanning: approvePlan ? false : collaborative,
          previousInteractionId: approvePlan ? deepInteractionId : undefined,
          approvePlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo iniciar la investigación profunda.");
      setDeepInteractionId(data.interactionId);
      startPolling(data.interactionId, `deep-${Date.now()}`, promptText);
    } catch (err: any) {
      setDeepBusy(false);
      setDeepStatus("");
      setDeepError(err?.message || "No se pudo iniciar el agente.");
    }
  };

  const openSaved = (item: SavedResearch) => {
    if (item.mode === "deep") {
      setTab("deep");
      setDeepPrompt(item.query);
      setDeepReport(item.report);
      setDeepSources(item.sources);
      setDeepThoughts(item.thoughts ?? []);
      setDeepStatus(item.status);
    } else {
      setTab("web");
      setWebQuery(item.query);
      setFocus(item.focus);
      setWebReport(item.report);
      setWebSources(item.sources);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">Investigación Legal</h1>
          <p className="text-sm text-[#4B5563]">
            Contrasta vigencia normativa, acordadas y resoluciones administrativas paraguayas con
            citas web verificables e historial guardado en la nube.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            onClick={() => setTab("web")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "web" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Búsqueda web fundamentada
          </button>
          <button
            type="button"
            onClick={() => setTab("deep")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "deep" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Investigación profunda {!deepEnabled ? "(desactivado)" : ""}
          </button>
          <button type="button" onClick={() => setTab("library")} className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${tab==="library"?"bg-white text-[#111827]":"text-[#4B5563]"}`}>Biblioteca documental</button>
        </div>
      </div>

      {tab === "web" ? (
        <div className="space-y-6">
          <form onSubmit={(e) => void runWebResearch(e)} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <textarea
              rows={3}
              value={webQuery}
              onChange={(e) => setWebQuery(e.target.value)}
              placeholder="Ej. Novedades reglamentarias de la Ley N° 7021/2022 y procedimiento de protestas ante la DNCP..."
              className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs font-medium"
              >
                {FOCUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={webLoading || !webQuery.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                {webLoading ? "Investigando..." : "Investigar ahora"}
              </button>
            </div>
            {webError && (
              <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                {webError}
              </p>
            )}
          </form>

          {webReport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <article className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 lg:p-8 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                  <h2 className="text-sm font-semibold text-[#111827]">Informe jurídico</h2>
                  <ExportButtons title={webQuery.slice(0, 60) || "Investigación"} content={webReport} />
                </div>
                <MarkdownContent content={webReport} />
                {webTrace && (
                  <LegalTracePanel trace={webTrace} defaultOpen title="Trazabilidad oficial y control temporal" />
                )}
              </article>

              <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Fuentes oficiales citadas ({webSources.length})
                </h2>
                <p className="text-[11px] text-[#6B7280]">Enlaces HTTPS de dominios institucionales paraguayos admitidos. La vigencia de cada norma debe contrastarse en su ficha oficial.</p>
                {webSources.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No se devolvieron enlaces externos.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-xs text-[#162B4D] hover:text-[#9E1B32]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium leading-snug">{src.title || src.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                          <span className="truncate">{src.url}</span>
                          {src.hierarchy && (
                            <span className="shrink-0 uppercase text-[9px] font-semibold">
                              {src.hierarchy}
                            </span>
                          )}
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      ) : tab === "deep" ? (
        <div className="space-y-6">
          {!deepEnabled ? (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-2">
              <p className="text-sm font-semibold text-[#111827]">
                Módulo de pago no habilitado en este entorno
              </p>
              <p className="text-xs text-[#4B5563] leading-relaxed">
                El agente autónomo de investigación profunda (deep-research-preview-04-2026) fue
                desactivado porque no se configuró una clave con facturación habilitada
                (<code>ENABLE_PAID_MODELS=&quot;true&quot;</code>). Utiliza la pestaña «Búsqueda
                web fundamentada» para consultar fuentes oficiales paraguayas.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <textarea
                rows={3}
                value={deepPrompt}
                onChange={(e) => setDeepPrompt(e.target.value)}
                placeholder="Ej. Estudio comparativo sobre protección de datos personales en Paraguay..."
                className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={collaborative}
                    onChange={(e) => setCollaborative(e.target.checked)}
                  />
                  Planificación colaborativa
                </label>
                <div className="flex items-center gap-2">
                  {deepStatus === "completed" && collaborative && deepInteractionId && !deepBusy && (
                    <button
                      type="button"
                      onClick={() => void startDeepResearch(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9E1B32] rounded-md cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Aprobar y ejecutar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void startDeepResearch(false)}
                    disabled={deepBusy || !deepPrompt.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    {deepBusy ? "Investigando..." : "Iniciar investigación"}
                  </button>
                </div>
              </div>
              {deepError && (
                <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                  {deepError}
                </p>
              )}
            </div>
          )}

          {(deepReport || deepThoughts.length > 0 || deepQueries.length > 0 || deepSources.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-4">
                {(deepThoughts.length > 0 || deepQueries.length > 0) && (
                  <details className="bg-white border border-[#E5E7EB] p-4 text-xs text-[#4B5563]">
                    <summary className="font-semibold text-[#111827] cursor-pointer">
                      Razonamiento y consultas ejecutadas ({deepThoughts.length} pasos · {deepQueries.length} búsquedas)
                    </summary>
                    <div className="mt-3 space-y-3">
                      {deepQueries.length > 0 && (
                        <div>
                          <p className="font-medium text-[#111827] mb-1">Consultas realizadas</p>
                          <ul className="list-disc ml-5 space-y-1">
                            {deepQueries.map((q, idx) => (
                              <li key={`${q}-${idx}`}>{q}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {deepThoughts.length > 0 && (
                        <div>
                          <p className="font-medium text-[#111827] mb-1">Etapas de análisis</p>
                          <ul className="list-disc ml-5 space-y-1">
                            {deepThoughts.map((t, idx) => (
                              <li key={idx}>{t}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                )}

                {deepReport && (
                  <article className="bg-white border border-[#E5E7EB] p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                      <h2 className="text-sm font-semibold text-[#111827]">
                        Informe profundo ({deepStatus})
                      </h2>
                      <ExportButtons
                        title={deepPrompt.slice(0, 60) || "Investigación profunda"}
                        content={deepReport}
                      />
                    </div>
                    <MarkdownContent content={deepReport} />
                  </article>
                )}
              </div>

              <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Fuentes citadas ({deepSources.length})
                </h2>
                {deepSources.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">No se devolvieron enlaces externos.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {deepSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-xs text-[#162B4D] hover:text-[#9E1B32]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium leading-snug">{src.title || src.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6B7280] truncate">{src.url}</p>
                      </a>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827]">Biblioteca jurídica paraguaya — búsqueda por artículo</h2>
            <p className="text-xs text-[#6B7280]">Corpus piloto: Código Procesal Civil, Ley N.º 1.337/1988, tres leyes modificatorias, derogación del artículo 701 por Ley N.º 7424/2025 y un fallo CSJ. Cobertura parcial; no equivale a una consolidación integral.</p>
            <form onSubmit={(e)=>void runLibrarySearch(e)} className="flex flex-col sm:flex-row gap-2">
              <input value={libraryQuery} onChange={(e)=>setLibraryQuery(e.target.value)} placeholder="Ej. artículo 173, acción autónoma de nulidad, artículo 701" className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"/>
              <button type="submit" disabled={libraryLoading||!libraryQuery.trim()} className="px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md">{libraryLoading?"Buscando...":"Buscar en biblioteca"}</button>
            </form>
            {libraryNotice && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800 px-3 py-2 rounded-md">
                {libraryNotice}
              </p>
            )}
            {libraryError&&<p className="text-xs text-[#9E1B32]">{libraryError}</p>}
            {libraryHits.length>0&&<div className="space-y-3 pt-2">{libraryHits.map(hit=><article key={hit.id} className="border border-[#E5E7EB] rounded-md p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold text-[#111827]">{hit.citation||hit.title}</p><p className="text-[11px] text-[#6B7280]">{hit.kind==="article"?"Artículo — texto base":hit.kind==="amendment"?"Ley modificatoria":hit.kind==="repeal"?"Derogación identificada":hit.kind==="case_law"?"Jurisprudencia":"Documento normativo"} · {hit.versionStatus||hit.verificationStatus}</p></div>{hit.kind==="document"&&<button type="button" onClick={()=>void openLibraryDocument(hit.id)} className="text-xs text-[#162B4D] underline">Abrir texto completo</button>}</div>
              {hit.text&&<p className="text-xs text-[#374151] whitespace-pre-wrap line-clamp-10">{hit.text}</p>}
              {hit.citationWarning&&<p className="text-[11px] text-[#9E1B32]">{hit.citationWarning}</p>}
              {hit.sourceUrl&&<a href={hit.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-[#162B4D] underline">Abrir fuente institucional <ExternalLink className="w-3 h-3"/></a>}
            </article>)}</div>}
          </div>
          {libraryDocument&&<article className="bg-white border border-[#E5E7EB] p-5 space-y-3">
            <div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-semibold text-[#111827]">{libraryDocument.citation||libraryDocument.title}</h3><button type="button" onClick={()=>setLibraryDocument(null)} className="text-xs text-[#6B7280] underline">Cerrar</button></div>
            <p className="text-[11px] text-[#9E1B32]">{libraryDocument.versionStatus||libraryDocument.verificationStatus} — no está certificado como texto consolidado ni vigente.</p>
            <div className="max-h-[65vh] overflow-auto border border-[#E5E7EB] p-3"><pre className="text-[11px] leading-relaxed whitespace-pre-wrap font-sans">{libraryDocument.text||"No hay texto íntegro disponible."}</pre></div>
            {libraryDocument.officialSourceUrl&&<a href={libraryDocument.officialSourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#162B4D] underline">Consultar fuente oficial original</a>}
          </article>}
        </div>
      )}

      {/* Persisted Research History */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#111827]">
            Historial de investigaciones ({researches.length})
          </h2>
          <input
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="Filtrar historial..."
            className="border border-[#D1D5DB] bg-white rounded-md px-3 py-1.5 text-xs"
          />
        </div>
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {filteredHistory.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">No hay investigaciones guardadas aún.</p>
          ) : (
            filteredHistory.map((item) => (
              <div
                key={item.id}
                onClick={() => openSaved(item)}
                className="group px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827] truncate">{item.title}</p>
                  <p className="text-[11px] text-[#6B7280]">
                    {item.mode === "deep" ? "Deep Research" : "Web fundamentada"} ·{" "}
                    {formatShortDate(item.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar investigación"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(item);
                  }}
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta investigación?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}» de tu historial.`}
        onConfirm={() => {
          if (deleteTarget) onDeleteResearch?.(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
````
