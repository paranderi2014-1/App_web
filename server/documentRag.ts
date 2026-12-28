import { ai, cosineSimilarity } from "./gemini.ts";
import {
  MAX_CHUNKS_PER_DOCUMENT,
  MAX_DOCUMENT_CHARS,
  MAX_RETRIEVAL_CANDIDATES,
} from "../shared/documentLimits.ts";

export const DOCUMENT_EMBEDDING_DIMENSIONS = 768;
const CHUNK_SIZE = 5200;
const CHUNK_OVERLAP = 450;

export interface IndexedDocumentChunk {
  id: string;
  chunkIndex: number;
  text: string;
  location: string;
  embedding: number[];
}

function inferLocation(text: string, index: number): string {
  const markers = [
    /(?:p[aá]gina|p[aá]g\.?|page)\s*[:#-]?\s*\d+/i,
    /diapositiva\s*\d+/i,
    /hoja\s*[:#-]?\s*[^\n]{1,60}/i,
  ];
  for (const marker of markers) {
    const match = text.match(marker);
    if (match) return match[0].trim().slice(0, 160);
  }
  const heading = text.split("\n").map((line) => line.trim()).find((line) =>
    line.length >= 5 && line.length <= 140 &&
    (/^[A-ZÁÉÍÓÚÑ0-9 .,:;()/-]{5,}$/.test(line) || /^(?:CAP[IÍ]TULO|SECCI[ÓO]N|ART[IÍ]CULO|CL[AÁ]USULA|T[IÍ]TULO)\b/i.test(line))
  );
  return heading ? heading.slice(0, 160) : "Fragmento " + (index + 1) + "; ubicación exacta no identificada";
}

function splitIntoChunks(rawText: string): Array<{ text: string; location: string }> {
  const text = rawText
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+\n/g, "\n")
    .trim()
    .slice(0, MAX_DOCUMENT_CHARS);
  if (!text) return [];
  const chunks: Array<{ text: string; location: string }> = [];
  let start = 0;
  while (start < text.length && chunks.length < MAX_CHUNKS_PER_DOCUMENT) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = Math.max(
        text.lastIndexOf("\n\n", end),
        text.lastIndexOf(". ", end),
        text.lastIndexOf("; ", end)
      );
      if (boundary > start + Math.floor(CHUNK_SIZE * 0.62)) end = boundary + 1;
    }
    const part = text.slice(start, end).trim();
    if (part) chunks.push({ text: part, location: inferLocation(part, chunks.length) });
    if (end >= text.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

export async function buildDocumentIndex(rawText: string): Promise<IndexedDocumentChunk[]> {
  const parts = splitIntoChunks(rawText);
  if (parts.length === 0) return [];
  const response = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: parts.map((part) => ({ parts: [{ text: `title: none | text: ${part.text}` }] })),
    config: { outputDimensionality: DOCUMENT_EMBEDDING_DIMENSIONS },
  });
  const embeddings = response.embeddings ?? [];
  if (embeddings.length !== parts.length) {
    throw new Error("No se pudieron generar todos los vectores del documento.");
  }
  return parts.map((part, index) => {
    const vector = Array.from(embeddings[index]?.values ?? []);
    if (vector.length !== DOCUMENT_EMBEDDING_DIMENSIONS || vector.some((value) => !Number.isFinite(value))) {
      throw new Error("El servicio de embeddings devolvió un vector documental inválido.");
    }
    return {
      id: "chunk-" + String(index).padStart(4, "0"),
      chunkIndex: index,
      text: part.text,
      location: part.location,
      embedding: vector,
    };
  });
}

export async function retrieveDocumentContext(
  question: string,
  chunks: IndexedDocumentChunk[],
  topK = 8
): Promise<Array<IndexedDocumentChunk & { score: number }>> {
  const usable = chunks
    .filter((chunk) =>
      typeof chunk.text === "string" &&
      chunk.text.length > 0 &&
      Array.isArray(chunk.embedding) &&
      chunk.embedding.length === DOCUMENT_EMBEDDING_DIMENSIONS &&
      chunk.embedding.every(Number.isFinite)
    )
    .slice(0, MAX_RETRIEVAL_CANDIDATES);
  if (usable.length === 0) return [];
  const response = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: `task: question answering | query: ${question.slice(0, 2000)}`,
    config: { outputDimensionality: DOCUMENT_EMBEDDING_DIMENSIONS },
  });
  const queryVector = Array.from(response.embeddings?.[0]?.values ?? []);
  if (queryVector.length !== DOCUMENT_EMBEDDING_DIMENSIONS) {
    throw new Error("No se pudo generar el vector de la consulta documental.");
  }
  return usable
    .map((chunk) => ({ ...chunk, score: cosineSimilarity(queryVector, chunk.embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(topK, 10)));
}
