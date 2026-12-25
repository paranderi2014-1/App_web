import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import type { ChatMessage, ChatThread, CitationSource } from "../types.ts";
import { MarkdownContent } from "./MarkdownContent.tsx";
import { formatShortDate } from "../utils/storage.ts";

interface ChatViewProps {
  threads: ChatThread[];
  onChangeThreads: (threads: ChatThread[]) => void;
  onSendToDraft?: (text: string, title: string) => void;
}

const LEGAL_ROLES = [
  { id: "general", label: "Integral Paraguay" },
  { id: "constitucional", label: "Constitucional" },
  { id: "civil", label: "Civil y Comercial" },
  { id: "laboral", label: "Laboral (Ley 213/93)" },
  { id: "penal", label: "Penal y Procesal" },
  { id: "tributario", label: "Tributario y EAS" },
  { id: "administrativo", label: "Contrataciones (7021)" },
];

const MODEL_MODES = [
  { id: "gemini-helium", label: "Estándar (Helium)" },
  { id: "gemini-3.5-flash-lite", label: "Rápido (Flash Lite)" },
  { id: "gemini-4-carbon", label: "Pensamiento Alto (Carbon)" },
];

const SUGGESTED_PROMPTS = [
  "¿Cuáles son los requisitos y plazos para promover una Acción de Amparo según el Art. 134 de la Constitución Nacional?",
  "¿Cómo se calcula la indemnización por despido injustificado de un trabajador con 6 años de antigüedad en Paraguay?",
  "Compara constituir una EAS (Ley 6446/19) versus una S.R.L. en términos de capital, plazos y tributación IRE/IDU.",
  "¿Qué cláusulas abusivas son nulas en contratos de adhesión según la Ley 1334/98 de Defensa del Consumidor?",
];

