import { GoogleGenAI } from "@google/genai";

// Shared Gemini Interactions & Embeddings client
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated module-scope Live API client (v1beta required for BidiGenerateContent)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export interface CitationSource {
  url: string;
  title?: string;
}

export function extractFullOutputText(interaction: any): string {
  const steps = interaction?.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    return typeof interaction?.output_text === "string" ? interaction.output_text : "";
  }
  let full = "";
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === "text" && typeof block.text === "string") {
          full += block.text;
        }
      }
    }
  }
  return full || (typeof interaction?.output_text === "string" ? interaction.output_text : "");
}

export function extractThoughtSummaries(interaction: any): string[] {
  const summaries: string[] = [];
  const steps = interaction?.steps;
  if (!Array.isArray(steps)) return summaries;
  for (const step of steps) {
    if (step?.type === "thought" && Array.isArray(step.summary)) {
      const text = step.summary
        .filter((c: any) => c?.type === "text" && typeof c.text === "string")
        .map((c: any) => c.text)
        .join("")
        .trim();
      if (text) summaries.push(text);
    }
  }
  return summaries;
}

export function extractSources(interaction: any): CitationSource[] {
  const seen = new Set<string>();
  const sources: CitationSource[] = [];
  const steps = interaction?.steps;
  if (!Array.isArray(steps)) return sources;
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === "text" && Array.isArray(block.annotations)) {
          for (const ann of block.annotations) {
            if (ann?.type === "url_citation" && typeof ann.url === "string") {
              if (!isSafeHttpUrl(ann.url)) continue;
              if (!seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({
                  url: ann.url,
                  title: typeof ann.title === "string" ? ann.title : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatGeminiError(err: any): { status: number; message: string; code: string } {
  const rawMessage = typeof err?.message === "string" ? err.message : String(err ?? "Error desconocido");
  const status = typeof err?.status === "number" ? err.status : 500;
  const upper = rawMessage.toUpperCase();

  if (
    !process.env.GEMINI_API_KEY ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("API KEY NOT VALID") ||
    status === 401
  ) {
    return {
      status: 400,
      code: "API_KEY_INVALID",
      message:
        "No se pudo validar la clave de API. Verifica que esté configurada correctamente en Ajustes > Secrets.",
    };
  }

  if (upper.includes("PERMISSION_DENIED") || status === 403) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "La clave de API actual no tiene permisos para este modelo o función. Selecciona una clave con facturación habilitada en Ajustes > Secrets.",
    };
  }

  if (upper.includes("RESOURCE_EXHAUSTED") || upper.includes("QUOTA") || status === 429) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "Se alcanzó el límite de cuota o este modelo requiere un plan con facturación habilitada. Puedes actualizar tu clave en Ajustes > Secrets o utilizar el modo estándar (gemini-helium).",
    };
  }

  if (upper.includes("NOT_FOUND") || status === 404) {
    return {
      status: 404,
      code: "NOT_FOUND",
      message:
        "El modelo o recurso solicitado no está disponible en este momento para la clave configurada.",
    };
  }

  console.error("[Gemini Upstream Error]", { status, snippet: rawMessage.slice(0, 240) });
  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: "UPSTREAM_ERROR",
    message:
      "Ocurrió un error al procesar la solicitud con el servicio de IA. Intenta nuevamente en unos momentos.",
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function isValidModelId(model: string): boolean {
  const allowed = new Set([
    "gemini-helium",
    "gemini-3.5-flash-lite",
    "gemini-4-carbon",
    "gemini-4-neon",
  ]);
  return allowed.has(model);
}
