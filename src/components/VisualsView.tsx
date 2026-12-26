import { useState } from "react";
import { Download, Image as ImageIcon, Trash2 } from "lucide-react";
import type { SavedVisual, ServerCapabilities } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { uploadVisualDataUrl } from "../utils/firestoreSync.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

interface VisualsViewProps {
  visuals: SavedVisual[];
  onPersistVisual?: (item: SavedVisual) => void;
  onDeleteVisual?: (id: string, storagePath?: string) => void;
  uid?: string;
  orgId?: string;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  capabilities?: ServerCapabilities;
}

const SIZES = ["1K", "2K", "4K"] as const;
const RATIOS = [
  { id: "16:9", label: "16:9 Panorámico" },
  { id: "4:3", label: "4:3 Presentación" },
  { id: "1:1", label: "1:1 Cuadrado" },
  { id: "3:4", label: "3:4 Portada / Lámina" },
];

export function VisualsView({
  visuals,
  onPersistVisual,
  onDeleteVisual,
  uid,
  orgId,
  isAuthenticated,
  onRequireSignIn,
  capabilities,
}: VisualsViewProps) {
  const [prompt, setPrompt] = useState("");
  const [imageSize, setImageSize] = useState<(typeof SIZES)[number]>("1K");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [lastMeta, setLastMeta] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedVisual | null>(null);

  const imageGenEnabled = Boolean(
    capabilities?.models?.imageGeneration && capabilities?.paidModelsEnabled
  );

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageGenEnabled) {
      setError("La generación de imágenes requiere ENABLE_PAID_MODELS=\"true\" y clave con facturación.");
      return;
    }
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para generar láminas legales.");
      onRequireSignIn?.();
      return;
    }
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setError("");
    setResultUrl("");

    try {
      const res = await authenticatedFetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), imageSize, aspectRatio }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar la imagen.");
      setResultUrl(data.imageUrl);
      setLastMeta(`${data.imageSize} · ${data.aspectRatio} · ${data.model}`);

      if (uid && onPersistVisual) {
        const visId = `vis-${Date.now()}`;
        try {
          const uploaded = await uploadVisualDataUrl(uid, visId, data.imageUrl);
          onPersistVisual({
            id: visId,
            prompt: prompt.trim(),
            imageSize: data.imageSize,
            aspectRatio: data.aspectRatio,
            model: data.model,
            storagePath: uploaded.storagePath,
            downloadURL: uploaded.downloadURL,
            createdAt: new Date().toISOString(),
            orgId,
          });
        } catch {
          // Storage not enabled yet: keep image visible for download
        }
      }
    } catch (err: any) {
      setError(err?.message || "Error al generar la lámina visual.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (url: string, label: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = `lex_ia_py_${label}.png`;
    a.click();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Estudio Visual Legal</h1>
        <p className="text-sm text-[#4B5563]">
          Crea esquemas procesales, líneas de tiempo judiciales y portadas de dictámenes con
          respaldo en Firebase Storage.
        </p>
      </div>

      {!imageGenEnabled ? (
        <div className="bg-white border border-[#E5E7EB] p-6 space-y-2">
          <p className="text-sm font-semibold text-[#111827]">
            Generación de imágenes desactivada en este entorno
          </p>
          <p className="text-xs text-[#4B5563] leading-relaxed">
            Este módulo utiliza un modelo de pago (<code>gemini-nano-banana-3</code>) y se mantiene
            desactivado mientras no exista facturación habilitada y la variable{" "}
            <code>ENABLE_PAID_MODELS=&quot;true&quot;</code> en el servidor. Tus láminas guardadas
            siguen disponibles abajo.
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void handleGenerate(e)} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe el diagrama o infografía legal..."
            className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <select
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value as (typeof SIZES)[number])}
                className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs"
              >
                {SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs"
              >
                {RATIOS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              {loading ? "Generando..." : "Generar lámina"}
            </button>
          </div>
          {error && (
            <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
              {error}
            </p>
          )}
        </form>
      )}

      {resultUrl && (
        <section className="bg-white border border-[#E5E7EB] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#6B7280]">{lastMeta}</p>
            <button
              type="button"
              onClick={() => handleDownload(resultUrl, imageSize)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar PNG
            </button>
          </div>
          <img src={resultUrl} alt="Lámina legal generada" className="w-full max-h-[520px] object-contain border border-[#E5E7EB]" />
        </section>
      )}

      {/* Gallery */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <h2 className="text-sm font-semibold text-[#111827]">
          Láminas guardadas ({visuals.length})
        </h2>
        {visuals.length === 0 ? (
          <p className="text-xs text-[#6B7280] bg-white border border-[#E5E7EB] p-4">
            Aún no hay imágenes guardadas en tu cuenta.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visuals.map((v) => (
              <div key={v.id} className="bg-white border border-[#E5E7EB] overflow-hidden flex flex-col">
                {v.downloadURL && (
                  <img
                    src={v.downloadURL}
                    alt={v.prompt.slice(0, 60)}
                    referrerPolicy="no-referrer"
                    className="h-40 w-full object-cover bg-[#F6F7F9]"
                  />
                )}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                  <p className="text-xs text-[#111827] line-clamp-2">{v.prompt}</p>
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                    <span>{formatShortDate(v.createdAt)}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(v)}
                      className="text-[#9E1B32] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Eliminar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta lámina?"
        description="Se eliminará el registro y el archivo asociado de Storage."
        onConfirm={() => {
          if (deleteTarget) onDeleteVisual?.(deleteTarget.id, deleteTarget.storagePath);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