export function ChatView({ threads, onChangeThreads, onSendToDraft }: ChatViewProps) {
  const [activeId, setActiveId] = useState<string>(() => threads[0]?.id ?? "");
  const [role, setRole] = useState<string>("general");
  const [model, setModel] = useState<string>("gemini-helium");
  const [useSearch, setUseSearch] = useState<boolean>(true);
  const [input, setInput] = useState<string>("");
  const [streaming, setStreaming] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string>("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const activeThread = threads.find((t) => t.id === activeId) ?? null;
  const messages = activeThread?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streaming]);

  const createNewThread = () => {
    setActiveId("");
    setError("");
    setInput("");
  };

  const deleteThread = (id: string) => {
    const next = threads.filter((t) => t.id !== id);
    onChangeThreads(next);
    if (activeId === id) {
      setActiveId(next[0]?.id ?? "");
    }
  };

  const copyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(""), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSend = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || streaming) return;

    setError("");
    setInput("");

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: now,
    };

    const assistantMsgId = `a-${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: now,
      model,
      sources: [],
      thought: "",
    };

    let targetThreadId = activeId;
    let updatedThreads: ChatThread[];

    if (!activeThread) {
      targetThreadId = `t-${Date.now()}`;
      const newThread: ChatThread = {
        id: targetThreadId,
        title: prompt.slice(0, 62),
        role,
        updatedAt: now,
        messages: [userMsg, assistantMsg],
      };
      updatedThreads = [newThread, ...threads];
      setActiveId(targetThreadId);
    } else {
      updatedThreads = threads.map((t) =>
        t.id === activeThread.id
          ? { ...t, updatedAt: now, role, messages: [...t.messages, userMsg, assistantMsg] }
          : t
      );
    }

    onChangeThreads(updatedThreads);
    setStreaming(true);

    const historyPayload = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let accumulatedText = "";
    let accumulatedThought = "";
    let collectedSources: CitationSource[] = [];

    const updateAssistant = () => {
      onChangeThreads(
        updatedThreads.map((t) => {
          if (t.id !== targetThreadId) return t;
          return {
            ...t,
            updatedAt: new Date().toISOString(),
            messages: t.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: accumulatedText,
                    thought: accumulatedThought || undefined,
                    sources: collectedSources.length > 0 ? collectedSources : undefined,
                  }
                : m
            ),
          };
        })
      );
    };

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyPayload,
          role,
          model,
          useSearch: useSearch && model !== "gemini-3.5-flash-lite",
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

          if (eventType === "delta" && payload.text) {
            accumulatedText += payload.text;
            updateAssistant();
          } else if (eventType === "thought" && payload.text) {
            accumulatedThought += payload.text;
            updateAssistant();
          } else if (eventType === "sources" && Array.isArray(payload.sources)) {
            collectedSources = payload.sources;
            updateAssistant();
          } else if (eventType === "error") {
            throw new Error(payload.message || "Error al generar la respuesta.");
          }
        }
      }

      if (!accumulatedText.trim()) {
        throw new Error("No se recibió texto de respuesta del modelo.");
      }
    } catch (err: any) {
      const msg = err?.message || "No se pudo completar la consulta.";
      setError(msg);
      if (!accumulatedText.trim()) {
        // Remove empty assistant placeholder
        onChangeThreads(
          updatedThreads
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

  return (
    <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-110px)] min-h-[600px]">
      {/* Thread History Panel */}
      <aside className="lg:col-span-3 bg-white border border-[#E5E7EB] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#111827] whitespace-nowrap">Conversaciones</h2>
          <button
            type="button"
            onClick={createNewThread}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#162B4D] hover:bg-[#EEF2F7] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nueva
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB]">
          {threads.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280] leading-relaxed">
              Las consultas jurídicas que realices quedarán archivadas aquí automáticamente.
            </p>
          ) : (
            threads.map((t) => (
              <div
                key={t.id}
                className={`group flex items-center justify-between gap-2 px-4 py-3 cursor-pointer transition-colors ${
                  t.id === activeId ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                }`}
                onClick={() => {
                  setActiveId(t.id);
                  setRole(t.role || "general");
                  setError("");
                }}
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827] truncate">{t.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                    {formatShortDate(t.updatedAt)} · {t.messages.length} msgs
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteThread(t.id);
                  }}
                  title="Eliminar conversación"
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-60 group-hover:opacity-100 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="lg:col-span-9 bg-white border border-[#E5E7EB] flex flex-col overflow-hidden">
        {/* Controls Toolbar */}
        <div className="px-5 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 bg-[#FAFBFC]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[#4B5563]">
              <span className="whitespace-nowrap">Especialidad</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-2.5 py-1.5 text-xs font-medium text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              >
                {LEGAL_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#4B5563]">
              <span className="whitespace-nowrap">Modo</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="border border-[#D1D5DB] bg-white rounded-md px-2.5 py-1.5 text-xs font-medium text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              >
                {MODEL_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={() => setUseSearch((v) => !v)}
            disabled={model === "gemini-3.5-flash-lite"}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              useSearch && model !== "gemini-3.5-flash-lite"
                ? "bg-[#162B4D] text-white border-[#162B4D]"
                : "bg-white text-[#4B5563] border-[#D1D5DB] hover:bg-[#F3F4F6]"
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Búsqueda web {useSearch && model !== "gemini-3.5-flash-lite" ? "activa" : "inactiva"}
          </button>
        </div>

        {/* Scrollable Message Thread */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8 space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-semibold text-[#111827]">
                  Consultor Jurídico Paraguayo
                </h2>
                <p className="text-sm text-[#4B5563] leading-relaxed">
                  Formula una consulta sobre legislación, jurisprudencia, contratos, plazos
                  procesales o cumplimiento normativo en Paraguay. Activa la búsqueda web para
                  contrastar normativa reciente en fuentes oficiales.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTED_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleSend(q)}
                    className="text-left p-4 border border-[#E5E7EB] hover:border-[#162B4D] bg-[#FAFBFC] hover:bg-white transition-colors text-xs text-[#1F2937] leading-relaxed cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                {msg.role === "user" ? (
                  <div className="max-w-2xl bg-[#162B4D] text-white px-4 py-3 text-sm leading-relaxed rounded-md">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-3xl space-y-3 border-b border-[#E5E7EB] pb-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6B7280]">
                      <span>
                        Lex IA Paraguay
                        {msg.model ? ` · ${msg.model}` : ""}
                      </span>
                      {msg.content && (
                        <div className="flex items-center gap-3">
                          {onSendToDraft && (
                            <button
                              type="button"
                              onClick={() => onSendToDraft(msg.content, "Dictamen desde consulta")}
                              className="hover:text-[#162B4D] transition-colors cursor-pointer"
                            >
                              Pasar a Redactor
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 hover:text-[#162B4D] transition-colors cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copiar
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {msg.thought && (
                      <details className="text-xs text-[#4B5563] bg-[#F9FAFB] border border-[#E5E7EB] p-3 rounded-md">
                        <summary className="cursor-pointer font-medium text-[#162B4D]">
                          Ver razonamiento jurídico
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap leading-relaxed">{msg.thought}</p>
                      </details>
                    )}

                    {msg.content ? (
                      <MarkdownContent content={msg.content} />
                    ) : (
                      <p className="text-sm text-[#6B7280]">Analizando fundamentos legales...</p>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <p className="text-xs font-medium text-[#4B5563]">Fuentes consultadas</p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {msg.sources.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#162B4D] underline underline-offset-2 hover:text-[#9E1B32]"
                            >
                              <span className="truncate max-w-[260px]">
                                {src.title || src.url.replace(/^https?:\/\//, "")}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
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

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-4 border-t border-[#E5E7EB] bg-[#FAFBFC] flex items-end gap-3"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            rows={2}
            placeholder="Describe tu consulta jurídica, caso o norma paraguaya (Enter para enviar)..."
            className="flex-1 resize-none border border-[#D1D5DB] bg-white rounded-md px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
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
    </div>
  );
}
