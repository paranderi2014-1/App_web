import { useRef, useState } from "react";
import { FileText, Search, Send, Trash2, Upload } from "lucide-react";
import type { CustomSemanticDoc, SavedDocumentRecord } from "../types.ts";
import { formatBytes, formatShortDate } from "../utils/storage.ts";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface DocumentsViewProps {
  docs: SavedDocumentRecord[];
  onChangeDocs: (docs: SavedDocumentRecord[]) => void;
  onIndexDocument: (item: CustomSemanticDoc) => void;
}

export function DocumentsView({ docs, onChangeDocs, onIndexDocument }: DocumentsViewProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState<string>("");
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [activeDocId, setActiveDocId] = useState<string>(docs[0]?.id ?? "");
  const [question, setQuestion] = useState<string>("");
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);
  const [asking, setAsking] = useState<boolean>(false);
  const [indexedNotice, setIndexedNotice] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDoc = docs.find((d) => d.id === activeDocId) ?? null;

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setError("Selecciona primero un archivo PDF, DOCX, XLSX, PPTX o TXT.");
      return;
    }

    setAnalyzing(true);
    setError("");
    setQaHistory([]);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (prompt.trim()) formData.append("prompt", prompt.trim());

      const res = await fetch("/api/documents/analyze", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Error (${res.status}) al analizar el documento.`);
      }

      const newRecord: SavedDocumentRecord = {
        id: `doc-${Date.now()}`,
        fileName: data.fileName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        analyzedAt: new Date().toISOString(),
        analysis: data.analysis,
        extractedTextPreview: data.extractedTextPreview,
      };

      const nextDocs = [newRecord, ...docs];
      onChangeDocs(nextDocs);
      setActiveDocId(newRecord.id);
      setPrompt("");
    } catch (err: any) {
      setError(err?.message || "No se pudo analizar el documento.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !activeDoc || asking) return;
    setAsking(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("question", question.trim());
      if (selectedFile && selectedFile.name === activeDoc.fileName) {
        formData.append("file", selectedFile);
      } else {
        const fallbackContext =
          `${activeDoc.analysis.titulo}\n` +
          `${activeDoc.analysis.resumenEjecutivo}\n` +
          (activeDoc.extractedTextPreview ?? "");
        formData.append("contextText", fallbackContext);
      }

      const res = await fetch("/api/documents/ask", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo responder la pregunta.");
      }

      setQaHistory((prev) => [...prev, { q: question.trim(), a: data.answer }]);
      setQuestion("");
    } catch (err: any) {
      setError(err?.message || "Error al consultar el documento.");
    } finally {
      setAsking(false);
    }
  };

  const handleSendToSemantic = (doc: SavedDocumentRecord) => {
    onIndexDocument({
      id: `idx-${doc.id}`,
      title: doc.analysis.titulo || doc.fileName,
      citation: doc.fileName,
      area: doc.analysis.tipoDocumento || "Expediente",
      summary: `${doc.analysis.resumenEjecutivo} Normas: ${doc.analysis.normasAplicables.join(", ")}`,
    });
    setIndexedNotice("Agregado a tu biblioteca de búsqueda semántica.");
    setTimeout(() => setIndexedNotice(""), 3000);
  };

  const deleteDoc = (id: string) => {
    const next = docs.filter((d) => d.id !== id);
    onChangeDocs(next);
    if (activeDocId === id) {
      setActiveDocId(next[0]?.id ?? "");
      setQaHistory([]);
    }
  };

  const getRiskStyle = (level: string) => {
    const l = level.toLowerCase();
    if (l.includes("alto")) return "text-[#9E1B32] font-semibold";
    if (l.includes("medio")) return "text-[#B45309] font-semibold";
    return "text-[#166534] font-semibold";
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Analizador de Expedientes</h1>
        <p className="text-sm text-[#4B5563]">
          Sube contratos, demandas, dictámenes o planillas en formato PDF, Word (.docx), Excel
          (.xlsx) o PowerPoint (.pptx) para extraer puntos clave, riesgos y fundamentos bajo derecho
          paraguayo.
        </p>
      </div>

      {/* Upload Box */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-[#9CA3AF] hover:border-[#162B4D] bg-[#FAFBFC] hover:bg-[#F3F4F6] transition-colors p-6 flex flex-col sm:flex-row items-center justify-between gap-4 cursor-pointer"
        >
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-[#EEF2F7] text-[#162B4D] flex items-center justify-center rounded-md shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#111827]">
                {selectedFile ? selectedFile.name : "Seleccionar archivo jurídico"}
              </p>
              <p className="text-xs text-[#6B7280]">
                {selectedFile
                  ? `${formatBytes(selectedFile.size)} · listo para analizar`
                  : "Formatos admitidos: .pdf, .docx, .xlsx, .pptx, .txt, .csv (máx. 20 MB)"}
              </p>
            </div>
          </div>
          <span className="px-3.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white rounded-md whitespace-nowrap shrink-0">
            Examinar equipo
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setSelectedFile(f);
              setError("");
            }}
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enfoque opcional (ej. 'Revisa cláusulas de rescisión y penalidades')..."
            className="flex-1 border border-[#D1D5DB] bg-white rounded-md px-3.5 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
          />
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={!selectedFile || analyzing}
            className="px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {analyzing ? "Analizando documento..." : "Analizar con Gemini"}
          </button>
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-4 py-2.5 rounded-md">
            {error}
          </p>
        )}
      </section>

      {/* Main Split: History + Report */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Saved Documents List */}
        <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] self-start">
          <div className="px-4 py-3 bg-[#FAFBFC]">
            <h2 className="text-sm font-semibold text-[#111827]">
              Expedientes analizados ({docs.length})
            </h2>
          </div>
          {docs.length === 0 ? (
            <p className="p-5 text-xs text-[#6B7280] leading-relaxed">
              Aún no hay archivos analizados. Sube tu primer contrato o expediente arriba para
              obtener un informe estructurado.
            </p>
          ) : (
            docs.map((d) => (
              <div
                key={d.id}
                onClick={() => {
                  setActiveDocId(d.id);
                  setQaHistory([]);
                }}
                className={`group px-4 py-3.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                  d.id === activeDocId ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#111827] truncate">{d.analysis.titulo}</p>
                  <p className="mt-0.5 text-xs text-[#6B7280] truncate">
                    {d.fileName} · {formatShortDate(d.analyzedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteDoc(d.id);
                  }}
                  title="Eliminar análisis"
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </aside>

        {/* Active Analysis Report */}
        <section className="lg:col-span-8 space-y-5">
          {!activeDoc ? (
            <div className="bg-white border border-[#E5E7EB] p-10 text-center space-y-2">
              <FileText className="w-7 h-7 text-[#9CA3AF] mx-auto" />
              <p className="text-sm font-medium text-[#111827]">Selecciona o sube un documento</p>
              <p className="text-xs text-[#6B7280]">
                Aquí verás el resumen ejecutivo, partes, plazos, riesgos y preguntas directas sobre
                el contenido.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
                <div>
                  <p className="text-xs text-[#6B7280]">
                    {activeDoc.analysis.tipoDocumento} · {activeDoc.fileName} ·{" "}
                    {formatBytes(activeDoc.sizeBytes)}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-[#111827]">
                    {activeDoc.analysis.titulo}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleSendToSemantic(activeDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  Indexar en búsqueda
                </button>
              </div>

              {indexedNotice && (
                <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-2 rounded-md">
                  {indexedNotice}
                </p>
              )}

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[#162B4D]">Resumen ejecutivo</h3>
                <p className="text-sm text-[#1F2937] leading-relaxed whitespace-pre-wrap">
                  {activeDoc.analysis.resumenEjecutivo}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-[#E5E7EB]">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Partes intervinientes</h3>
                  {activeDoc.analysis.partes.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">Sin partes identificadas.</p>
                  ) : (
                    <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside">
                      {activeDoc.analysis.partes.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Montos y plazos</h3>
                  {activeDoc.analysis.montosYPlazos.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">Sin montos ni plazos explícitos.</p>
                  ) : (
                    <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside tabular-nums">
                      {activeDoc.analysis.montosYPlazos.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {activeDoc.analysis.fechasClave.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Fechas clave</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#6B7280]">
                          <th className="py-2 pr-4 font-medium">Fecha</th>
                          <th className="py-2 font-medium">Descripción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {activeDoc.analysis.fechasClave.map((fc, i) => (
                          <tr key={i}>
                            <td className="py-2 pr-4 font-mono text-xs tabular-nums whitespace-nowrap text-[#111827]">
                              {fc.fecha}
                            </td>
                            <td className="py-2 text-[#374151]">{fc.descripcion}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeDoc.analysis.riesgosDetectados.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Riesgos detectados</h3>
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                    {activeDoc.analysis.riesgosDetectados.map((r, i) => (
                      <div key={i} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#111827]">{r.clausula}</span>
                          <span className={getRiskStyle(r.nivel)}>Riesgo {r.nivel}</span>
                        </div>
                        <p className="text-xs text-[#4B5563] leading-relaxed">{r.detalle}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-[#E5E7EB]">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Normas aplicables</h3>
                  <ul className="space-y-1 text-xs text-[#374151] list-disc list-inside leading-relaxed">
                    {activeDoc.analysis.normasAplicables.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#162B4D]">Recomendaciones</h3>
                  <ul className="space-y-1 text-xs text-[#374151] list-disc list-inside leading-relaxed">
                    {activeDoc.analysis.recomendaciones.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Grounded Q&A over active document */}
              <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
                <h3 className="text-sm font-semibold text-[#162B4D]">
                  Preguntas fundamentadas sobre este documento
                </h3>
                {qaHistory.map((item, idx) => (
                  <div key={idx} className="bg-[#F9FAFB] border border-[#E5E7EB] p-4 space-y-2">
                    <p className="text-xs font-semibold text-[#111827]">{item.q}</p>
                    <MarkdownContent content={item.a} />
                  </div>
                ))}
                <form onSubmit={(e) => void handleAsk(e)} className="flex gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Pregunta por una cláusula, plazo o condición específica..."
                    className="flex-1 border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {asking ? "Buscando..." : "Preguntar"}
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
