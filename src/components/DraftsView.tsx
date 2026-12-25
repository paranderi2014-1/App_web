import { useEffect, useState } from "react";
import { Check, Copy, Download, Printer, Trash2 } from "lucide-react";
import type { SavedDraft } from "../types.ts";
import { formatShortDate } from "../utils/storage.ts";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface DraftsViewProps {
  drafts: SavedDraft[];
  onChangeDrafts: (drafts: SavedDraft[]) => void;
  initialContent?: { title: string; content: string } | null;
  onClearInitial?: () => void;
}

const DOC_TYPES = [
  { id: "Contrato de locación de inmueble (Código Civil Ley 1183/85)", label: "Contrato de alquiler / locación" },
  { id: "Contrato individual de trabajo por tiempo indefinido (Ley 213/93)", label: "Contrato laboral" },
  { id: "Demanda ordinaria civil", label: "Demanda civil ordinaria" },
  { id: "Acción de Amparo Constitucional (Art. 134 CN)", label: "Acción de Amparo" },
  { id: "Intimación extrajudicial / Notificación de cobro", label: "Intimación extrajudicial" },
  { id: "Poder Especial para asuntos judiciales", label: "Poder especial" },
  { id: "Dictamen jurídico profesional", label: "Dictamen jurídico" },
  { id: "Estatuto social de Empresa por Acciones Simplificadas (EAS - Ley 6446/19)", label: "Estatuto EAS (Ley 6446/19)" },
];

