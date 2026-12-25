import { useEffect, useRef, useState } from "react";
import { Languages, Mic, MicOff, Volume2 } from "lucide-react";
import { float32ToPcm16Base64, PcmPlayer } from "../utils/audio.ts";

interface TranscriptLine {
  id: string;
  speaker: "user" | "model";
  text: string;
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

export function VoiceLiveView() {
  const [mode, setMode] = useState<"live" | "translate">("live");
  const [targetLang, setTargetLang] = useState("es");
  const [voiceName, setVoiceName] = useState("Zephyr");
  const [translateVoice, setTranslateVoice] = useState("mirror");
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [lines, setLines] = useState<TranscriptLine[]>([]);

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
      return [...prev.slice(-30), { id: `${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const startSession = async () => {
    if (connecting || connected) return;
    setError("");
    setConnecting(true);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Tu navegador no admite acceso al micrófono.");
      }

      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = micStream;

      const player = new PcmPlayer();
      player.ensureContext();
      playerRef.current = player;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params =
        mode === "translate"
          ? `target=${encodeURIComponent(targetLang)}&voice=${encodeURIComponent(translateVoice)}`
          : `voice=${encodeURIComponent(voiceName)}`;
      const wsPath = mode === "translate" ? "/ws/translate" : "/ws/live";
      const ws = new WebSocket(`${protocol}//${window.location.host}${wsPath}?${params}`);
      wsRef.current = ws;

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
          if (msg.inputTranscript) {
            appendTranscript("user", msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            appendTranscript("model", msg.outputTranscript);
          }
        } catch {
          // Ignore malformed WS messages
        }
      };

      ws.onerror = () => {
        setError("No se pudo establecer la conexión de audio en vivo.");
        cleanup();
      };

      ws.onclose = () => {
        if (connectedRef.current) {
          cleanup();
        }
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

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">
            Voz y Traducción en Vivo
          </h1>
          <p className="text-sm text-[#4B5563]">
            Conversa directamente con el consultor jurídico o traduce entrevistas, audiencias y
            reuniones binacionales en tiempo real (Español, Guaraní, Portugués, Inglés).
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
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              mode === "live" ? "bg-white text-[#111827]" : "text-[#4B5563] hover:text-[#111827]"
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
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              mode === "translate"
                ? "bg-white text-[#111827]"
                : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            Traductor en vivo
          </button>
        </div>
      </div>

      {/* Control Panel */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            {mode === "live" ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">
                  Voz del consultor (gemini-4-live)
                </label>
                <select
                  value={voiceName}
                  disabled={connected || connecting}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm text-[#111827]"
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
                  <label className="text-xs font-medium text-[#374151]">
                    Idioma de salida (gemini-4-live-translate)
                  </label>
                  <select
                    value={targetLang}
                    disabled={connected || connecting}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm text-[#111827]"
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
                    className="border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm text-[#111827]"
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

          <div className="flex items-center gap-3">
            {connected ? (
              <button
                type="button"
                onClick={cleanup}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#9E1B32] hover:bg-[#801528] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MicOff className="w-4 h-4" />
                Finalizar sesión
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startSession()}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                {connecting ? "Conectando audio..." : mode === "live" ? "Iniciar conversación" : "Iniciar traducción"}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#6B7280] border-t border-[#E5E7EB] pt-3">
          <span className="inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5" />
            {connected
              ? "Sesión activa · micrófono 16 kHz / salida 24 kHz"
              : "Usa auriculares para evitar eco entre el micrófono y el altavoz."}
          </span>
          {lines.length > 0 && (
            <button
              type="button"
              onClick={() => setLines([])}
              className="hover:text-[#162B4D] cursor-pointer"
            >
              Limpiar transcripción
            </button>
          )}
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
      </section>

      {/* Transcript View */}
      <section className="bg-white border border-[#E5E7EB] p-6 min-h-[300px] space-y-4">
        <h2 className="text-sm font-semibold text-[#111827] border-b border-[#E5E7EB] pb-2">
          Transcripción en tiempo real
        </h2>

        {lines.length === 0 ? (
          <p className="text-sm text-[#6B7280] py-10 text-center">
            {connected
              ? "Habla ahora. La transcripción y el audio aparecerán en vivo."
              : mode === "live"
              ? "Inicia la conversación para hablar con Lex IA Paraguay."
              : "Inicia el traductor y habla en cualquier idioma para escucharlo interpretado al instante."}
          </p>
        ) : (
          <div className="space-y-4">
            {lines.map((line) => (
              <div
                key={line.id}
                className={`p-3.5 rounded-md text-sm leading-relaxed ${
                  line.speaker === "user"
                    ? "bg-[#F3F4F6] text-[#111827]"
                    : "bg-[#EEF2F7] text-[#162B4D]"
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
    </div>
  );
}
