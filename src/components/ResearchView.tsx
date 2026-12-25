import { useEffect, useRef, useState } from "react";
import { ExternalLink, Globe, Play, Search } from "lucide-react";
import type { CitationSource } from "../types.ts";
import { MarkdownContent } from "./MarkdownContent.tsx";

const FOCUS_OPTIONS = [
  { id: "legislacion", label: "Legislación y decretos (BACN / Gaceta)" },
  { id: "jurisprudencia", label: "Jurisprudencia (CSJ Paraguay)" },
  { id: "tributario", label: "Tributario (DNIT / Ley 6380)" },
  { id: "general", label: "Fuentes oficiales generales" },
];

export function ResearchView() {
  const [tab, setTab] = useState<"web" | "deep">("web");

  // Web-grounded research state
  const [webQuery, setWebQuery] = useState("");
  const [focus, setFocus] = useState("legislacion");
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState("");
  const [webReport, setWebReport] = useState("");
  const [webSources, setWebSources] = useState<CitationSource[]>([]);

  // Deep Research agent state
  const [deepPrompt, setDeepPrompt] = useState("");
  const [collaborative, setCollaborative] = useState(true);
  const [deepStatus, setDeepStatus] = useState<string>("");
  const [deepInteractionId, setDeepInteractionId] = useState<string>("");
  const [deepReport, setDeepReport] = useState("");
  const [deepThoughts, setDeepThoughts] = useState<string[]>([]);
  const [deepQueries, setDeepQueries] = useState<string[]>([]);
  const [deepSources, setDeepSources] = useState<CitationSource[]>([]);
  const [deepError, setDeepError] = useState("");
  const [deepBusy, setDeepBusy] = useState(false);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const runWebResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webQuery.trim() || webLoading) return;
    setWebLoading(true);
    setWebError("");
    setWebReport("");
    setWebSources([]);

    try {
      const res = await fetch("/api/research/web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: webQuery.trim(), focus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo completar la investigación.");
      setWebReport(data.report || "");
      setWebSources(Array.isArray(data.sources) ? data.sources : []);
    } catch (err: any) {
      setWebError(err?.message || "Error al investigar en fuentes web.");
    } finally {
      setWebLoading(false);
    }
  };

  const startPolling = (id: string) => {
    stopPolling();
    const pollOnce = async () => {
      try {
        const res = await fetch(`/api/research/deep/${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Error consultando el estado de la investigación.");
        }
        setDeepStatus(data.status || "in_progress");
        if (Array.isArray(data.thoughts)) setDeepThoughts(data.thoughts);
        if (Array.isArray(data.searchQueries)) setDeepQueries(data.searchQueries);
        if (Array.isArray(data.sources)) setDeepSources(data.sources);
        if (data.report) setDeepReport(data.report);

        if (data.status === "completed") {
          stopPolling();
          setDeepBusy(false);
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
      const res = await fetch("/api/research/deep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: deepPrompt.trim() || "Ejecuta el plan aprobado.",
          collaborativePlanning: approvePlan ? false : collaborative,
          previousInteractionId: approvePlan ? deepInteractionId : undefined,
          approvePlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo iniciar la investigación profunda.");
      }
      setDeepInteractionId(data.interactionId);
      startPolling(data.interactionId);
    } catch (err: any) {
      setDeepBusy(false);
      setDeepStatus("");
      setDeepError(err?.message || "No se pudo iniciar el agente de investigación profunda.");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">Investigación Legal</h1>
          <p className="text-sm text-[#4B5563]">
            Contrasta vigencia normativa, acordadas y resoluciones administrativas paraguayas con
            citas web verificables.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            onClick={() => setTab("web")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === "web" ? "bg-white text-[#111827]" : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Búsqueda web fundamentada
          </button>
          <button
            type="button"
            onClick={() => setTab("deep")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === "deep" ? "bg-white text-[#111827]" : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Investigación profunda
          </button>
        </div>
      </div>

      {tab === "web" ? (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void runWebResearch(e)}
            className="bg-white border border-[#E5E7EB] p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">
                Tema jurídico o normativa a investigar
              </label>
              <textarea
                rows={3}
                value={webQuery}
                onChange={(e) => setWebQuery(e.target.value)}
                placeholder="Ej. Novedades reglamentarias de la Ley N° 7021/2022 de Suministro y Contrataciones Públicas y procedimiento de protestas ante la DNCP..."
                className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs font-medium text-[#111827]"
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
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                {webLoading ? "Investigando fuentes..." : "Investigar ahora"}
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
              <article className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 lg:p-8">
                <MarkdownContent content={webReport} />
              </article>

              <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Fuentes citadas ({webSources.length})
                </h2>
                {webSources.length === 0 ? (
                  <p className="text-xs text-[#6B7280]">
                    No se devolvieron enlaces externos en esta consulta.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 text-xs text-[#162B4D] hover:text-[#9E1B32] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium leading-snug">
                            {src.title || src.url.replace(/^https?:\/\//, "")}
                          </span>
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
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#162B4D]">
                Agente autónomo · deep-research-preview-04-2026
              </p>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Realiza investigaciones extensas de múltiples pasos en segundo plano. Este módulo
                requiere una clave de API con facturación habilitada en Ajustes &gt; Secrets. Si no
                la tienes activa, utiliza la pestaña «Búsqueda web fundamentada».
              </p>
            </div>

            <textarea
              rows={3}
              value={deepPrompt}
              onChange={(e) => setDeepPrompt(e.target.value)}
              placeholder="Ej. Estudio comparativo sobre protección de datos personales en Paraguay (Ley 6534/20 y proyectos de ley vigentes) y su impacto en bancos y fintechs..."
              className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                <input
                  type="checkbox"
                  checked={collaborative}
                  onChange={(e) => setCollaborative(e.target.checked)}
                />
                Planificación colaborativa (revisar plan antes de ejecutar)
              </label>

              <div className="flex items-center gap-2">
                {deepStatus === "completed" && collaborative && deepInteractionId && !deepBusy && (
                  <button
                    type="button"
                    onClick={() => void startDeepResearch(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9E1B32] hover:bg-[#801528] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Aprobar y ejecutar plan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void startDeepResearch(false)}
                  disabled={deepBusy || !deepPrompt.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  {deepBusy ? "Investigando..." : "Iniciar investigación profunda"}
                </button>
              </div>
            </div>

            {deepError && (
              <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                {deepError}
              </p>
            )}
          </div>

          {(deepStatus || deepThoughts.length > 0 || deepQueries.length > 0 || deepReport) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                  <h2 className="text-sm font-semibold text-[#111827]">Informe de investigación</h2>
                  <span className="text-xs font-mono text-[#4B5563]">
                    Estado: {deepStatus || "pendiente"}
                  </span>
                </div>
                {deepReport ? (
                  <MarkdownContent content={deepReport} />
                ) : (
                  <p className="text-sm text-[#6B7280]">
                    El agente está planificando y consultando fuentes. Este proceso puede demorar
                    varios minutos.
                  </p>
                )}
              </div>

              <aside className="lg:col-span-4 space-y-4">
                {deepQueries.length > 0 && (
                  <div className="bg-white border border-[#E5E7EB] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-[#111827]">Búsquedas ejecutadas</h3>
                    <ul className="space-y-1 text-xs text-[#4B5563] list-disc list-inside">
                      {deepQueries.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {deepThoughts.length > 0 && (
                  <div className="bg-white border border-[#E5E7EB] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-[#111827]">Progreso de análisis</h3>
                    <div className="space-y-2 text-xs text-[#4B5563] leading-relaxed">
                      {deepThoughts.slice(-4).map((t, i) => (
                        <p key={i}>{t}</p>
                      ))}
                    </div>
                  </div>
                )}

                {deepSources.length > 0 && (
                  <div className="bg-white border border-[#E5E7EB] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-[#111827]">Fuentes</h3>
                    <div className="space-y-1.5">
                      {deepSources.map((s) => (
                        <a
                          key={s.url}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-xs text-[#162B4D] underline truncate"
                        >
                          {s.title || s.url}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
