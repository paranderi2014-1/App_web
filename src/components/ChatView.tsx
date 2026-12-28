import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Edit2,
  ExternalLink,
  Globe,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import type { ChatMessage, ChatThread, CitationSource, LegalTrace, ServerCapabilities } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface ChatViewProps {
  threads: ChatThread[];
  onChangeThreads: (updater: ChatThread[] | ((prev: ChatThread[]) => ChatThread[])) => void;
  onSendToDraft?: (text: string, title: string) => void;
  onPersistThread?: (thread: ChatThread) => void;
  onDeleteThread?: (threadId: string) => void;
  onRenameThread?: (threadId: string, title: string) => void;
  onLoadMessages?: (threadId: string) => Promise<ChatMessage[]>;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  capabilities?: ServerCapabilities;
}

const LEGAL_ROLES = [
  { id: "general", label: "Integral Paraguay" },
  { id: "constitucional", label: "Constitucional" },
  { id: "civil", label: "Civil y Comercial" },
  { id: "laboral", label: "Laboral (Ley 213/93)" },
  { id: "penal", label: "Penal y Procesal" },
  { id: "tributario", label: "Tributario y EAS" },
  { id: "administrativo", label: "Contrataciones (7021)" },
  { id: "electoral", label: "Electoral" },
  { id: "procesal", label: "Procesal" },
  { id: "familia", label: "Familia y Niñez" },
  { id: "cooperativo", label: "Cooperativo" },
  { id: "consumidor", label: "Consumidor y Usuario" },
  { id: "digital", label: "Derecho Digital" },
  { id: "educacion", label: "Educación Superior / UNA" },
  { id: "contencioso", label: "Contencioso Administrativo" },
  { id: "societario", label: "Societario y Empresarial" },
  { id: "propiedad_intelectual", label: "Propiedad Intelectual" },
];

const ALL_MODEL_MODES = [
  { id: "gemini-helium", label: "Estándar (Helium)", paid: false },
  { id: "gemini-4-carbon", label: "Pensamiento Alto (Carbon)", paid: true },
];

const SUGGESTED_PROMPTS = [
  "¿Cuáles son los requisitos y plazos para promover una Acción de Amparo según el Art. 134 de la Constitución Nacional?",
  "¿Cómo se calcula la indemnización por despido injustificado de un trabajador con 6 años de antigüedad en Paraguay?",
  "Compara constituir una EAS (Ley 6480/2020) versus una S.R.L. en términos de capital, plazos, reporte de beneficiarios finales (Ley 6446/2019) y tributación IRE/IDU.",
  "¿Qué cláusulas abusivas son nulas en contratos de adhesión según la Ley 1334/98 de Defensa del Consumidor?",
];

