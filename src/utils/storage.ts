import type {
  ChatThread,
  CustomSemanticDoc,
  SavedDocumentRecord,
  SavedDraft,
} from "../types.ts";

const KEYS = {
  chats: "lex_ia_py_chats_v1",
  docs: "lex_ia_py_docs_v1",
  drafts: "lex_ia_py_drafts_v1",
  customCorpus: "lex_ia_py_corpus_v1",
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadChats(): ChatThread[] {
  return readJson<ChatThread[]>(KEYS.chats, []);
}

export function saveChats(threads: ChatThread[]): void {
  writeJson(KEYS.chats, threads.slice(0, 30));
}

export function loadDocuments(): SavedDocumentRecord[] {
  return readJson<SavedDocumentRecord[]>(KEYS.docs, []);
}

export function saveDocuments(docs: SavedDocumentRecord[]): void {
  writeJson(KEYS.docs, docs.slice(0, 25));
}

export function loadDrafts(): SavedDraft[] {
  return readJson<SavedDraft[]>(KEYS.drafts, []);
}

export function saveDrafts(drafts: SavedDraft[]): void {
  writeJson(KEYS.drafts, drafts.slice(0, 30));
}

export function loadCustomCorpus(): CustomSemanticDoc[] {
  return readJson<CustomSemanticDoc[]>(KEYS.customCorpus, []);
}

export function saveCustomCorpus(items: CustomSemanticDoc[]): void {
  writeJson(KEYS.customCorpus, items.slice(0, 30));
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-PY", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatGuaranies(value: number): string {
  return new Intl.NumberFormat("es-PY", {
    style: "currency",
    currency: "PYG",
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
