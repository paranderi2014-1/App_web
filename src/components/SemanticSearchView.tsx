import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Edit2, ExternalLink, Paperclip, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import type {
  CustomSemanticDoc,
  LegalCorpusItem,
  LegalStatus,
  LegalTrace,
  SemanticResultItem,
} from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";

interface SemanticSearchViewProps {
  customDocs: CustomSemanticDoc[];
  onChangeCustomDocs: (docs: CustomSemanticDoc[] | ((prev: CustomSemanticDoc[]) => CustomSemanticDoc[])) => void;
  onPersistCorpusItem?: (item: CustomSemanticDoc) => void;
  onDeleteCorpusItem?: (itemId: string) => void;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
}

const STATUS_META: Record<LegalStatus, { label: string; className: string }> = {
  vigente: {
    label: "Vigente",
    className: "text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0]",
  },
  modificada: {
    label: "Modificada",
    className: "text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A]",
  },
  derogada: {
    label: "Derogada",
    className: "text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB]",
  },
  jurisprudencia: {
    label: "Jurisprudencia",
    className: "text-[#162B4D] bg-[#EEF2F7] border border-[#CBD5E1]",
  },
  proyecto: {
    label: "Proyecto",
    className: "text-[#4B5563] bg-[#F3F4F6] border border-[#D1D5DB]",
  },
};

