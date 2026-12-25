import express from "express";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import multer from "multer";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import dotenv from "dotenv";
import { WebSocketServer, WebSocket } from "ws";
import { Modality, type LiveServerMessage } from "@google/genai";
import {
  ai,
  liveAi,
  cosineSimilarity,
  extractFullOutputText,
  extractSources,
  extractThoughtSummaries,
  formatGeminiError,
  isValidModelId,
} from "./server/gemini.ts";
import { PARAGUAY_LEGAL_CORPUS } from "./server/legalCorpus.ts";

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const app = express();
app.use(express.json({ limit: "15mb" }));

// In-memory upload handler (no disk path traversal risk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

// Cache embeddings for base statutory corpus
let corpusEmbeddingCache: Array<{ id: string; vector: number[] }> | null = null;

async function getCorpusEmbeddings(): Promise<Array<{ id: string; vector: number[] }>> {
  if (corpusEmbeddingCache && corpusEmbeddingCache.length === PARAGUAY_LEGAL_CORPUS.length) {
    return corpusEmbeddingCache;
  }
  const contents = PARAGUAY_LEGAL_CORPUS.map(
    (item) => `${item.citation}. ${item.title}. Área: ${item.area}. ${item.summary}`
  );
  const result = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents,
  });
  const embeddings = result.embeddings ?? [];
  corpusEmbeddingCache = PARAGUAY_LEGAL_CORPUS.map((item, idx) => ({
    id: item.id,
    vector: Array.from(embeddings[idx]?.values ?? []),
  }));
  return corpusEmbeddingCache;
}

function buildRoleInstruction(role: string): string {
  const base =
    "Eres Lex IA Paraguay, un asistente LegalTech senior especializado exclusivamente en el ordenamiento jurídico de la República del Paraguay. " +
    "Responde siempre en español jurídico claro, estructurado y preciso. " +
    "Cita fundamentos legales aplicables (Constitución Nacional de 1992, códigos y leyes vigentes con número y artículo exacto cuando corresponda, jurisprudencia de la CSJ o normativa DNIT/DNCP/SEDECO/BCP/MTESS según la materia). " +
    "Cuando no tengas certeza sobre un número de artículo o modificación reciente, indícalo con honestidad y sugiere verificarlo en la BACN o Gaceta Oficial. " +
    "Incluye al final una breve nota indicando que el análisis tiene carácter orientativo y no sustituye el patrocinio de un abogado matriculado.";

  const roleMap: Record<string, string> = {
    general:
      base + " Enfoque integral: derecho civil, constitucional, laboral, penal, tributario y administrativo paraguayo.",
    constitucional:
      base + " Especialidad prioritaria: Derecho Constitucional, garantías (amparo, hábeas corpus, hábeas data), acciones de inconstitucionalidad ante la Sala Constitucional de la CSJ.",
    civil:
      base + " Especialidad prioritaria: Derecho Civil y Comercial (Código Civil Ley N° 1183/85, obligaciones, contratos, sucesiones, derechos reales, responsabilidad civil y CPC Ley N° 1337/88).",
    laboral:
      base + " Especialidad prioritaria: Derecho Laboral y Seguridad Social (Código del Trabajo Ley N° 213/93, Código Procesal del Trabajo, IPS, liquidaciones, estabilidad laboral y MTESS).",
    penal:
      base + " Especialidad prioritaria: Derecho Penal y Procesal Penal (Código Penal Ley N° 1160/97 y sus reformas, CPP Ley N° 1286/98, garantías procesales, medidas cautelares y salidas alternativas).",
    tributario:
      base + " Especialidad prioritaria: Derecho Tributario, Societario y Corporativo (Ley N° 6380/19, DNIT, IRE/IDU/IVA/IRP, EAS Ley N° 6446/19, S.A., S.R.L., beneficiario final y compliance).",
    administrativo:
      base + " Especialidad prioritaria: Derecho Administrativo y Contrataciones Públicas (Ley N° 7021/22, DNCP, pliegos, protestas, sumarios administrativos y contencioso-administrativo).",
  };
  return roleMap[role] ?? roleMap.general;
}

