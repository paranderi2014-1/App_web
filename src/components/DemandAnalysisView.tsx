import { useState } from "react";
import { ExternalLink, FileSearch } from "lucide-react";
import { authenticatedFetch } from "../utils/api.ts";
import { ExportButtons } from "./ExportButtons.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface DemandAnalysisViewProps {
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
}

export function DemandAnalysisView({ isAuthenticated, onRequireSignIn }: DemandAnalysisViewProps) {
  const [demandText, setDemandText] = useState("");
  const [jurisdiction, setJurisdiction] = useState("Civil y comercial");
  const [court, setCourt] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState("");
  const [sources, setSources] = useState<Array<{url:string;title?:string;hierarchy?:string}>>([]);
  const [notice, setNotice] = useState("");

  const analyze = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isAuthenticated) { onRequireSignIn?.(); setError("Inicia sesión para analizar documentos de un expediente."); return; }
    if (demandText.trim().length < 200) { setError("La transcripción debe contener al menos 200 caracteres."); return; }
    setBusy(true); setError(""); setReport(""); setSources([]); setNotice("");
    try {
      const response = await authenticatedFetch("/api/demands/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demandText, jurisdiction, court, caseNumber, instructions }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo analizar la demanda.");
      setReport(data.report || "");
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setNotice(data.sourceWarning || "Análisis preliminar: requiere revisión y aprobación profesional. No constituye una contestación presentada.");
    } catch (err: any) { setError(err?.message || "Error al analizar la demanda."); }
    finally { setBusy(false); }
  };

  return (
    <section className="space-y-5">
      <div className="bg-white border border-[#E5E7EB] p-5 space-y-2">
        <h2 className="text-base font-semibold text-[#111827]">Análisis y contestación de demandas <span className="ml-1 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">Parcial</span></h2>
        <p className="text-xs text-[#4B5563] leading-relaxed">Carga el texto extraído de la demanda. El análisis identifica pretensiones, hechos, defensas posibles, prueba, normativa y estrategia preliminar. La salida queda pendiente de revisión del abogado; no se presenta automáticamente. Solo admite texto pegado (sin carga de archivos) y el informe no se guarda: expórtalo antes de salir.</p>
      </div>
      <form onSubmit={(e) => void analyze(e)} className="bg-white border border-[#E5E7EB] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs text-[#374151]">Fuero
            <select value={jurisdiction} onChange={e=>setJurisdiction(e.target.value)} className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm">
              {["Civil y comercial","Penal","Laboral","Niñez y adolescencia","Contencioso administrativo","Electoral","Constitucional","Otro"].map(v=><option key={v}>{v}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs text-[#374151]">Juzgado u órgano (opcional)
            <input value={court} onChange={e=>setCourt(e.target.value)} maxLength={240} className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"/>
          </label>
          <label className="space-y-1 text-xs text-[#374151]">Expediente (opcional)
            <input value={caseNumber} onChange={e=>setCaseNumber(e.target.value)} maxLength={120} className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"/>
          </label>
        </div>
        <label className="block space-y-1 text-xs text-[#374151]">Texto de la demanda
          <textarea value={demandText} onChange={e=>setDemandText(e.target.value)} rows={12} maxLength={120000} placeholder="Pega aquí el texto extraído del documento. No incluyas datos de terceros que no sean necesarios." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2.5 text-sm"/>
          <span className="text-[11px] text-[#6B7280]">{demandText.length.toLocaleString("es-PY")} / 120.000 caracteres · mínimo 200</span>
        </label>
        <label className="block space-y-1 text-xs text-[#374151]">Instrucciones del abogado (opcional)
          <textarea value={instructions} onChange={e=>setInstructions(e.target.value)} rows={3} maxLength={8000} className="w-full border border-[#D1D5DB] rounded-md px-3 py-2.5 text-sm"/>
        </label>
        <button type="submit" disabled={busy || demandText.trim().length<200} className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md">
          <FileSearch className="w-4 h-4"/>{busy ? "Analizando demanda..." : "Analizar demanda"}
        </button>
        {error && <p role="alert" className="text-xs text-[#9E1B32]">{error}</p>}
      </form>
      {report && <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <article className="lg:col-span-8 bg-white border border-[#E5E7EB] p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3"><h3 className="text-sm font-semibold text-[#111827]">Informe preliminar</h3><ExportButtons title="Análisis de demanda" content={report}/></div>
          <MarkdownContent content={report}/>
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2">{notice}</p>
        </article>
        <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-[#111827]">Fuentes oficiales ({sources.length})</h3>
          {sources.length===0?<p className="text-xs text-[#6B7280]">No se recuperaron enlaces oficiales en esta ejecución.</p>:sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="block border-b border-[#E5E7EB] py-2 text-xs text-[#162B4D]"><span className="flex items-center gap-1">{source.title||source.url}<ExternalLink className="w-3 h-3"/></span><span className="block text-[10px] text-[#6B7280] break-all">{source.url}</span></a>)}
        </aside>
      </div>}
    </section>
  );
}
