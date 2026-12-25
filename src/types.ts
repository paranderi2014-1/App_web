export type AppView =
  | "overview"
  | "chat"
  | "documents"
  | "drafts"
  | "research"
  | "search"
  | "voice"
  | "visuals"
  | "calculators";

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  model?: string;
  sources?: CitationSource[];
  thought?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  role: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface DocumentRisk {
  nivel: string;
  clausula: string;
  detalle: string;
}

export interface DocumentDate {
  fecha: string;
  descripcion: string;
}

export interface DocumentAnalysis {
  titulo: string;
  tipoDocumento: string;
  resumenEjecutivo: string;
  partes: string[];
  fechasClave: DocumentDate[];
  montosYPlazos: string[];
  riesgosDetectados: DocumentRisk[];
  normasAplicables: string[];
  recomendaciones: string[];
}

export interface SavedDocumentRecord {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  analyzedAt: string;
  analysis: DocumentAnalysis;
  extractedTextPreview?: string;
}

export interface SavedDraft {
  id: string;
  title: string;
  docType: string;
  city: string;
  content: string;
  updatedAt: string;
  model?: string;
}

export interface CustomSemanticDoc {
  id: string;
  title: string;
  citation: string;
  area: string;
  summary: string;
}

export interface SemanticResultItem {
  id: string;
  citation: string;
  title: string;
  area: string;
  year: string;
  summary: string;
  sourceLabel: string;
  sourceUrl: string;
  isCustom: boolean;
  score: number;
}
