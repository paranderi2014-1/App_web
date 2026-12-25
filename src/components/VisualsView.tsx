import { useState } from "react";
import { Download, Image as ImageIcon } from "lucide-react";

const SIZES = ["1K", "2K", "4K"] as const;
const RATIOS = [
  { id: "16:9", label: "16:9 Panorámico" },
  { id: "4:3", label: "4:3 Presentación" },
  { id: "1:1", label: "1:1 Cuadrado" },
  { id: "3:4", label: "3:4 Portada / Lámina" },
];

const SUGGESTIONS = [
  "Diagrama limpio paso a paso de un juicio ordinario civil en Paraguay: demanda, traslado, contestación, etapa probatoria, alegatos y sentencia.",
  "Infografía corporativa comparando constitución de EAS versus S.R.L. en Paraguay con líneas limpias y estructura de columnas.",
  "Portada editorial sobria para un dictamen jurídico sobre cumplimiento tributario y firma electrónica en Paraguay.",
];

export function VisualsView() {
  const [prompt, setPrompt] = useState("");
  const [imageSize, setImageSize] = useState<(typeof SIZES)[number]>("1K");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [lastMeta, setLastMeta] = useState("");

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;
    setLoading(true);
    setError("");
    setResultUrl("");

    try {
      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), imageSize, aspectRatio }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo generar la imagen.");
      setResultUrl(data.imageUrl);
      setLastMeta(`${data.imageSize} · ${data.aspectRatio} · ${data.model}`);
    } catch (err: any) {
      setError(err?.message || "Error al generar la lámina visual.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download = `lex_ia_py_${imageSize}.png`;
    a.click();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Estudio Visual Legal</h1>
        <p className="text-sm text-[#4B5563]">
          Crea esquemas procesales, líneas de tiempo judiciales, portadas de dictámenes e
          infografías de cumplimiento en alta resolución (gemini-nano-banana-3).
        </p>
        <p className="text-xs text-[#6B7280]">
          Nota: la generación de imágenes con Nano Banana 3 requiere una clave de API con
          facturación habilitada en Ajustes &gt; Secrets.
        </p>
      </div>

      <form onSubmit={(e) => void handleGenerate(e)} className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#374151]">
            Descripción de la infografía o lámina
          </label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe el diagrama procesal, línea de tiempo o ilustración editorial que necesitas..."
            className="w-full border border-[#D1D5DB] rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#4B5563]">Resolución</span>
              <div className="flex items-center gap-1 p-0.5 bg-[#E5E7EB] rounded-md">
                {SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setImageSize(sz)}
                    className={`px-3 py-1 text-xs font-mono font-medium rounded-sm cursor-pointer transition-colors ${
                      imageSize === sz
                        ? "bg-white text-[#111827]"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className="border border-[#D1D5DB] bg-white rounded-md px-3 py-1.5 text-xs font-medium text-[#111827]"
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
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            {loading ? "Generando..." : "Generar lámina"}
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setPrompt(s)}
              className="text-left text-xs text-[#162B4D] hover:underline cursor-pointer"
            >
              Usar ejemplo: {s.slice(0, 48)}...
            </button>
          ))}
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
      </form>

      <section className="bg-white border border-[#E5E7EB] p-6 min-h-[340px] flex flex-col items-center justify-center">
        {resultUrl ? (
          <div className="w-full space-y-4">
            <div className="flex items-center justify-between text-xs text-[#4B5563]">
              <span className="font-mono tabular-nums">{lastMeta}</span>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar PNG
              </button>
            </div>
            <img
              src={resultUrl}
              alt="Lámina visual jurídica generada"
              className="w-full max-h-[600px] object-contain border border-[#E5E7EB] bg-[#F9FAFB]"
            />
          </div>
        ) : (
          <div className="text-center space-y-2 text-[#6B7280]">
            <ImageIcon className="w-8 h-8 mx-auto text-[#9CA3AF]" />
            <p className="text-sm font-medium text-[#111827]">
              Vista previa de la lámina generada
            </p>
            <p className="text-xs">Selecciona 1K, 2K o 4K y describe el esquema visual arriba.</p>
          </div>
        )}
      </section>
    </div>
  );
}