export function ChatView({
  threads,
  onChangeThreads,
  onSendToDraft,
  onPersistThread,
  onDeleteThread,
  onRenameThread,
  onLoadMessages,
  onLoadMore,
  hasMore,
  isAuthenticated,
  onRequireSignIn,
  capabilities,
}: ChatViewProps) {
  const [activeId, setActiveId] = useState<string>(() => threads[0]?.id ?? "");
  const [role, setRole] = useState<string>("general");
  const [model, setModel] = useState<string>("gemini-helium");
  const [input, setInput] = useState<string>("");
  const [streaming, setStreaming] = useState<boolean>(false);
  const [loadingMsgs, setLoadingMsgs] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string>("");
  const [searchText, setSearchText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ChatThread | null>(null);
  const [renamingId, setRenamingId] = useState<string>("");
  const [renameValue, setRenameValue] = useState<string>("");
  const bottomRef = useRef<HTMLDivElement>(null);

  // Keep fresh ref to avoid stale closure overwrites during SSE streaming
  const threadsRef = useRef<ChatThread[]>(threads);
  threadsRef.current = threads;

  const availableModels = useMemo(() => {
    const allowPaid = Boolean(capabilities?.paidModelsEnabled);
    return ALL_MODEL_MODES.filter((m) => !m.paid || allowPaid);
  }, [capabilities?.paidModelsEnabled]);

  useEffect(() => {
    if (!availableModels.some((m) => m.id === model)) {
      setModel("gemini-helium");
    }
  }, [availableModels, model]);

  const filteredThreads = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) => t.title.toLowerCase().includes(q) || t.role.toLowerCase().includes(q)
    );
  }, [threads, searchText]);

  const activeThread = threads.find((t) => t.id === activeId) ?? null;
  const messages = activeThread?.messages ?? [];

  // Lazy load messages for active thread when authenticated (eliminates N+1)
  useEffect(() => {
    if (!activeId || !onLoadMessages) return;
    const current = threadsRef.current.find((t) => t.id === activeId);
    if (!current || current.messagesLoaded || current.messages.length > 0) return;

    let cancelled = false;
    setLoadingMsgs(true);
    void onLoadMessages(activeId)
      .then((loaded) => {
        if (cancelled) return;
        onChangeThreads((prev) =>
          prev.map((t) =>
            t.id === activeId ? { ...t, messages: loaded, messagesLoaded: true } : t
          )
        );
      })
      .catch(() => {
        if (!cancelled) setError("No se pudieron cargar los mensajes de esta conversación.");
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeId, onLoadMessages, onChangeThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streaming]);

  const createNewThread = () => {
    setActiveId("");
    setError("");
    setInput("");
  };

  const confirmDeleteThread = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    onChangeThreads((prev) => prev.filter((t) => t.id !== id));
    onDeleteThread?.(id);
    if (activeId === id) {
      const next = threadsRef.current.find((t) => t.id !== id);
      setActiveId(next?.id ?? "");
    }
    setDeleteTarget(null);
  };

  const submitRename = (id: string) => {
    const clean = renameValue.trim();
    if (!clean) {
      setRenamingId("");
      return;
    }
    onChangeThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title: clean } : t)));
    onRenameThread?.(id, clean);
    setRenamingId("");
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const content = (promptOverride ?? input).trim();
    if (!content || streaming) return;
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para consultar al asistente jurídico.");
      onRequireSignIn?.();
      return;
    }

    setError("");
    setInput("");
    setStreaming(true);

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `m-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: "user",
      content,
      timestamp: now,
    };

    const assistantMsgId = `m-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: now,
      model,
    };

    let targetThreadId = activeId;
    const baseThreads = threadsRef.current;
    const currentThread = baseThreads.find((t) => t.id === targetThreadId) ?? null;

    if (!currentThread) {
      targetThreadId = `t-${Date.now()}`;
      const newThread: ChatThread = {
        id: targetThreadId,
        title: content.slice(0, 64) + (content.length > 64 ? "…" : ""),
        role,
        updatedAt: now,
        messageCount: 2,
        messages: [userMsg, assistantMsg],
        messagesLoaded: true,
      };
      onChangeThreads((prev) => [newThread, ...prev]);
      setActiveId(targetThreadId);
    } else {
      onChangeThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? {
                ...t,
                updatedAt: now,
                messages: [...t.messages, userMsg, assistantMsg],
                messageCount: t.messages.length + 2,
                messagesLoaded: true,
              }
            : t
        )
      );
    }

    const historyPayload = [...(currentThread?.messages ?? []), userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let accumulatedText = "";
    let accumulatedThought = "";
    let ragWarning = "";
    let collectedSources: CitationSource[] = [];
    let collectedTrace: LegalTrace | undefined;

    // Functional state update guarantees concurrent thread additions/deletions are NEVER clobbered
    const updateAssistant = () => {
      onChangeThreads((prev) =>
        prev.map((t) => {
          if (t.id !== targetThreadId) return t;
          return {
            ...t,
            updatedAt: new Date().toISOString(),
            messages: t.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: ragWarning ? `${ragWarning}\n\n${accumulatedText}` : accumulatedText,
                    thought: accumulatedThought || undefined,
                    sources: collectedSources.length > 0 ? collectedSources : undefined,
                    legalTrace: collectedTrace,
                  }
                : m
            ),
          };
        })
      );
    };

    try {
      const response = await authenticatedFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyPayload,
          role,
          model,
        }),
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Error del servidor (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const rawEvent of chunks) {
          const lines = rawEvent.split("\n");
          let eventType = "message";
          let dataLine = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventType === "rag_warning" && payload.message) {
            ragWarning = `**Advertencia sobre recuperación jurídica:** ${String(payload.message)}`;
            updateAssistant();
          } else if (eventType === "delta" && payload.text) {
            accumulatedText += payload.text;
            updateAssistant();
          } else if (eventType === "thought" && payload.text) {
            accumulatedThought += payload.text;
            updateAssistant();
          } else if (eventType === "sources" && Array.isArray(payload.sources)) {
            collectedSources = payload.sources;
            updateAssistant();
          } else if (eventType === "legal_trace" && payload.legalTrace) {
            collectedTrace = payload.legalTrace as LegalTrace;
            updateAssistant();
          } else if (eventType === "error") {
            throw new Error(payload.message || "Error al generar la respuesta.");
          }
        }
      }

      if (!accumulatedText.trim()) {
        throw new Error("No se recibió texto de respuesta del modelo.");
      }

      const latest = threadsRef.current.find((t) => t.id === targetThreadId);
      if (latest) {
        const finalized: ChatThread = {
          ...latest,
          updatedAt: new Date().toISOString(),
          messages: latest.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: ragWarning ? `${ragWarning}\n\n${accumulatedText}` : accumulatedText,
                  thought: accumulatedThought || undefined,
                  sources: collectedSources.length > 0 ? collectedSources : undefined,
                  legalTrace: collectedTrace,
                }
              : m
          ),
        };
        onPersistThread?.(finalized);
      }
    } catch (err: any) {
      setError(err?.message || "No se pudo completar la consulta.");
      if (!accumulatedText.trim()) {
        onChangeThreads((prev) =>
          prev
            .map((t) =>
              t.id === targetThreadId
                ? { ...t, messages: t.messages.filter((m) => m.id !== assistantMsgId) }
                : t
            )
            .filter((t) => t.messages.length > 0)
        );
      }
    } finally {
      setStreaming(false);
    }
  };

  const threadExportText = useMemo(() => {
    if (!activeThread) return "";
    return activeThread.messages
      .map((m) => `${m.role === "user" ? "CONSULTA" : "LEX IA PARAGUAY"}:\n${m.content}`)
      .join("\n\n---\n\n");
  }, [activeThread]);

  return (
    <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Threads Column */}
      <aside className="lg:col-span-3 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111827]">Conversaciones</h2>
          <button
            type="button"
            onClick={createNewThread}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#162B4D] hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-2.5" />
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar consultas..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md"
          />
        </div>

        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] max-h-[540px] overflow-y-auto">
          {filteredThreads.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280] leading-relaxed">
              {threads.length === 0
                ? "Tus consultas jurídicas se guardarán aquí automáticamente."
                : "No hay conversaciones que coincidan con la búsqueda."}
            </p>
          ) : (
            filteredThreads.map((t) => (
              <div
                key={t.id}
                className={`group flex items-start justify-between gap-2 px-3.5 py-3 transition-colors cursor-pointer ${
                  t.id === activeId ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                }`}
                onClick={() => {
                  setActiveId(t.id);
                  setRole(t.role || "general");
                  setError("");
                }}
              >
                <div className="min-w-0 flex-1">
                  {renamingId === t.id ? (
                    <input
                      autoFocus
                      value={renameValue}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => submitRename(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") submitRename(t.id);
                        if (e.key === "Escape") setRenamingId("");
                      }}
                      className="w-full text-xs border border-[#162B4D] rounded px-1.5 py-0.5 bg-white"
                    />
                  ) : (
                    <p className="text-xs font-medium text-[#111827] truncate">{t.title}</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-[#6B7280]">
                    {LEGAL_ROLES.find((r) => r.id === t.role)?.label ?? "General"} ·{" "}
                    {formatShortDate(t.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100">
                  <button
                    type="button"
                    aria-label="Renombrar conversación"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(t.id);
                      setRenameValue(t.title);
                    }}
                    className="p-1 text-[#6B7280] hover:text-[#162B4D] cursor-pointer"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="Eliminar conversación"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(t);
                    }}
                    className="p-1 text-[#6B7280] hover:text-[#9E1B32] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {hasMore && onLoadMore && (
          <button
            type="button"
            onClick={onLoadMore}
            className="w-full py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
          >
            Cargar más conversaciones
          </button>
        )}
      </aside>

      {/* Main Chat Pane */}
      <section className="lg:col-span-9 bg-white border border-[#E5E7EB] flex flex-col min-h-[660px]">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="text-xs font-medium text-[#111827] bg-[#F6F7F9] border border-[#D1D5DB] rounded-md px-2.5 py-1.5"
              aria-label="Especialidad jurídica"
            >
              {LEGAL_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  Área: {r.label}
                </option>
              ))}
            </select>

            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="text-xs font-medium text-[#111827] bg-[#F6F7F9] border border-[#D1D5DB] rounded-md px-2.5 py-1.5"
              aria-label="Modelo de análisis"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeThread && messages.length > 0 && (
              <ExportButtons
                title={activeThread.title}
                subtitle={`Área: ${activeThread.role} · Lex IA Paraguay`}
                content={threadExportText}
              />
            )}
            <div className="inline-flex items-center gap-2 text-xs text-[#245B50]" title="Cada consulta del chat ejecuta búsqueda web. Las fuentes oficiales paraguayas se priorizan automáticamente.">
              <Globe className="w-3.5 h-3.5" />
              <span>Web + fuentes oficiales (siempre activa)</span>
            </div>
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-6">
          {loadingMsgs ? (
            <p className="text-sm text-[#6B7280] py-12 text-center">Cargando mensajes...</p>
          ) : messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8 space-y-6">
              <div className="space-y-2">
                <h1 className="text-2xl font-semibold text-[#111827]">
                  Consultor jurídico paraguayo
                </h1>
                <p className="text-sm text-[#4B5563] leading-relaxed">
                  Formula una consulta sobre legislación, jurisprudencia, contratos, plazos
                  procesales o derecho tributario en Paraguay. Las respuestas citan artículos y
                  fuentes oficiales cuando corresponde.
                </p>
              </div>
              {!isAuthenticated && (
                <div className="border border-[#F5C2CB] bg-[#FDF2F4] p-4 rounded-md text-xs text-[#9E1B32] flex flex-wrap items-center justify-between gap-3">
                  <span>Inicia sesión con Google para habilitar las consultas con IA.</span>
                  <button
                    type="button"
                    onClick={onRequireSignIn}
                    className="px-3 py-1.5 bg-[#162B4D] text-white rounded-md cursor-pointer"
                  >
                    Iniciar sesión
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void handleSend(p)}
                    className="text-left p-4 border border-[#E5E7EB] hover:border-[#162B4D] bg-[#F9FAFB] transition-colors text-xs text-[#374151] leading-relaxed cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === "user"
                    ? "ml-auto max-w-2xl bg-[#EEF2F7] text-[#111827] px-4 py-3 rounded-md text-[14px] leading-relaxed"
                    : "max-w-3xl space-y-3"
                }
              >
                {msg.role === "assistant" ? (
                  <>
                    <div className="flex items-center justify-between gap-3 border-b border-[#F3F4F6] pb-1.5">
                      <span className="text-xs font-medium text-[#162B4D]">
                        Lex IA Paraguay
                        {msg.model && (
                          <span className="ml-2 font-mono text-[11px] text-[#6B7280]">
                            {msg.model}
                          </span>
                        )}
                      </span>
                      {msg.content && (
                        <div className="flex items-center gap-3">
                          {onSendToDraft && (
                            <button
                              type="button"
                              onClick={() =>
                                onSendToDraft(msg.content, activeThread?.title ?? "Borrador legal")
                              }
                              className="text-[11px] font-medium text-[#162B4D] hover:underline cursor-pointer"
                            >
                              Pasar a Redactor
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] hover:text-[#111827] cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copiar
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {msg.thought && (
                      <details className="bg-[#F9FAFB] border border-[#E5E7EB] px-3.5 py-2 text-xs text-[#4B5563]">
                        <summary className="cursor-pointer font-medium text-[#374151]">
                          Ver razonamiento jurídico
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap leading-relaxed">{msg.thought}</p>
                      </details>
                    )}

                    {msg.content ? (
                      <MarkdownContent content={msg.content} />
                    ) : (
                      <p className="text-sm text-[#6B7280]">Analizando normativa paraguaya...</p>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2 border-t border-[#E5E7EB] space-y-1.5">
                        <p className="text-[11px] font-medium text-[#6B7280]">
                          Fuentes consultadas:
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {msg.sources.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#162B4D] hover:text-[#9E1B32] underline"
                            >
                              {src.hierarchy === "primaria" ? "Oficial · " : src.hierarchy === "secundaria" ? "Secundaria · " : src.hierarchy === "no_autorizada" ? "No oficial · " : ""}
                              {src.title || src.url.replace(/^https?:\/\//, "").slice(0, 42)}
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.legalTrace && (
                      <LegalTracePanel trace={msg.legalTrace} compact />
                    )}
                  </>
                ) : (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="mx-5 mb-2 px-4 py-2.5 text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] rounded-md">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-4 border-t border-[#E5E7EB] bg-[#F9FAFB] flex items-end gap-3"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Escribe tu consulta jurídica sobre derecho paraguayo..."
            className="flex-1 resize-none border border-[#D1D5DB] bg-white rounded-md px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20 focus:border-[#162B4D]"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {streaming ? "Respondiendo..." : "Consultar"}
          </button>
        </form>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta conversación?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}» junto con todos sus mensajes.`}
        onConfirm={confirmDeleteThread}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