function StatusBadge({ status }: { status?: LegalStatus }) {
  if (!status) return null;
  const meta = STATUS_META[status] ?? STATUS_META.vigente;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded ${meta.className}`}>
      {meta.label}
    </span>
  );
}

export function SemanticSearchView({
  customDocs,
  onChangeCustomDocs,
  onPersistCorpusItem,
  onDeleteCorpusItem,
  isAuthenticated,
  onRequireSignIn,
}: SemanticSearchViewProps) {
  const [query, setQuery] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<SemanticResultItem[]>([]);
  const [dimensions, setDimensions] = useState<number | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newCitation, setNewCitation] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [editingId, setEditingId] = useState<string>("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [filterText, setFilterText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CustomSemanticDoc | null>(null);
  const [officialCorpus, setOfficialCorpus] = useState<LegalCorpusItem[]>([]);
  const [corpusLoading, setCorpusLoading] = useState(true);
  const [corpusFilter, setCorpusFilter] = useState("");
  const [corpusStatus, setCorpusStatus] = useState<"todas" | LegalStatus>("todas");
  const [verifyTrace, setVerifyTrace] = useState<LegalTrace | null>(null);
  const [verifying, setVerifying] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/corpus")
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setOfficialCorpus(data.items);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (active) setCorpusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredCustomDocs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return customDocs;
    return customDocs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.citation.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q)
    );
  }, [customDocs, filterText]);

  const filteredOfficialCorpus = useMemo(() => {
    const q = corpusFilter.trim().toLowerCase();
    return officialCorpus.filter((item) => {
      if (corpusStatus !== "todas" && item.status !== corpusStatus) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.citation.toLowerCase().includes(q) ||
        item.area.toLowerCase().includes(q) ||
        item.organ.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [officialCorpus, corpusFilter, corpusStatus]);

  const handleSearch = async (e?: React.FormEvent, presetQuery?: string) => {
    if (e) e.preventDefault();
    const q = (presetQuery ?? query).trim();
    if (!q && !mediaFile) return;
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para ejecutar búsquedas semánticas.");
      onRequireSignIn?.();
      return;
    }

    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      if (q) formData.append("query", q);
      if (mediaFile) formData.append("media", mediaFile);
      if (customDocs.length > 0) {
        formData.append("customDocs", JSON.stringify(customDocs.slice(0, 30)));
      }
      const res = await authenticatedFetch("/api/search/semantic", {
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

  const handleVerifyOfficial = async () => {
    const q = (query || corpusFilter).trim();
    if (!q || verifying) return;
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para verificar vigencia en fuentes oficiales.");
      onRequireSignIn?.();
      return;
    }
    setVerifying(true);
    setError("");
    try {
      const res = await authenticatedFetch("/api/legal/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo verificar la norma.");
      setVerifyTrace(data.legalTrace ?? null);
    } catch (err: any) {
      setError(err?.message || "Error al verificar en fuentes oficiales.");
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newSummary.trim()) return;
    const item: CustomSemanticDoc = {
      id: editingId || `custom-${Date.now()}`,
      title: newTitle.trim(),
      citation: newCitation.trim() || "Cláusula / Nota propia",
      area: "Biblioteca propia",
      summary: newSummary.trim(),
      updatedAt: new Date().toISOString(),
    };
    if (editingId) {
      onChangeCustomDocs((prev) => prev.map((x) => (x.id === editingId ? item : x)));
    } else {
      onChangeCustomDocs((prev) => [item, ...prev]);
    }
    onPersistCorpusItem?.(item);
    setEditingId("");
    setNewTitle("");
    setNewCitation("");
    setNewSummary("");
    setShowAddForm(false);
  };

  const startEdit = (item: CustomSemanticDoc) => {
    setEditingId(item.id);
    setNewTitle(item.title);
    setNewCitation(item.citation);
    setNewSummary(item.summary);
    setShowAddForm(true);
  };

  const resultsExportText = results
    .map(
      (r, i) =>
        `${i + 1}. ${r.title} (${r.citation}) [${r.status?.toUpperCase() ?? "VIGENTE"}] — ${(r.score * 100).toFixed(1)}%\n${r.organ ? `Órgano: ${r.organ}\n` : ""}${r.summary}\n${r.sourceUrl || ""}`
    )
    .join("\n\n");

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">
            Búsqueda Semántica y Biblioteca Jurídica
          </h1>
          <p className="text-sm text-[#4B5563]">
            Consulta el índice de normas oficiales de Paraguay por estado de vigencia, ejecuta
            búsquedas vectoriales (gemini-embedding-2) y administra tus cláusulas propias.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingId("");
            setNewTitle("");
            setNewCitation("");
            setNewSummary("");
            setShowAddForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Agregar cláusula o nota
        </button>
      </div>

      {showAddForm && (
        <form onSubmit={handleSaveCustom} className="bg-white border border-[#E5E7EB] p-5 space-y-3">
          <p className="text-xs font-semibold text-[#111827]">
            {editingId ? "Editar nota jurídica" : "Nueva nota o cláusula propia"}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título (ej. Cláusula penal locación comercial)"
              className="border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
              required
            />
            <input
              value={newCitation}
              onChange={(e) => setNewCitation(e.target.value)}
              placeholder="Referencia (ej. Contrato XYZ, Cláusula 8ª)"
              className="border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            placeholder="Texto de la cláusula, fallo o nota..."
            className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setEditingId("");
              }}
              className="px-3 py-1.5 text-xs text-[#4B5563] border border-[#D1D5DB] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-white bg-[#162B4D] rounded-md cursor-pointer"
            >
              {editingId ? "Guardar cambios" : "Guardar nota"}
            </button>
          </div>
        </form>
      )}

      <form onSubmit={(e) => void handleSearch(e)} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej. despido injustificado con más de diez años de antigüedad..."
            className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
          />
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,audio/*,video/*"
            className="hidden"
            onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5" />
            Adjuntar media
          </button>
          <button
            type="button"
            disabled={verifying || !(query || corpusFilter).trim()}
            onClick={() => void handleVerifyOfficial()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-50 rounded-md cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {verifying ? "Verificando..." : "Verificar oficial"}
          </button>
          <button
            type="submit"
            disabled={loading || (!query.trim() && !mediaFile)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {loading ? "Buscando..." : "Buscar"}
          </button>
        </div>

        {mediaFile && (
          <div className="flex items-center justify-between text-xs bg-[#F9FAFB] border border-[#E5E7EB] px-3 py-2">
            <span>Archivo adjunto: {mediaFile.name}</span>
            <button type="button" onClick={() => setMediaFile(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
        {verifyTrace && (
          <LegalTracePanel trace={verifyTrace} defaultOpen title="Verificación en fuentes oficiales y control temporal" />
        )}
      </form>

      {results.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#111827]">
              Resultados ordenados por similitud {dimensions ? `(${dimensions} dim.)` : ""}
            </h2>
            <ExportButtons title={`Búsqueda semántica: ${query || "Multimodal"}`} content={resultsExportText} />
          </div>
          <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
            {results.map((item) => (
              <div key={item.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-[#9E1B32] font-medium">
                        {item.area} · {item.citation}
                      </p>
                      <StatusBadge status={item.status} />
                    </div>
                    <h3 className="text-base font-semibold text-[#111827]">{item.title}</h3>
                    {item.organ && (
                      <p className="text-[11px] text-[#6B7280]">Órgano / Fuente: {item.organ}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono text-[#162B4D] bg-[#EEF2F7] px-2 py-0.5">
                    {(item.score * 100).toFixed(1)}%
                  </span>
                </div>
                <p className="text-sm text-[#374151] leading-relaxed">{item.summary}</p>
                {item.statusNote && (
                  <p className="text-xs text-[#4B5563] bg-[#F9FAFB] border-l-2 border-[#162B4D] px-3 py-1.5">
                    {item.statusNote}
                  </p>
                )}
                {item.sourceUrl && (
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#162B4D] underline"
                  >
                    {item.sourceLabel} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Official Paraguayan Legal Library (always accessible without auth) */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#162B4D]" />
            <h2 className="text-sm font-semibold text-[#111827]">
              Biblioteca jurídica oficial de referencia ({filteredOfficialCorpus.length}/{officialCorpus.length})
            </h2>
          </div>
          <input
            value={corpusFilter}
            onChange={(e) => setCorpusFilter(e.target.value)}
            placeholder="Buscar ley, artículo u órgano..."
            className="border border-[#D1D5DB] bg-white rounded-md px-3 py-1.5 text-xs"
          />
        </div>
        <p className="text-[11px] text-[#6B7280]">
          Recurso auxiliar curado: orienta la búsqueda inicial, pero no sustituye la verificación de vigencia actual en BACN, Gaceta Oficial o CSJ.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {(["todas", "vigente", "modificada", "derogada"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setCorpusStatus(st)}
              className={`px-3 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                corpusStatus === st
                  ? "bg-[#162B4D] text-white border-[#162B4D]"
                  : "bg-white text-[#4B5563] border-[#D1D5DB] hover:bg-[#F3F4F6]"
              }`}
            >
              {st === "todas" ? "Todas" : STATUS_META[st].label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {corpusLoading ? (
            <p className="p-4 text-xs text-[#6B7280]">Cargando catálogo normativo...</p>
          ) : filteredOfficialCorpus.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">
              No se encontraron normas con el filtro seleccionado.
            </p>
          ) : (
            filteredOfficialCorpus.map((item) => (
              <div key={item.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#9E1B32]">{item.citation}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <span className="text-[11px] text-[#6B7280]">{item.area} · {item.year}</span>
                </div>
                <h3 className="text-sm font-semibold text-[#111827]">{item.title}</h3>
                <p className="text-xs text-[#4B5563] leading-relaxed">{item.summary}</p>
                {item.statusNote && (
                  <p className="text-[11px] text-[#4B5563] italic">{item.statusNote}</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#6B7280]">{item.organ}</span>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#162B4D] hover:underline"
                  >
                    {item.sourceLabel} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Custom Corpus Library */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#111827]">
            Tu biblioteca de cláusulas y notas ({customDocs.length})
          </h2>
          <input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrar notas..."
            className="border border-[#D1D5DB] bg-white rounded-md px-3 py-1.5 text-xs"
          />
        </div>
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {filteredCustomDocs.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">No tienes notas personalizadas guardadas.</p>
          ) : (
            filteredCustomDocs.map((item) => (
              <div key={item.id} className="group p-4 flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-semibold text-[#111827]">{item.title}</p>
                  <p className="text-[11px] text-[#6B7280]">{item.citation}</p>
                  <p className="text-xs text-[#4B5563] line-clamp-2">{item.summary}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Editar nota"
                    onClick={() => startEdit(item)}
                    className="p-1.5 text-[#6B7280] hover:text-[#162B4D] cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Eliminar nota"
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 text-[#6B7280] hover:text-[#9E1B32] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta nota?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}» de tu biblioteca semántica.`}
        onConfirm={() => {
          if (deleteTarget) {
            onChangeCustomDocs((prev) => prev.filter((x) => x.id !== deleteTarget.id));
            onDeleteCorpusItem?.(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
