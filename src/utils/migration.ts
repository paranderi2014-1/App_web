import type { MigrationItemFailure, MigrationReport } from "../types.ts";
import {
  loadAllChatIds,
  loadAllCorpusIds,
  loadAllDocumentIds,
  loadAllDraftIds,
  saveChatThreadWithMessages,
  saveUserCorpusItem,
  saveUserDocument,
  saveUserDraft,
} from "./firestoreSync.ts";
import {
  loadChats,
  loadCustomCorpus,
  loadDocuments,
  loadDrafts,
  loadMigrationCheckpoint,
  saveMigrationCheckpoint,
} from "./storage.ts";

export interface LocalMigrationSummary {
  chats: number;
  docs: number;
  drafts: number;
  corpus: number;
  total: number;
}

export function getLocalMigrationSummary(): LocalMigrationSummary {
  const chats = loadChats().length;
  const docs = loadDocuments().length;
  const drafts = loadDrafts().length;
  const corpus = loadCustomCorpus().length;
  return { chats, docs, drafts, corpus, total: chats + docs + drafts + corpus };
}

export function normalizeKey(kind: string, id: string): string {
  return `${kind}:${id}`;
}

export interface MigrationTaskItem {
  kind: "chat" | "doc" | "draft" | "corpus";
  id: string;
  title: string;
}

/**
 * Deduplicates candidate local records against existing remote IDs and checkpoint keys.
 * Pure helper exported for unit testing.
 */
export function partitionMigrationItems<T extends { id: string }>(
  items: T[],
  existingRemoteIds: Set<string>,
  checkpointKeys: Set<string>,
  kind: "chat" | "doc" | "draft" | "corpus"
): { toMigrate: T[]; skipped: T[] } {
  const toMigrate: T[] = [];
  const skipped: T[] = [];
  const seenLocal = new Set<string>();

  for (const item of items) {
    const key = normalizeKey(kind, item.id);
    if (seenLocal.has(item.id) || existingRemoteIds.has(item.id) || checkpointKeys.has(key)) {
      skipped.push(item);
      continue;
    }
    seenLocal.add(item.id);
    toMigrate.push(item);
  }
  return { toMigrate, skipped };
}

/**
 * Full resumable merge migration from localStorage to Cloud Firestore.
 * - Works even when cloud already contains records (merges cleanly).
 * - Never truncates silently (migrates ALL items in controlled chunks of 5).
 * - Detects duplicates by ID against remote collections and previous checkpoints.
 * - Persists checkpoint after every chunk so interrupted migrations resume seamlessly.
 * - Never deletes localStorage data automatically.
 */
export async function runResumableMigration(
  uid: string,
  orgId: string,
  options?: {
    onlyFailures?: MigrationItemFailure[];
    onProgress?: (report: MigrationReport) => void;
  }
): Promise<MigrationReport> {
  const localChats = loadChats();
  const localDocs = loadDocuments();
  const localDrafts = loadDrafts();
  const localCorpus = loadCustomCorpus();

  const existingCheckpoint = loadMigrationCheckpoint(uid);
  const checkpointKeys = new Set<string>(existingCheckpoint?.migratedKeys ?? []);

  // Load existing remote IDs to prevent duplicate writes even if cloud is non-empty
  const [remoteChatIds, remoteDocIds, remoteDraftIds, remoteCorpusIds] = await Promise.all([
    loadAllChatIds(uid),
    loadAllDocumentIds(uid),
    loadAllDraftIds(uid),
    loadAllCorpusIds(uid),
  ]);

  const failureFilter = options?.onlyFailures
    ? new Set(options.onlyFailures.map((f) => normalizeKey(f.kind, f.id)))
    : null;

  const filterIfRetry = <T extends { id: string }>(kind: MigrationTaskItem["kind"], list: T[]) =>
    failureFilter ? list.filter((item) => failureFilter.has(normalizeKey(kind, item.id))) : list;

  const chatsPart = partitionMigrationItems(
    filterIfRetry("chat", localChats),
    failureFilter ? new Set() : remoteChatIds,
    failureFilter ? new Set() : checkpointKeys,
    "chat"
  );
  const docsPart = partitionMigrationItems(
    filterIfRetry("doc", localDocs),
    failureFilter ? new Set() : remoteDocIds,
    failureFilter ? new Set() : checkpointKeys,
    "doc"
  );
  const draftsPart = partitionMigrationItems(
    filterIfRetry("draft", localDrafts),
    failureFilter ? new Set() : remoteDraftIds,
    failureFilter ? new Set() : checkpointKeys,
    "draft"
  );
  const corpusPart = partitionMigrationItems(
    filterIfRetry("corpus", localCorpus),
    failureFilter ? new Set() : remoteCorpusIds,
    failureFilter ? new Set() : checkpointKeys,
    "corpus"
  );

  const tasks: Array<{
    kind: MigrationTaskItem["kind"];
    id: string;
    title: string;
    run: () => Promise<void>;
  }> = [
    ...chatsPart.toMigrate.map((t) => ({
      kind: "chat" as const,
      id: t.id,
      title: t.title || "Consulta",
      run: () => saveChatThreadWithMessages(uid, t, orgId),
    })),
    ...docsPart.toMigrate.map((d) => ({
      kind: "doc" as const,
      id: d.id,
      title: d.analysis?.titulo || d.fileName || "Expediente",
      run: () => saveUserDocument(uid, d, orgId),
    })),
    ...draftsPart.toMigrate.map((dr) => ({
      kind: "draft" as const,
      id: dr.id,
      title: dr.title || "Borrador",
      run: () => saveUserDraft(uid, dr, orgId),
    })),
    ...corpusPart.toMigrate.map((c) => ({
      kind: "corpus" as const,
      id: c.id,
      title: c.title || "Nota semántica",
      run: () => saveUserCorpusItem(uid, c, orgId),
    })),
  ];

  const skippedDuplicates =
    chatsPart.skipped.length +
    docsPart.skipped.length +
    draftsPart.skipped.length +
    corpusPart.skipped.length;

  const report: MigrationReport = {
    startedAt: new Date().toISOString(),
    totalLocal: localChats.length + localDocs.length + localDrafts.length + localCorpus.length,
    migrated: 0,
    skippedDuplicates,
    failed: [],
    status: "running",
  };

  options?.onProgress?.({ ...report });

  const CHUNK_SIZE = 5;
  for (let i = 0; i < tasks.length; i += CHUNK_SIZE) {
    const chunk = tasks.slice(i, i + CHUNK_SIZE);
    const settled = await Promise.allSettled(chunk.map((task) => task.run()));

    settled.forEach((res, idx) => {
      const task = chunk[idx];
      if (res.status === "fulfilled") {
        report.migrated++;
        checkpointKeys.add(normalizeKey(task.kind, task.id));
      } else {
        const msg =
          res.reason instanceof Error
            ? res.reason.message.slice(0, 180)
            : "Error al guardar el registro en la nube.";
        report.failed.push({
          kind: task.kind,
          id: task.id,
          title: task.title,
          error: msg,
        });
      }
    });

    saveMigrationCheckpoint({
      uid,
      migratedKeys: Array.from(checkpointKeys),
      report: { ...report },
    });
    options?.onProgress?.({ ...report, failed: [...report.failed] });
  }

  report.completedAt = new Date().toISOString();
  report.status = report.failed.length > 0 ? "partial" : "completed";
  saveMigrationCheckpoint({
    uid,
    migratedKeys: Array.from(checkpointKeys),
    report: { ...report },
  });
  options?.onProgress?.({ ...report, failed: [...report.failed] });

  return report;
}
