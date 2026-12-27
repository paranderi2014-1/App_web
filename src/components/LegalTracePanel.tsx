import React, { useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { LegalTrace, NormativeStatus } from "../types";

const STATUS_STYLE: Record<NormativeStatus, { label: string; className: string }> = {
  vigente_verificada: {
    label: "Vigente verificada",
    className:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  },
  modificada: {
    label: "Modificada",
    className:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  },
  derogada: {
    label: "Derogada",
    className:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  },
  pendiente_entrada_en_vigor: {
    label: "Pendiente entrada en vigor",
    className:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  },
  implementacion_gradual: {
    label: "Implementación gradual",
    className:
      "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800",
  },
  proyecto_legislativo: {
    label: "Proyecto legislativo",
    className:
      "bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800",
  },
  antecedente_legislativo: {
    label: "Antecedente legislativo",
    className:
      "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
  no_comprobada: {
    label: "No comprobada",
    className:
      "bg-stone-100 text-stone-700 border-stone-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
  },
};

function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

interface LegalTracePanelProps {
  trace?: LegalTrace | null;
  defaultOpen?: boolean;
  compact?: boolean;
  title?: string;
}

export const LegalTracePanel: React.FC<LegalTracePanelProps> = ({
  trace,
  defaultOpen = false,
  compact = false,
  title = "Trazabilidad y verificación normativa",
}) => {
  const [open, setOpen] = useState(defaultOpen);
  if (!trace) return null;

  const hasAlerts =
    trace.conflicts.length > 0 ||
    trace.cacheInvalidations.length > 0 ||
    trace.unreachableSources.length > 0;
  const overallStyle = STATUS_STYLE[trace.overallStatus] ?? STATUS_STYLE.no_comprobada;
  const consultedLabel = (() => {
    try {
      return new Date(trace.consultedAt).toLocaleString("es-PY", {
        dateStyle: "short",
        timeStyle: "short",
      });
    } catch {
      return trace.consultedAt;
    }
  })();

  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-slate-50/70 text-slate-800 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-100 ${
        compact ? "mt-2 text-xs" : "mt-4 text-xs sm:text-[13px]"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/50 rounded-xl transition-colors"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {hasAlerts ? (
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-[#162B4D] dark:text-sky-400 shrink-0" />
          )}
          <span className="font-semibold truncate">{title}</span>
          <span
            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${overallStyle.className}`}
          >
            {overallStyle.label}
          </span>
          {trace.autoSearchActivated && (
            <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
              <Globe className="h-2.5 w-2.5" />
              Búsqueda oficial auto
            </span>
          )}
          {hasAlerts && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              <AlertTriangle className="h-2.5 w-2.5" />
              {trace.conflicts.length + trace.cacheInvalidations.length + trace.unreachableSources.length} aviso(s)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 text-slate-500 dark:text-slate-400">
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px]">
            <Clock className="h-3 w-3" />
            {consultedLabel}
          </span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-200/80 dark:border-slate-700/80 px-3 py-2.5 space-y-2.5">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span>Consulta: {consultedLabel}</span>
            <span>Primarias: {trace.primarySourceCount}</span>
            <span>Secundarias/aux.: {trace.secondarySourceCount}</span>
            {trace.excludedSourceCount > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                Excluidas no oficiales: {trace.excludedSourceCount}
              </span>
            )}
          </div>

          {trace.cacheInvalidations.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50/80 p-2 text-[11px] text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <div className="font-semibold mb-0.5">Alerta de caché invalidada</div>
              {trace.cacheInvalidations.map((item) => (
                <div key={item.url} className="break-all">
                  El contenido cambió respecto a la copia previa ({item.url}). No se considera vigente sin nueva verificación.
                </div>
              ))}
            </div>
          )}

          {trace.conflicts.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
              <div className="font-semibold">Conflictos o divergencias detectadas</div>
              {trace.conflicts.map((conflict, idx) => (
                <div key={`${conflict.normKey}-${idx}`}>
                  <p>{conflict.description}</p>
                  <p className="opacity-85">Falta: {conflict.missingInformation}</p>
                </div>
              ))}
            </div>
          )}

          {trace.temporalNotes.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-[11px] text-slate-700 dark:text-slate-200">
                Control temporal (sanción / publicación / vigor / aplicación)
              </div>
              {trace.temporalNotes.map((note, idx) => {
                const st = STATUS_STYLE[note.status] ?? STATUS_STYLE.no_comprobada;
                return (
                  <div
                    key={`${note.citation}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-white/80 p-2 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                      <span className="font-semibold">{note.citation}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {note.formalValidityNote} {note.effectiveApplicationNote}
                    </p>
                    {note.datesSummary.length > 0 && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {note.datesSummary.join(" · ")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {trace.officialChecks.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold text-[11px] text-slate-700 dark:text-slate-200">
                Verificación en portales oficiales (cadena de respaldo)
              </div>
              <div className="space-y-1">
                {trace.officialChecks.map((chk, idx) => (
                  <div
                    key={`${chk.url}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200/80 bg-white/70 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800/50"
                  >
                    <div className="min-w-0 truncate">
                      {isSafeExternalUrl(chk.url) ? (
                        <a
                          href={chk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#162B4D] hover:underline dark:text-sky-300"
                        >
                          <span className="truncate">{chk.title || chk.url}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate">{chk.url}</span>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-slate-600 dark:text-slate-300">
                      {chk.reachable
                        ? `HTTP ${chk.httpStatus ?? "OK"}${chk.fromCache ? " · caché" : " · vivo"} · ${chk.hierarchy}`
                        : `Inaccesible${chk.error ? ` (${chk.error})` : ""}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trace.auxiliaryHits.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold text-[11px] text-slate-700 dark:text-slate-200">
                Referencias auxiliares locales (no sustituyen verificación oficial)
              </div>
              {trace.auxiliaryHits.slice(0, 5).map((hit) => {
                const st = STATUS_STYLE[hit.status] ?? STATUS_STYLE.no_comprobada;
                return (
                  <div key={hit.id} className="flex flex-wrap items-start justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-medium">{hit.citation}</span>
                      {hit.warning && (
                        <span className="block text-[10px] text-amber-700 dark:text-amber-300">
                          {hit.warning}
                        </span>
                      )}
                    </div>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${st.className}`}>
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {trace.limitations.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-100/80 p-2 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
              <div className="font-semibold mb-0.5">Límites y advertencias</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {trace.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
