import { useEffect, useRef, useState } from "react";
import { Languages, Mic, MicOff, Save, Trash2, Volume2 } from "lucide-react";
import type { SavedVoiceSession, VoiceTranscriptLine } from "../types.ts";
import { buildWsEndpoint, getApiActiveOrgId, getFreshIdToken } from "../utils/api.ts";
import { float32ToPcm16Base64, PcmPlayer } from "../utils/audio.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";

interface VoiceLiveViewProps {
  sessions: SavedVoiceSession[];
  onPersistSession?: (session: SavedVoiceSession) => void;
  onDeleteSession?: (id: string) => void;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  orgId?: string;
}

const TARGET_LANGUAGES = [
  { code: "es", label: "Español (Paraguay)" },
  { code: "gn", label: "Guaraní" },
  { code: "pt", label: "Portugués (MERCOSUR)" },
  { code: "en", label: "Inglés" },
  { code: "de", label: "Alemán" },
  { code: "fr", label: "Francés" },
];

const PRESET_VOICES = [
  { id: "Zephyr", label: "Zephyr (neutral)" },
  { id: "Kore", label: "Kore (clara)" },
  { id: "Charon", label: "Charon (grave)" },
  { id: "Puck", label: "Puck (ágil)" },
];

export function VoiceLiveView({
  sessions,
  onPersistSession,
  onDeleteSession,
  isAuthenticated,
  onRequireSignIn,
  orgId,
}: VoiceLiveViewProps) {
  const [mode, setMode] = useState<"live" | "translate">("live");
  const [targetLang, setTargetLang] = useState("es");
  const [voiceName, setVoiceName] = useState("Zephyr");
  const [translateVoice, setTranslateVoice] = useState("mirror");
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [lines, setLines] = useState<VoiceTranscriptLine[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<SavedVoiceSession | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const connectedRef = useRef(false);

  const cleanup = () => {
    connectedRef.current = false;
    setConnected(false);
    setConnecting(false);
    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      // Ignore
    }
    streamRef.current = null;
    try {
      if (inputCtxRef.current && inputCtxRef.current.state !== "closed") {
        void inputCtxRef.current.close();
      }
    } catch {
      // Ignore
    }
    inputCtxRef.current = null;
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    wsRef.current = null;
    playerRef.current?.dispose();
    playerRef.current = null;
  };

  useEffect(() => {
    return () => cleanup();
  }, []);

  const appendTranscript = (speaker: "user" | "model", text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLines((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && last.text.length < 320) {
        const merged = [...prev];
        merged[merged.length - 1] = {
          ...last,
          text: `${last.text} ${clean}`.replace(/\s+/g, " "),
        };
        return merged;
      }
      return [...prev.slice(-100), { id: `l-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, speaker, text: clean }];
    });
  };

  const startSession = async () => {
    if (connecting || connected) return;
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para iniciar consultas o traducciones por voz.");
      onRequireSignIn?.();
      return;
    }

    setError("");
    setSavedNotice("");
    setConnecting(true);

    try {
      const idToken = await getFreshIdToken(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Tu navegador no admite acceso al micrófono.");
      }

      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = micStream;

      const player = new PcmPlayer();
      player.ensureContext();
      playerRef.current = player;

      const wsUrl = buildWsEndpoint(
        mode === "translate" ? "/ws/translate" : "/ws/live",
        mode === "translate" ? { target: targetLang, voice: translateVoice } : { voice: voiceName }
      );
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      // Authenticate via FIRST JSON frame (never expose ID token in URL query string)
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "auth",
            token: idToken,
            orgId: getApiActiveOrgId() || undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            setError(msg.error);
            cleanup();
            return;
          }
          if (msg.status === "ready") {
            connectedRef.current = true;
            setConnected(true);
            setConnecting(false);
            return;
          }
          if (msg.status === "closed") {
            cleanup();
            return;
          }
          if (msg.interrupted) {
            playerRef.current?.stopAll();
          }
          if (msg.audio) {
            playerRef.current?.enqueue(msg.audio);
          }
          if (msg.inputTranscript) appendTranscript("user", msg.inputTranscript);
          if (msg.outputTranscript) appendTranscript("model", msg.outputTranscript);
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        setError("No se pudo establecer la conexión segura de audio en vivo.");
        cleanup();
      };

      ws.onclose = () => {
        if (connectedRef.current) cleanup();
      };

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(micStream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN || !connectedRef.current) return;
        const base64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
        socket.send(JSON.stringify({ audio: base64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err: any) {
      setError(err?.message || "No se pudo iniciar la sesión de voz.");
      cleanup();
    }
  };

  const handleSaveTranscript = () => {
    if (lines.length === 0 || !onPersistSession) return;
    const now = new Date().toISOString();
    const first = lines[0]?.text?.slice(0, 60) || "Transcripción de voz";
    onPersistSession({
      id: `vs-${Date.now()}`,
      title: `${mode === "translate" ? "Traducción" : "Consulta"}: ${first}`,
      mode,
      targetLanguage: mode === "translate" ? targetLang : "es",
      voiceName: mode === "translate" ? translateVoice : voiceName,
      lines,
      createdAt: now,
      updatedAt: now,
      orgId,
    });
    setSavedNotice("Transcripción guardada en la nube.");
    setTimeout(() => setSavedNotice(""), 3000);
  };

  const transcriptExportText = lines
    .map((l) => `${l.speaker === "user" ? "HABLANTE" : "LEX IA"}: ${l.text}`)
    .join("\n\n");

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">Voz y Traducción en Vivo</h1>
          <p className="text-sm text-[#4B5563]">
            Conexión segura autenticada por token para consultas jurídicas por voz y traducción en
            tiempo real (Español, Guaraní, Portugués, Inglés).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            disabled={connected || connecting}
            onClick={() => {
              setMode("live");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer disabled:opacity-60 ${
              mode === "live" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            Consulta por voz
          </button>
          <button
            type="button"
            disabled={connected || connecting}
            onClick={() => {
              setMode("translate");
              setError("");
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer disabled:opacity-60 ${
              mode === "translate" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            Traductor en vivo
          </button>
        </div>
      </div>

      <section className="bg-white border border-[#E5E7EB] p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            {mode === "live" ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Voz del consultor</label>
                <select
                  value={voiceName}
                  disabled={connected || connecting}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                >
                  {PRESET_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">Idioma de salida</label>
                  <select
                    value={targetLang}
                    disabled={connected || connecting}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                  >
                    {TARGET_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">Timbre de voz</label>
                  <select
                    value={translateVoice}
                    disabled={connected || connecting}
                    onChange={(e) => setTranslateVoice(e.target.value)}
                    className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                  >
                    <option value="mirror">Reflejar voz del hablante</option>
                    {PRESET_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {connected ? (
            <button
              type="button"
              onClick={cleanup}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#9E1B32] rounded-md cursor-pointer"
            >
              <MicOff className="w-4 h-4" />
              Finalizar sesión
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startSession()}
              disabled={connecting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              {connecting ? "Conectando..." : mode === "live" ? "Iniciar conversación" : "Iniciar traducción"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] border-t border-[#E5E7EB] pt-3">
          <span className="inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5" />
            {connected
              ? "Sesión cifrada activa · límite máx. 15 min por sesión"
              : "Usa auriculares para evitar eco entre micrófono y altavoz."}
          </span>
          {lines.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {isAuthenticated && onPersistSession && (
                <button
                  type="button"
                  onClick={handleSaveTranscript}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#162B4D] border border-[#D1D5DB] rounded-md cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  Guardar en nube
                </button>
              )}
              <ExportButtons title="Transcripción Lex IA Paraguay" content={transcriptExportText} />
              <button
                type="button"
                onClick={() => setLines([])}
                className="hover:text-[#162B4D] cursor-pointer"
              >
                Limpiar
              </button>
            </div>
          )}
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
        {savedNotice && (
          <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-2 rounded-md">
            {savedNotice}
          </p>
        )}
      </section>

      <section className="bg-white border border-[#E5E7EB] p-6 min-h-[260px] space-y-4">
        <h2 className="text-sm font-semibold text-[#111827] border-b border-[#E5E7EB] pb-2">
          Transcripción en tiempo real
        </h2>
        {lines.length === 0 ? (
          <p className="text-sm text-[#6B7280] py-10 text-center">
            {connected ? "Habla ahora. La transcripción aparecerá en vivo." : "Inicia la sesión para comenzar."}
          </p>
        ) : (
          <div className="space-y-3">
            {lines.map((line) => (
              <div
                key={line.id}
                className={`p-3.5 rounded-md text-sm ${
                  line.speaker === "user" ? "bg-[#F3F4F6]" : "bg-[#EEF2F7] text-[#162B4D]"
                }`}
              >
                <p className="text-[11px] font-medium text-[#6B7280] mb-1">
                  {line.speaker === "user"
                    ? mode === "translate"
                      ? "Audio original"
                      : "Tú"
                    : mode === "translate"
                    ? "Traducción"
                    : "Lex IA Paraguay"}
                </p>
                <p>{line.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Persisted Transcripts History */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <h2 className="text-sm font-semibold text-[#111827]">
          Transcripciones guardadas ({sessions.length})
        </h2>
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {sessions.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">No hay transcripciones guardadas aún.</p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setMode(s.mode);
                  setLines(s.lines);
                }}
                className="group px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#F9FAFB] cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827] truncate">{s.title}</p>
                  <p className="text-[11px] text-[#6B7280]">
                    {s.mode === "translate" ? `Traducción (${s.targetLanguage})` : "Voz"} ·{" "}
                    {s.lines.length} líneas · {formatShortDate(s.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar transcripción"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(s);
                  }}
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar esta transcripción?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}».`}
        onConfirm={() => {
          if (deleteTarget) onDeleteSession?.(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
