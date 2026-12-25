import { useRef, useState } from "react";
import { ExternalLink, Paperclip, Plus, Search, Trash2, X } from "lucide-react";
import type { CustomSemanticDoc, SemanticResultItem } from "../types.ts";

interface SemanticSearchViewProps {
  customDocs: CustomSemanticDoc[];
  onChangeCustomDocs: (docs: CustomSemanticDoc[]) => void;
}

export function SemanticSearchView({ customDocs, onChangeCustomDocs }: SemanticSearchViewProps) {
  const [query, setQuery] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<SemanticResultItem[]>([]);
  const [dimensions, setDimensions] = useState<number | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newCitation, setNewCitation] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  const handleSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    if (e) e.preventDefault();
    const q = (presetQuery ?? query).trim();
    if (!q && !mediaFile) return;

    setLoading(true);
    setError("");

    try {
      const formData = new FormData();
      if (q) formData.append("query", q);
      if (mediaFile) formData.append("media", mediaFile);
      if (customDocs.length > 0) {
        formData.append("customDocs", JSON.stringify(customDocs));
      }

      const res = await fetch("/api/search/semantic", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo ejecutar la búsqueda semántica.");

      setResults(Array.isArray(data.results) ? data.results : []);
      setDimensions(typeof data.dimensions === "number" ? data.dimensions : null);
    } catch (err: any) {
      setError(err?.message || "Error al calcular similitud semántica.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newSummary.trim()) return;
    const item: CustomSemanticDoc = {
      id: `custom-${Date.now()}`,
      title: newTitle.trim(),
      citation: newCitation.trim() || "Cláusula / Nota propia",
      area: "Biblioteca propia",
      summary: newSummary.trim(),
    };
    onChangeCustomDocs([item, ...customDocs]);
    setNewTitle("");
    setNewCitation("");
    setNewSummary("");
    setShowAddForm(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">
            Búsqueda Semántica y Multimodal
          </h1>
          <p className="text-sm text-[#4B5563]">
            Encuentra normas paraguayas y cláusulas propias por significado real usando embeddings
            vectoriales (gemini-embedding-2) y similitud del coseno.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Agregar cláusula o nota
        </button>
      </div>

      {/* Add Custom Note Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCustom}
          className="bg-white border border-[#E5E7EB] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#111827]">
              Agregar documento a tu índice local
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-[#6B7280] hover:text-[#111827] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título (ej. Cláusula de confidencialidad NDA)"
              className="border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={newCitation}
              onChange={(e) => setNewCitation(e.target.value)}
              placeholder="Referencia (ej. Contrato Cliente X, Cláusula 8)"
              className="border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            placeholder="Texto de la cláusula, criterio jurisprudencial o nota del expediente..."
            className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#162B4D] rounded-md cursor-pointer"
            >
              Guardar en índice
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      <form onSubmit={(e) => void handleSearch(e)} className="bg-white border border-[#E5E7EB] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej. 'despido después de 10 años', 'uso indebido de datos en burós de crédito', 'firma digital contratos'..."
            className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
          />

          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
            {mediaFile ? "Cambiar archivo" : "Imagen / Audio"}
          </button>
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,audio/*"
            className="hidden"
            onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
          />

          <button
            type="submit"
            disabled={loading || (!query.trim() && !mediaFile)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {loading ? "Comparando..." : "Buscar"}
          </button>
        </div>

        {mediaFile && (
          <div className="flex items-center justify-between text-xs text-[#374151] bg-[#F3F4F6] px-3 py-2 rounded-md">
            <span>Adjunto multimodal: {mediaFile.name}</span>
            <button
              type="button"
              onClick={() => setMediaFile(null)}
              className="text-[#9E1B32] hover:underline cursor-pointer"
            >
              Quitar
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B7280]">
          <span>Pruebas rápidas:</span>
          {[
            "me despidieron sin causa con 11 años de antigüedad",
            "me negaron el acceso a mis datos crediticios",
            "abrir una empresa unipersonal rápido en Paraguay",
            "impuesto a los dividendos y renta empresarial",
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                void handleSearch(undefined, preset);
              }}
              className="text-[#162B4D] hover:underline cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
      </form>

      {/* Results & Custom Library */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 space-y-3">
          {results.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-[#111827]">
                Explora la normativa por concepto jurídico
              </p>
              <p className="text-xs text-[#6B7280]">
                No necesitas recordar el número de ley exacto. Describe el caso o adjunta una
                imagen/audio para obtener las normas y cláusulas más afines.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
              <div className="px-5 py-3 bg-[#FAFBFC] flex items-center justify-between text-xs text-[#4B5563]">
                <span>Resultados ordenados por similitud semántica</span>
                {dimensions && (
                  <span className="font-mono tabular-nums">{dimensions} dimensiones</span>
                )}
              </div>
              {results.map((item) => (
                <div key={item.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs text-[#6B7280]">
                      {item.area} · {item.citation} · {item.sourceLabel}
                    </p>
                    <span className="text-xs font-mono font-medium text-[#162B4D] tabular-nums">
                      Similitud {(item.score * 100).toFixed(1)}%
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#111827]">{item.title}</h3>
                  <p className="text-sm text-[#4B5563] leading-relaxed">{item.summary}</p>
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#162B4D] hover:text-[#9E1B32] underline underline-offset-2"
                    >
                      Ver fuente oficial
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          <div className="px-4 py-3 bg-[#FAFBFC]">
            <h2 className="text-sm font-semibold text-[#111827]">
              Tu biblioteca ({customDocs.length})
            </h2>
          </div>
          {customDocs.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280] leading-relaxed">
              Agrega cláusulas propias o indexa documentos desde el Analizador de Expedientes para
              compararlos junto con las leyes paraguayas.
            </p>
          ) : (
            customDocs.map((doc) => (
              <div key={doc.id} className="p-4 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#111827] truncate">{doc.title}</p>
                  <p className="text-[11px] text-[#6B7280] truncate">{doc.citation}</p>
                  <p className="mt-1 text-xs text-[#4B5563] line-clamp-2">{doc.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeCustomDocs(customDocs.filter((x) => x.id !== doc.id))}
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </aside>
      </div>
    </div>
  );
}