async function extractTextFromOfficeFile(
  buffer: Buffer,
  ext: string,
  mimeType: string
): Promise<string> {
  if (ext === ".txt" || ext === ".csv" || mimeType.startsWith("text/")) {
    return buffer.toString("utf-8").slice(0, 60000);
  }
  if (ext === ".docx") {
    const res = await mammoth.extractRawText({ buffer });
    return (res.value || "").slice(0, 60000);
  }
  if (ext === ".xlsx") {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const parts: string[] = [];
    for (const sheetName of workbook.SheetNames.slice(0, 10)) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      parts.push(`--- Hoja: ${sheetName} ---\n${csv}`);
    }
    return parts.join("\n\n").slice(0, 60000);
  }
  if (ext === ".pptx") {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/\d+/)?.[0] ?? 0);
        const nb = Number(b.match(/\d+/)?.[0] ?? 0);
        return na - nb;
      });
    const slideTexts: string[] = [];
    for (const fileName of slideFiles.slice(0, 60)) {
      const xml = await zip.files[fileName].async("string");
      const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) ?? [];
      const text = matches
        .map((tag) =>
          tag
            .replace(/<[^>]+>/g, "")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
        )
        .join(" ")
        .trim();
      if (text) {
        const num = fileName.match(/\d+/)?.[0] ?? "";
        slideTexts.push(`Diapositiva ${num}: ${text}`);
      }
    }
    return slideTexts.join("\n\n").slice(0, 60000);
  }
  return "";
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// 1. Multi-turn streaming legal chatbot
app.post("/api/chat", async (req, res) => {
  const {
    messages,
    role = "general",
    model = "gemini-helium",
    useSearch = false,
  } = req.body ?? {};

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "Se requiere al menos un mensaje." });
    return;
  }

  const chosenModel = isValidModelId(model) ? model : "gemini-helium";
  const systemInstruction = buildRoleInstruction(String(role));

  // Build stateless multi-turn input steps
  const inputSteps = messages
    .slice(-16)
    .filter((m: any) => m && typeof m.content === "string" && m.content.trim().length > 0)
    .map((m: any) => {
      const roleType = m.role === "assistant" ? "model_output" : "user_input";
      return {
        type: roleType,
        content: [{ type: "text", text: m.content.trim() }],
      };
    });

  if (inputSteps.length === 0) {
    res.status(400).json({ error: "El contenido de los mensajes está vacío." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const requestPayload: any = {
      model: chosenModel,
      input: inputSteps,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    };

    if (useSearch && chosenModel !== "gemini-3.5-flash-lite") {
      requestPayload.tools = [{ type: "google_search" }];
    }

    if (chosenModel === "gemini-4-carbon") {
      requestPayload.generation_config = { thinking_level: "high" };
    } else if (chosenModel === "gemini-3.5-flash-lite") {
      requestPayload.generation_config = { thinking_level: "minimal" };
    }

    const stream = await ai.interactions.create(requestPayload);
    const sourcesSeen = new Set<string>();
    const sources: Array<{ url: string; title?: string }> = [];

    for await (const event of stream as any) {
      if (event?.event_type === "step.delta") {
        if (event.delta?.type === "text" && event.delta.text) {
          sendEvent("delta", { text: event.delta.text });
        } else if (event.delta?.type === "thought" && event.delta.text) {
          sendEvent("thought", { text: event.delta.text });
        }
      } else if (event?.event_type === "step.stop" && event.step?.type === "model_output") {
        for (const block of event.step.content ?? []) {
          if (block?.type === "text" && Array.isArray(block.annotations)) {
            for (const ann of block.annotations) {
              if (ann?.type === "url_citation" && ann.url && !sourcesSeen.has(ann.url)) {
                sourcesSeen.add(ann.url);
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      } else if (event?.event_type === "interaction.completed" && event.interaction) {
        for (const src of extractSources(event.interaction)) {
          if (!sourcesSeen.has(src.url)) {
            sourcesSeen.add(src.url);
            sources.push(src);
          }
        }
      }
    }

    if (sources.length > 0) {
      sendEvent("sources", { sources });
    }
    sendEvent("done", { model: chosenModel });
    res.end();
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent("error", { message: formatted.message, code: formatted.code });
    res.end();
  }
});

// 2. Low-latency quick assistant (gemini-3.5-flash-lite)
app.post("/api/quick", async (req, res) => {
  const { prompt, context = "" } = req.body ?? {};
  if (typeof prompt !== "string" || !prompt.trim()) {
    res.status(400).json({ error: "Escribe una consulta rápida." });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: context ? `Contexto:\n${context}\n\nConsulta:\n${prompt.trim()}` : prompt.trim(),
      system_instruction:
        "Eres un asistente jurídico rápido especializado en derecho paraguayo. Responde en español conciso, directo y preciso, citando artículos relevantes cuando corresponda.",
      generation_config: { thinking_level: "minimal" },
      store: false,
    });
    res.json({
      text: extractFullOutputText(interaction),
      model: "gemini-3.5-flash-lite",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 3. Document & file analysis (PDF, DOCX, XLSX, PPTX, TXT/CSV)
app.post("/api/documents/analyze", upload.single("file"), async (req, res) => {
  const file = req.file;
  const customPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";

  if (!file) {
    res.status(400).json({ error: "Adjunta un archivo PDF, DOCX, XLSX, PPTX o TXT." });
    return;
  }

  const ext = path.extname(file.originalname || "").toLowerCase();
  const allowedExts = new Set([".pdf", ".docx", ".xlsx", ".pptx", ".txt", ".csv"]);
  if (!allowedExts.has(ext)) {
    res.status(400).json({
      error: "Formato no compatible. Sube archivos .pdf, .docx, .xlsx, .pptx, .txt o .csv.",
    });
    return;
  }

  const mimeMap: Record<string, string> = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain",
    ".csv": "text/csv",
  };
  const standardMime = mimeMap[ext] || file.mimetype || "application/octet-stream";

  try {
    let extractedText = "";
    const inputBlocks: any[] = [];

    if (ext === ".pdf") {
      // Pass PDF natively via inlineData with standard MIME type
      inputBlocks.push({
        type: "document",
        mime_type: "application/pdf",
        data: file.buffer.toString("base64"),
      });
    } else {
      // Parse Office / text files reliably server-side to guarantee clean extraction across all MIME types
      extractedText = await extractTextFromOfficeFile(file.buffer, ext, standardMime);
      if (!extractedText.trim()) {
        res.status(400).json({
          error:
            "No se pudo extraer texto legible del archivo. Verifica que no esté protegido con contraseña o vacío.",
        });
        return;
      }
      inputBlocks.push({
        type: "text",
        text: `Archivo adjunto: ${file.originalname} (MIME: ${standardMime})\n\nContenido extraído:\n${extractedText}`,
      });
    }

    const analysisInstruction =
      `Analiza rigurosamente este documento bajo el derecho paraguayo.\n` +
      (customPrompt ? `Enfoque solicitado por el usuario: ${customPrompt}\n` : "") +
      `Extrae toda la información clave en el formato JSON solicitado. No inventes datos que no figuren en el documento; si un campo no aparece, deja un arreglo vacío o indica "No especificado en el documento".`;

    inputBlocks.push({ type: "text", text: analysisInstruction });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: inputBlocks,
      system_instruction:
        "Eres un abogado paraguayo senior especialista en auditoría contractual, revisión de expedientes judiciales y compliance normativo. Responde exclusivamente en español.",
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            titulo: { type: "string", description: "Título descriptivo del documento" },
            tipoDocumento: {
              type: "string",
              description: "Tipo jurídico (ej. Contrato de locación, Demanda civil, Dictamen, Planilla laboral, etc.)",
            },
            resumenEjecutivo: {
              type: "string",
              description: "Resumen ejecutivo claro y completo en 2 a 4 párrafos cortos",
            },
            partes: {
              type: "array",
              items: { type: "string" },
              description: "Partes, personas físicas o jurídicas, juzgados u organismos mencionados",
            },
            fechasClave: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  fecha: { type: "string" },
                  descripcion: { type: "string" },
                },
                required: ["fecha", "descripcion"],
              },
            },
            montosYPlazos: {
              type: "array",
              items: { type: "string" },
              description: "Montos en guaraníes/dólares, penalidades, tasas o plazos relevantes",
            },
            riesgosDetectados: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  nivel: { type: "string", description: "Alto, Medio o Bajo" },
                  clausula: { type: "string" },
                  detalle: { type: "string" },
                },
                required: ["nivel", "clausula", "detalle"],
              },
            },
            normasAplicables: {
              type: "array",
              items: { type: "string" },
              description: "Leyes, códigos y artículos del derecho paraguayo citados o aplicables",
            },
            recomendaciones: {
              type: "array",
              items: { type: "string" },
              description: "Pasos concretos recomendados al abogado o cliente",
            },
          },
          required: [
            "titulo",
            "tipoDocumento",
            "resumenEjecutivo",
            "partes",
            "fechasClave",
            "montosYPlazos",
            "riesgosDetectados",
            "normasAplicables",
            "recomendaciones",
          ],
        },
      },
    });

    const jsonText = (interaction.output_text || extractFullOutputText(interaction)).trim();
    let analysis: any;
    try {
      analysis = JSON.parse(jsonText);
    } catch {
      res.status(502).json({ error: "No se pudo estructurar la respuesta del análisis." });
      return;
    }

    res.json({
      fileName: file.originalname,
      mimeType: standardMime,
      sizeBytes: file.size,
      analysis,
      extractedTextPreview: extractedText ? extractedText.slice(0, 12000) : "",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// Follow-up grounded question about an uploaded document
app.post("/api/documents/ask", upload.single("file"), async (req, res) => {
  const file = req.file;
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  const contextText = typeof req.body?.contextText === "string" ? req.body.contextText.trim() : "";

  if (!question) {
    res.status(400).json({ error: "Escribe una pregunta sobre el documento." });
    return;
  }

  try {
    const inputBlocks: any[] = [];
    if (file) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      if (ext === ".pdf") {
        inputBlocks.push({
          type: "document",
          mime_type: "application/pdf",
          data: file.buffer.toString("base64"),
        });
      } else {
        const text = await extractTextFromOfficeFile(file.buffer, ext, file.mimetype);
        inputBlocks.push({
          type: "text",
          text: `Contenido del documento (${file.originalname}):\n${text}`,
        });
      }
    } else if (contextText) {
      inputBlocks.push({
        type: "text",
        text: `Contexto del documento analizado:\n${contextText}`,
      });
    } else {
      res.status(400).json({ error: "No hay un documento cargado para responder." });
      return;
    }

    inputBlocks.push({
      type: "text",
      text: `Responde de forma fundamentada y estrictamente basada en el documento adjunto. Si la respuesta no surge del documento, acláralo.\n\nPregunta: ${question}`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: inputBlocks,
      system_instruction:
        "Eres un analista jurídico paraguayo. Responde en español claro citando cláusulas, párrafos o páginas cuando estén visibles.",
      store: false,
    });

    res.json({ answer: extractFullOutputText(interaction) });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 4. Legal document drafting
app.post("/api/drafts/generate", async (req, res) => {
  const {
    docType = "contrato_alquiler",
    title = "",
    city = "Asunción",
    parties = "",
    facts = "",
    terms = "",
    fastMode = false,
  } = req.body ?? {};

  if (!parties.trim() && !facts.trim() && !terms.trim()) {
    res.status(400).json({
      error: "Completa al menos los datos de las partes, hechos o cláusulas principales.",
    });
    return;
  }

  const prompt = [
    `Redacta un borrador formal completo conforme a la práctica forense y notarial de la República del Paraguay.`,
    `Tipo de documento: ${docType}`,
    title ? `Título / Carátula: ${title}` : "",
    `Lugar: ${city}, Paraguay`,
    parties ? `Partes intervinientes:\n${parties}` : "",
    facts ? `Hechos / Antecedentes:\n${facts}` : "",
    terms ? `Condiciones / Petitorio / Cláusulas solicitadas:\n${terms}` : "",
    `Incluye: encabezamiento formal paraguayo, comparecencia o personería, exposición clara de cláusulas o hechos numerados, fundamentación en derecho paraguayo (leyes y artículos vigentes), petitorio o estipulaciones finales, jurisdicción de los tribunales de ${city} (o la que corresponda), y espacios de firma en formato limpio Markdown.`,
    `Utiliza marcadores claros como [COMPLETAR: ...] solo para datos faltantes como número de C.I., RUC, matrícula CSJ o cuenta bancaria.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const chosenModel = fastMode ? "gemini-3.5-flash-lite" : "gemini-helium";
    const interaction = await ai.interactions.create({
      model: chosenModel,
      input: prompt,
      system_instruction:
        "Eres un abogado y escribano público redactor en Paraguay. Producirás documentos jurídicos formales, listos para revisión profesional, respetando la terminología judicial paraguaya (Excmo., S.S., C.I. N°, RUC, etc.).",
      generation_config: fastMode ? { thinking_level: "minimal" } : undefined,
      store: false,
    });

    res.json({
      draft: extractFullOutputText(interaction),
      model: chosenModel,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 5A. Web-grounded legal research (gemini-helium + google_search)
app.post("/api/research/web", async (req, res) => {
  const { query, focus = "legislacion" } = req.body ?? {};
  if (typeof query !== "string" || !query.trim()) {
    res.status(400).json({ error: "Escribe el tema o norma a investigar." });
    return;
  }

  const focusInstructions: Record<string, string> = {
    legislacion: "Prioriza leyes vigentes, decretos reglamentarios y proyectos legislativos en Paraguay (bacn.gov.py, silpy.congreso.gov.py, gacetaoficial.gov.py).",
    jurisprudencia: "Prioriza acordadas, resoluciones y fallos de la Corte Suprema de Justicia (csj.gov.py) y tribunales de apelación del Paraguay.",
    tributario: "Prioriza resoluciones generales, consultas vinculantes y normativa de la DNIT (dnit.gov.py) y Ley 6380/19.",
    general: "Consulta fuentes oficiales paraguayas (BACN, CSJ, Gaceta Oficial, DNIT, DNCP, MTESS, BCP, SEDECO) y doctrina relevante.",
  };

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input:
        `Realiza una investigación jurídica exhaustiva y actualizada sobre el siguiente tema en Paraguay:\n\n"${query.trim()}"\n\n` +
        `${focusInstructions[focus] ?? focusInstructions.general}\n\n` +
        `Estructura el informe en:\n` +
        `1. Resumen Ejecutivo\n` +
        `2. Marco Normativo Aplicable (cita leyes, decretos y artículos exactos)\n` +
        `3. Criterios Jurisprudenciales / Administrativos Recientes\n` +
        `4. Implicancias Prácticas y Recomendaciones\n` +
        `5. Puntos a Verificar en Fuentes Oficiales`,
      system_instruction:
        "Eres un investigador jurídico paraguayo de alto nivel. Usa búsqueda web para contrastar vigencia y cita con exactitud las fuentes oficiales encontradas.",
      tools: [{ type: "google_search" }],
      store: false,
    });

    res.json({
      report: extractFullOutputText(interaction),
      sources: extractSources(interaction),
      thoughts: extractThoughtSummaries(interaction),
      model: "gemini-helium",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 5B. Autonomous Deep Research Agent (deep-research-preview-04-2026)
app.post("/api/research/deep", async (req, res) => {
  const { prompt, collaborativePlanning = false, previousInteractionId, approvePlan = false } =
    req.body ?? {};

  if (typeof prompt !== "string" || !prompt.trim()) {
    res.status(400).json({ error: "Escribe el tema de investigación profunda." });
    return;
  }

  try {
    const payload: any = {
      agent: "deep-research-preview-04-2026",
      input: approvePlan
        ? `El plan es correcto. Ejecuta la investigación exhaustiva en fuentes oficiales de Paraguay y entrega el informe final con citas.`
        : `${prompt.trim()}\n\nEnfoque obligatorio: Derecho de la República del Paraguay, citando fuentes oficiales (BACN, CSJ, Gaceta Oficial, DNIT, DNCP, MTESS). Estructura con Resumen Ejecutivo, Marco Legal, Jurisprudencia y Conclusiones.`,
      background: true,
      agent_config: {
        type: "deep-research",
        thinking_summaries: "auto",
        collaborative_planning: Boolean(collaborativePlanning && !approvePlan),
      },
    };
    if (previousInteractionId && typeof previousInteractionId === "string") {
      payload.previous_interaction_id = previousInteractionId;
    }

    const interaction = await ai.interactions.create(payload);
    res.json({
      interactionId: interaction.id,
      status: interaction.status,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

app.get("/api/research/deep/:id", async (req, res) => {
  const id = req.params.id;
  if (!id || !/^[a-zA-Z0-9_-]{4,160}$/.test(id)) {
    res.status(400).json({ error: "ID de investigación inválido." });
    return;
  }

  try {
    const interaction: any = await ai.interactions.get(id);
    const thoughts = extractThoughtSummaries(interaction);
    const searchQueries: string[] = [];
    for (const step of interaction.steps ?? []) {
      if (step?.type === "google_search_call" && Array.isArray(step.arguments?.queries)) {
        for (const q of step.arguments.queries) {
          if (typeof q === "string") searchQueries.push(q);
        }
      }
    }

    res.json({
      id: interaction.id,
      status: interaction.status,
      report: extractFullOutputText(interaction),
      thoughts,
      searchQueries: searchQueries.slice(-12),
      sources: extractSources(interaction),
      error: interaction.error ? String(interaction.error) : undefined,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 6. Smart semantic & multimodal search (gemini-embedding-2)
app.post("/api/search/semantic", upload.single("media"), async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  const mediaFile = req.file;
  let customDocs: Array<{
    id: string;
    title: string;
    area?: string;
    citation?: string;
    summary: string;
  }> = [];

  if (typeof req.body?.customDocs === "string" && req.body.customDocs.trim()) {
    try {
      const parsed = JSON.parse(req.body.customDocs);
      if (Array.isArray(parsed)) {
        customDocs = parsed
          .filter((d) => d && typeof d.title === "string" && typeof d.summary === "string")
          .slice(0, 30);
      }
    } catch {
      // Ignore malformed custom docs payload
    }
  }

  if (!query && !mediaFile) {
    res.status(400).json({ error: "Escribe una consulta o adjunta una imagen/audio para buscar." });
    return;
  }

  try {
    const queryContents: any[] = [];
    if (query) {
      queryContents.push(query);
    }
    if (mediaFile) {
      const mime = mediaFile.mimetype || "image/png";
      if (
        !mime.startsWith("image/") &&
        !mime.startsWith("audio/") &&
        !mime.startsWith("video/")
      ) {
        res.status(400).json({
          error: "El archivo multimodal debe ser una imagen, audio o video corto.",
        });
        return;
      }
      queryContents.push({
        inlineData: {
          data: mediaFile.buffer.toString("base64"),
          mimeType: mime,
        },
      });
    }

    const [queryRes, corpusVectors] = await Promise.all([
      ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: queryContents,
      }),
      getCorpusEmbeddings(),
    ]);

    const qVectors = queryRes.embeddings ?? [];
    if (qVectors.length === 0 || !qVectors[0]?.values) {
      res.status(502).json({ error: "No se pudo generar el vector de búsqueda." });
      return;
    }

    // If both text and media were supplied, average their embedding vectors
    const dim = qVectors[0].values.length;
    const queryVec = new Array<number>(dim).fill(0);
    for (const emb of qVectors) {
      const vals = emb.values ?? [];
      for (let i = 0; i < dim; i++) {
        queryVec[i] += (vals[i] ?? 0) / qVectors.length;
      }
    }

    const corpusResults = PARAGUAY_LEGAL_CORPUS.map((item, idx) => {
      const vec = corpusVectors[idx]?.vector ?? [];
      const score = cosineSimilarity(queryVec, vec);
      return {
        ...item,
        isCustom: false,
        score,
      };
    });

    let customResults: Array<any> = [];
    if (customDocs.length > 0) {
      const customEmbRes = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: customDocs.map((d) => `${d.title}. ${d.citation ?? ""}. ${d.summary}`),
      });
      const customEmbeddings = customEmbRes.embeddings ?? [];
      customResults = customDocs.map((doc, idx) => {
        const vec = Array.from(customEmbeddings[idx]?.values ?? []);
        return {
          id: doc.id || `custom-${idx}`,
          title: doc.title,
          citation: doc.citation || "Documento propio",
          area: doc.area || "Expediente",
          year: new Date().getFullYear().toString(),
          summary: doc.summary,
          sourceLabel: "Tu biblioteca",
          sourceUrl: "",
          isCustom: true,
          score: cosineSimilarity(queryVec, vec),
        };
      });
    }

    const ranked = [...corpusResults, ...customResults]
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);

    res.json({
      model: "gemini-embedding-2",
      dimensions: dim,
      results: ranked,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// 7. High-quality legal image & diagram generation (gemini-nano-banana-3)
app.post("/api/images/generate", async (req, res) => {
  const { prompt, imageSize = "1K", aspectRatio = "16:9" } = req.body ?? {};
  if (typeof prompt !== "string" || !prompt.trim()) {
    res.status(400).json({ error: "Describe el diagrama o imagen legal que deseas generar." });
    return;
  }

  const allowedSizes = new Set(["1K", "2K", "4K"]);
  const allowedRatios = new Set(["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"]);
  const safeSize = allowedSizes.has(imageSize) ? imageSize : "1K";
  const safeRatio = allowedRatios.has(aspectRatio) ? aspectRatio : "16:9";

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-nano-banana-3",
      input:
        `${prompt.trim()}\n` +
        `Estilo visual: editorial jurídico profesional, paleta limpia azul marino profundo (#162B4D), piedra clara (#F6F7F9) y acento borgoña discreto (#9E1B32), tipografía legible y composición ordenada.`,
      response_format: {
        type: "image",
        aspect_ratio: safeRatio,
        image_size: safeSize,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: "No se devolvió ninguna imagen para este prompt. Intenta reformular la descripción.",
      });
      return;
    }

    res.json({
      imageUrl: `data:${img.mime_type || "image/png"};base64,${img.data}`,
      imageSize: safeSize,
      aspectRatio: safeRatio,
      model: "gemini-nano-banana-3",
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// Corpus metadata listing for UI preview
app.get("/api/corpus", (_req, res) => {
  res.json({ items: PARAGUAY_LEGAL_CORPUS });
});

// Create HTTP server & attach WebSocket bridges for Live API
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
  if (url.pathname === "/ws/live" || url.pathname === "/ws/translate") {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request, url);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", async (clientWs: WebSocket, _req: http.IncomingMessage, url: URL) => {
  const isTranslate = url.pathname === "/ws/translate";
  const safeSend = (payload: unknown) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  let session: any = null;
  let closed = false;

  try {
    if (isTranslate) {
      const targetLanguageCode = (url.searchParams.get("target") || "es").slice(0, 12);
      const voiceName = (url.searchParams.get("voice") || "").slice(0, 40);

      const config: any = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode,
          echoTargetLanguage: false,
        },
      };
      if (voiceName && voiceName !== "mirror") {
        config.speechConfig = {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        };
      }

      session = await liveAi.live.connect({
        model: "gemini-4-live-translate",
        config,
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ outputTranscript: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ interrupted: true });
            }
          },
          onerror: (err: any) => {
            safeSend({ error: formatGeminiError(err).message });
          },
          onclose: () => {
            if (!closed) {
              safeSend({ status: "closed" });
            }
          },
        },
      });
      safeSend({ status: "ready", mode: "translate", targetLanguageCode });
    } else {
      const voiceName = (url.searchParams.get("voice") || "Zephyr").slice(0, 40);
      session = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          systemInstruction:
            "Eres Lex IA Paraguay, un consultor jurídico conversacional experto en derecho paraguayo. " +
            "Habla en español natural, calmado y profesional, con respuestas claras y concisas ideales para una conversación por voz. " +
            "Cita leyes y códigos paraguayos relevantes (Constitución Nacional, Código Civil, Laboral, Penal, Procesal Civil) cuando sea útil.",
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ outputTranscript: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ audio: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ interrupted: true });
            }
          },
          onerror: (err: any) => {
            safeSend({ error: formatGeminiError(err).message });
          },
          onclose: () => {
            if (!closed) {
              safeSend({ status: "closed" });
            }
          },
        },
      });
      safeSend({ status: "ready", mode: "live", voiceName });
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    safeSend({ error: formatted.message, code: formatted.code });
    clientWs.close();
    return;
  }

  clientWs.on("message", (raw) => {
    if (!session) return;
    try {
      const msg = JSON.parse(raw.toString());
      if (typeof msg.audio === "string" && msg.audio.length > 0) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
        });
      }
    } catch {
      // Ignore malformed audio frame messages
    }
  });

  clientWs.on("close", () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // Ignore close errors
    }
  });
});

// Mount Vite middleware in dev or serve built SPA in production
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Lex IA Paraguay server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
