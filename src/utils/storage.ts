import type {
  ChatThread,
  CustomSemanticDoc,
  MigrationReport,
  PendingSyncOp,
  SavedDocumentRecord,
  SavedDraft,
} from "../types.ts";

const KEYS = {
  chats: "lex_ia_py_chats_v1",
  docs: "lex_ia_py_docs_v1",
  drafts: "lex_ia_py_drafts_v1",
  customCorpus: "lex_ia_py_corpus_v1",
  pendingOps: "lex_ia_py_pending_ops_v1",
  migrationState: "lex_ia_py_migration_state_v1",
  extraDecreeHolidays: "lex_ia_py_decree_holidays_v1",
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

function writeJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadChats(): ChatThread[] {
  return readJson<ChatThread[]>(KEYS.chats, []);
}

export function saveChats(threads: ChatThread[]): boolean {
  return writeJson(KEYS.chats, threads.slice(0, 50));
}

export function loadDocuments(): SavedDocumentRecord[] {
  return readJson<SavedDocumentRecord[]>(KEYS.docs, []);
}

export function saveDocuments(docs: SavedDocumentRecord[]): boolean {
  return writeJson(KEYS.docs, docs.slice(0, 50));
}

export function loadDrafts(): SavedDraft[] {
  return readJson<SavedDraft[]>(KEYS.drafts, []);
}

export function saveDrafts(drafts: SavedDraft[]): boolean {
  return writeJson(KEYS.drafts, drafts.slice(0, 50));
}

export function loadCustomCorpus(): CustomSemanticDoc[] {
  return readJson<CustomSemanticDoc[]>(KEYS.customCorpus, []);
}

export function saveCustomCorpus(items: CustomSemanticDoc[]): boolean {
  return writeJson(KEYS.customCorpus, items.slice(0, 100));
}

export function clearAllGuestLocalData(): void {
  try {
    localStorage.removeItem(KEYS.chats);
    localStorage.removeItem(KEYS.docs);
    localStorage.removeItem(KEYS.drafts);
    localStorage.removeItem(KEYS.customCorpus);
    localStorage.removeItem(KEYS.migrationState);
  } catch {
    // Ignore
  }
}

// Pending cloud write queue (preserves failed writes across reloads per UID)
export function loadPendingOps(uid?: string): PendingSyncOp[] {
  const all = readJson<PendingSyncOp[]>(KEYS.pendingOps, []);
  return uid ? all.filter((op) => op.uid === uid) : all;
}

export function enqueuePendingOp(op: PendingSyncOp): void {
  const all = readJson<PendingSyncOp[]>(KEYS.pendingOps, []);
  // Deduplicate by uid + kind + entityId (keep latest payload)
  const filtered = all.filter(
    (existing) =>
      !(existing.uid === op.uid && existing.kind === op.kind && existing.entityId === op.entityId)
  );
  writeJson(KEYS.pendingOps, [...filtered.slice(-99), op]);
}

export function removePendingOp(opId: string): void {
  const all = readJson<PendingSyncOp[]>(KEYS.pendingOps, []);
  writeJson(
    KEYS.pendingOps,
    all.filter((op) => op.id !== opId)
  );
}

export function clearPendingOpsForUser(uid: string): void {
  const all = readJson<PendingSyncOp[]>(KEYS.pendingOps, []);
  writeJson(
    KEYS.pendingOps,
    all.filter((op) => op.uid !== uid)
  );
}

// Migration checkpoint & completed keys
export interface MigrationCheckpoint {
  uid: string;
  migratedKeys: string[];
  report: MigrationReport;
}

export function loadMigrationCheckpoint(uid: string): MigrationCheckpoint | null {
  const saved = readJson<MigrationCheckpoint | null>(KEYS.migrationState, null);
  if (!saved || saved.uid !== uid) return null;
  return saved;
}

export function saveMigrationCheckpoint(cp: MigrationCheckpoint): void {
  writeJson(KEYS.migrationState, cp);
}

export function clearMigrationCheckpoint(): void {
  try {
    localStorage.removeItem(KEYS.migrationState);
  } catch {
    // Ignore
  }
}

export function loadExtraDecreeHolidays(): string[] {
  return readJson<string[]>(KEYS.extraDecreeHolidays, []);
}

export function saveExtraDecreeHolidays(dates: string[]): void {
  writeJson(
    KEYS.extraDecreeHolidays,
    Array.from(new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
  );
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