export function DraftsView({
  drafts,
  onChangeDrafts,
  initialContent,
  onClearInitial,
}: DraftsViewProps) {
  const [docType, setDocType] = useState(DOC_TYPES[0].id);
  const [title, setTitle] = useState(initialContent?.title ?? "");
  const [city, setCity] = useState("Asunción");
  const [parties, setParties] = useState("");
  const [facts, setFacts] = useState("");
  const [terms, setTerms] = useState("");
  const [fastMode, setFastMode] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [editorText, setEditorText] = useState(initialContent?.content ?? drafts[0]?.content ?? "");
  const [previewMode, setPreviewMode] = useState<"preview" | "edit">("preview");
  const [activeDraftId, setActiveDraftId] = useState(drafts[0]?.id ?? "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialContent) {
      setTitle(initialContent.title);
      setEditorText(initialContent.content);
      setActiveDraftId("");
      setPreviewMode("preview");
      onClearInitial?.();
    }
  }, [initialContent, onClearInitial]);

  const handleGenerate = async () => {
    setError("");
    setGenerating(true);
    try {
      const res = await fetch("/api/drafts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docType, title, city, parties, facts, terms, fastMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo generar el borrador.");
      }

      const finalTitle =
        title.trim() || DOC_TYPES.find((d) => d.id === docType)?.label || "Borrador legal";
      const newDraft: SavedDraft = {
        id: `dr-${Date.now()}`,
        title: finalTitle,
        docType,
        city,
        content: data.draft,
        updatedAt: new Date().toISOString(),
        model: data.model,
      };
      onChangeDrafts([newDraft, ...drafts]);
      setActiveDraftId(newDraft.id);
      setEditorText(data.draft);
      setPreviewMode("preview");
    } catch (err: any) {
      setError(err?.message || "Error al redactar el documento.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = () => {
    if (!editorText.trim()) return;
    if (activeDraftId) {
      onChangeDrafts(
        drafts.map((d) =>
          d.id === activeDraftId
            ? { ...d, title: title.trim() || d.title, content: editorText, updatedAt: new Date().toISOString() }
            : d
        )
      );
    } else {
      const newDraft: SavedDraft = {
        id: `dr-${Date.now()}`,
        title: title.trim() || "Borrador sin título",
        docType,
        city,
        content: editorText,
        updatedAt: new Date().toISOString(),
      };
      onChangeDrafts([newDraft, ...drafts]);
      setActiveDraftId(newDraft.id);
    }
  };

  const handleDownload = () => {
    if (!editorText.trim()) return;
    const blob = new Blob([editorText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title.trim() || "borrador_lex_ia_py").replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    if (!editorText.trim()) return;
    try {
      await navigator.clipboard.writeText(editorText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="no-print space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Redactor Legal</h1>
        <p className="text-sm text-[#4B5563]">
          Genera borradores formales adaptados a la práctica judicial y notarial paraguaya, con
          edición directa y exportación para impresión o archivo.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Pane */}
        <section className="no-print lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Tipo de instrumento</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              >
                {DOC_TYPES.map((dt) => (
                  <option key={dt.id} value={dt.id}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Título o carátula</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Contrato de alquiler Av. España"
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Ciudad / Circunscripción</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Asunción"
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Partes intervinientes</label>
              <textarea
                rows={2}
                value={parties}
                onChange={(e) => setParties(e.target.value)}
                placeholder="Ej. Locador: Juan Pérez, C.I. 1.234.567; Locataria: María Gómez, RUC ..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Hechos / Objeto</label>
              <textarea
                rows={3}
                value={facts}
                onChange={(e) => setFacts(e.target.value)}
                placeholder="Describe brevemente el objeto del contrato, hechos de la demanda o motivo del dictamen..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">
                Cláusulas, montos o petitorio
              </label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                placeholder="Ej. Canon mensual Gs. 4.500.000, plazo 24 meses, garantía equivalente a 1 mes..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
              <input
                type="checkbox"
                checked={fastMode}
                onChange={(e) => setFastMode(e.target.checked)}
                className="rounded border-[#D1D5DB]"
              />
              Usar modo rápido para esquema inicial (gemini-3.5-flash-lite)
            </label>

            {error && (
              <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
            >
              {generating ? "Redactando instrumento..." : "Generar borrador formal"}
            </button>
          </div>

          {drafts.length > 0 && (
            <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
              <div className="px-4 py-2.5 bg-[#FAFBFC]">
                <h3 className="text-xs font-semibold text-[#111827]">
                  Borradores guardados ({drafts.length})
                </h3>
              </div>
              {drafts.map((dr) => (
                <div
                  key={dr.id}
                  onClick={() => {
                    setActiveDraftId(dr.id);
                    setTitle(dr.title);
                    setCity(dr.city);
                    setEditorText(dr.content);
                  }}
                  className={`px-4 py-3 flex items-center justify-between gap-2 cursor-pointer ${
                    dr.id === activeDraftId ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#111827] truncate">{dr.title}</p>
                    <p className="text-[11px] text-[#6B7280] tabular-nums">
                      {formatShortDate(dr.updatedAt)} · {dr.city}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = drafts.filter((x) => x.id !== dr.id);
                      onChangeDrafts(next);
                      if (activeDraftId === dr.id) {
                        setActiveDraftId(next[0]?.id ?? "");
                        setEditorText(next[0]?.content ?? "");
                      }
                    }}
                    className="p-1 text-[#6B7280] hover:text-[#9E1B32] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Preview / Editor Pane */}
        <section className="lg:col-span-7 bg-white border border-[#E5E7EB] print-only-full">
          <div className="no-print px-5 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 bg-[#FAFBFC]">
            <div className="flex items-center gap-1 p-0.5 bg-[#E5E7EB] rounded-md">
              <button
                type="button"
                onClick={() => setPreviewMode("preview")}
                className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === "preview"
                    ? "bg-white text-[#111827]"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                Vista previa
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("edit")}
                className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === "edit"
                    ? "bg-white text-[#111827]"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                Editar texto
              </button>
            </div>

            <div className="flex items-center gap-2">
              {previewMode === "edit" && (
                <button
                  type="button"
                  onClick={handleSaveEdits}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#162B4D] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Guardar cambios
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!editorText}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!editorText}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!editorText}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir / PDF
              </button>
            </div>
          </div>

          <div className="p-6 lg:p-8 min-h-[520px]">
            {!editorText ? (
              <div className="h-[400px] flex flex-col items-center justify-center text-center space-y-2 text-[#6B7280]">
                <p className="text-sm font-medium text-[#111827]">
                  Documento listo para redactar
                </p>
                <p className="text-xs max-w-sm">
                  Completa los datos a la izquierda y pulsa «Generar borrador formal» para obtener
                  un escrito estructurado bajo normativa paraguaya.
                </p>
              </div>
            ) : previewMode === "edit" ? (
              <textarea
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                rows={22}
                className="w-full font-mono text-xs leading-relaxed border border-[#D1D5DB] rounded-md p-4 focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            ) : (
              <MarkdownContent content={editorText} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
