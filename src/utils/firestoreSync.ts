import { MAX_CHUNKS_PER_DOCUMENT } from "../../shared/documentLimits.ts";
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import {
  deleteUser,
  reauthenticateWithPopup,
  type User,
} from "firebase/auth";
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
  uploadString,
} from "firebase/storage";
import {
  auth,
  db,
  extractFirebaseErrorCode,
  googleProvider,
  handleFirestoreError,
  OperationType,
  storage,
} from "../firebase.ts";
import type {
  AuditLogEntry,
  ChatMessage,
  ChatThread,
  CitationSource,
  CustomSemanticDoc,
  DocumentQaEntry,
  DocumentChunkRecord,
  ExpedienteMetadata,
  Organization,
  OrgMember,
  OrgRole,
  SavedCalculation,
  SavedDocumentRecord,
  SavedDraft,
  DraftVersion,
  DraftAuditEvent,
  SavedResearch,
  SavedVisual,
  SavedVoiceSession,
  UsageSummary,
} from "../types.ts";

const VALID_ROLES = new Set([
  "general",
  "constitucional",
  "civil",
  "laboral",
  "penal",
  "tributario",
  "administrativo",
]);

export function safeId(raw: string, prefix: string): string {
  const cleaned = String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
  return cleaned || `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function safeFileSegment(raw: string): string {
  return String(raw || "archivo").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || "archivo";
}

function clampStr(val: string | undefined, maxLen: number): string {
  return (val ?? "").slice(0, maxLen);
}

function tsToIso(ts: unknown): string {
  if (ts && typeof (ts as Timestamp).toDate === "function") {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === "string") return ts;
  return new Date().toISOString();
}

export function getDefaultOrgId(uid: string): string {
  return `personal_${uid}`;
}

export function getCurrentMonthKey(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function serializeSources(sources?: CitationSource[]): string {
  if (!sources || sources.length === 0) return "";
  return sources
    .slice(0, 25)
    .filter((s) => s && typeof s.url === "string" && (s.url.startsWith("http://") || s.url.startsWith("https://")))
    .map((s) => `${(s.title || "").replace(/[\n|]/g, " ").slice(0, 200)}|${s.url.slice(0, 500)}`)
    .join("\n")
    .slice(0, 8000);
}

function parseSources(text?: string): CitationSource[] | undefined {
  if (!text || !text.trim()) return undefined;
  const list: CitationSource[] = [];
  for (const line of text.split("\n")) {
    const idx = line.indexOf("|");
    if (idx === -1) continue;
    const title = line.slice(0, idx).trim();
    const url = line.slice(idx + 1).trim();
    if (url.startsWith("http://") || url.startsWith("https://")) {
      list.push({ url, title: title || undefined });
    }
  }
  return list.length > 0 ? list : undefined;
}

/**
 * Controlled exponential backoff retry for transient network / unavailable errors.
 * Never retries permission-denied or invalid-argument errors.
 */
export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const code = extractFirebaseErrorCode(err).toLowerCase();
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const isTransient =
        code.includes("unavailable") ||
        code.includes("deadline-exceeded") ||
        code.includes("resource-exhausted") ||
        msg.includes("offline") ||
        msg.includes("network");
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * Math.pow(2, attempt)));
      attempt++;
    }
  }
  throw lastErr;
}

// -------------------------------------------------------------------
// User Profile (/users/{uid}/profile/info) — Zero redundant writes
// -------------------------------------------------------------------
export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/profile`;
  const ref = doc(db, path, "info");
  const nextDisplayName = clampStr(user.displayName || user.email?.split("@")[0] || "Usuario", 120);
  const nextEmail = clampStr(user.email || "", 200);
  const nextPhoto = clampStr(user.photoURL || "", 500);

  try {
    const snap = await withRetry(() => getDoc(ref));
    if (!snap.exists()) {
      await withRetry(() =>
        setDoc(ref, {
          uid: user.uid,
          displayName: nextDisplayName,
          email: nextEmail,
          photoURL: nextPhoto,
          defaultOrgId: getDefaultOrgId(user.uid),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return;
    }

    const data = snap.data();
    const changed =
      data.displayName !== nextDisplayName ||
      data.email !== nextEmail ||
      (data.photoURL || "") !== nextPhoto;

    if (changed) {
      await withRetry(() =>
        updateDoc(ref, {
          displayName: nextDisplayName,
          email: nextEmail,
          photoURL: nextPhoto,
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/info`);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}/profile`;
  const ref = doc(db, path, "info");
  try {
    await withRetry(() =>
      updateDoc(ref, {
        displayName: clampStr(displayName.trim() || "Usuario", 120),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${path}/info`);
  }
}

// -------------------------------------------------------------------
// Firebase Storage Helpers (Expedientes & Visuals)
// -------------------------------------------------------------------
const EXT_MIME_FALLBACK: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".csv": "text/csv",
};

export async function uploadExpedienteFile(
  uid: string,
  docId: string,
  file: File
): Promise<{ storagePath: string; downloadURL: string }> {
  const id = safeId(docId, "doc");
  const storagePath = `users/${uid}/documents/${id}/${safeFileSegment(file.name)}`;
  const extMatch = /\.[^.]+$/.exec(file.name.toLowerCase());
  const contentType =
    file.type && file.type !== "application/octet-stream"
      ? file.type
      : (extMatch ? EXT_MIME_FALLBACK[extMatch[0]] : undefined) || "application/octet-stream";
  const targetRef = storageRef(storage, storagePath);
  await uploadBytes(targetRef, file, {
    contentType,
    customMetadata: {
      ownerId: uid,
      docId: id,
    },
  });
  const downloadURL = await getDownloadURL(targetRef);
  return { storagePath, downloadURL };
}

export async function uploadVisualDataUrl(
  uid: string,
  visualId: string,
  dataUrl: string
): Promise<{ storagePath: string; downloadURL: string }> {
  const id = safeId(visualId, "vis");
  const storagePath = `users/${uid}/visuals/${id}.png`;
  const targetRef = storageRef(storage, storagePath);
  await uploadString(targetRef, dataUrl, "data_url", {
    contentType: "image/png",
    customMetadata: { ownerId: uid, visualId: id },
  });
  const downloadURL = await getDownloadURL(targetRef);
  return { storagePath, downloadURL };
}

export async function deleteStoragePathSafe(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(storageRef(storage, storagePath));
  } catch {
    // Ignore missing objects
  }
}

// -------------------------------------------------------------------
// Chat Threads & Messages (NO N+1 + Real-Time + Cursor Pagination)
// -------------------------------------------------------------------
function mapChatDoc(d: QueryDocumentSnapshot<DocumentData>): ChatThread {
  const data = d.data();
  return {
    id: d.id,
    title: String(data.title || "Consulta jurídica"),
    role: String(data.role || "general"),
    messageCount: Number(data.messageCount ?? 0),
    updatedAt: tsToIso(data.updatedAt),
    ownerId: String(data.ownerId || ""),
    orgId: String(data.orgId || ""),
    messages: [],
    messagesLoaded: false,
  };
}

export function subscribeToChats(
  uid: string,
  pageSize: number,
  onData: (threads: ChatThread[], lastDoc: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/chats`;
  const q = query(
    collection(db, path),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize + 1)
  );
  return onSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > pageSize;
      const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      onData(sliced.map(mapChatDoc), sliced[sliced.length - 1] ?? null, hasMore);
    },
    (err) => {
      console.error("subscribeToChats error:", err);
      onError(err);
    }
  );
}

export async function loadMoreChats(
  uid: string,
  cursor: QueryDocumentSnapshot<DocumentData>,
  pageSize = 20
): Promise<{ items: ChatThread[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  const path = `users/${uid}/chats`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("updatedAt", "desc"),
      orderBy(documentId(), "desc"),
      startAfter(cursor),
      limit(pageSize + 1)
    );
    const snap = await withRetry(() => getDocs(q));
    const hasMore = snap.docs.length > pageSize;
    const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: sliced.map(mapChatDoc),
      lastDoc: sliced[sliced.length - 1] ?? null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadAllChatIds(uid: string): Promise<Set<string>> {
  const q = query(collection(db, `users/${uid}/chats`), where("ownerId", "==", uid), limit(500));
  const snap = await withRetry(() => getDocs(q));
  return new Set(snap.docs.map((d) => d.id));
}

export async function loadChatMessages(uid: string, chatId: string): Promise<ChatMessage[]> {
  const id = safeId(chatId, "t");
  const path = `users/${uid}/chats/${id}/messages`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("orderIndex", "asc"),
      limit(200)
    );
    const snap = await withRetry(() => getDocs(q));
    return snap.docs.map((m) => {
      const md = m.data();
      return {
        id: m.id,
        role: md.role === "assistant" ? "assistant" : "user",
        content: String(md.content || ""),
        timestamp: tsToIso(md.createdAt),
        model: md.model ? String(md.model) : undefined,
        thought: md.thought ? String(md.thought) : undefined,
        sources: parseSources(md.sourcesText),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveChatThreadWithMessages(
  uid: string,
  thread: ChatThread,
  orgId?: string
): Promise<void> {
  const chatId = safeId(thread.id, "t");
  const chatPath = `users/${uid}/chats`;
  const chatRef = doc(db, chatPath, chatId);
  const safeRole = VALID_ROLES.has(thread.role) ? thread.role : "general";
  const resolvedOrg = safeId(orgId || thread.orgId || getDefaultOrgId(uid), "org");
  const validMessages = thread.messages.filter((m) => m.content && m.content.trim().length > 0);

  try {
    const existingSnap = await withRetry(() => getDoc(chatRef));
    const msgColPath = `${chatPath}/${chatId}/messages`;

    const existingMsgSnap = existingSnap.exists()
      ? await withRetry(() =>
          getDocs(query(collection(db, msgColPath), where("ownerId", "==", uid), limit(500)))
        )
      : null;
    const existingIds = new Set(existingMsgSnap?.docs.map((d) => d.id) ?? []);

    // Write parent + all new messages atomically in chunks of 400 (Firestore batch limit is 500)
    const newMessages = validMessages
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !existingIds.has(safeId(m.id, "m")));

    const firstChunk = newMessages.slice(0, 399);
    const batch = writeBatch(db);
    if (!existingSnap.exists()) {
      batch.set(chatRef, {
        ownerId: uid,
        orgId: resolvedOrg,
        title: clampStr(thread.title.trim() || "Consulta jurídica", 160),
        role: safeRole,
        messageCount: validMessages.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(chatRef, {
        title: clampStr(thread.title.trim() || "Consulta jurídica", 160),
        role: safeRole,
        messageCount: validMessages.length,
        updatedAt: serverTimestamp(),
      });
    }

    for (const { m, idx } of firstChunk) {
      const mid = safeId(m.id, "m");
      const payload: Record<string, unknown> = {
        ownerId: uid,
        orgId: resolvedOrg,
        role: m.role === "assistant" ? "assistant" : "user",
        content: clampStr(m.content, 40000),
        orderIndex: idx,
        createdAt: serverTimestamp(),
      };
      if (m.model) payload.model = clampStr(m.model, 80);
      if (m.thought) payload.thought = clampStr(m.thought, 20000);
      const serializedSources = serializeSources(m.sources);
      if (serializedSources) payload.sourcesText = serializedSources;
      batch.set(doc(db, msgColPath, mid), payload);
    }

    await withRetry(() => batch.commit());

    // Remaining chunks (if thread has > 399 new messages)
    for (let offset = 399; offset < newMessages.length; offset += 400) {
      const extraBatch = writeBatch(db);
      for (const { m, idx } of newMessages.slice(offset, offset + 400)) {
        const mid = safeId(m.id, "m");
        const payload: Record<string, unknown> = {
          ownerId: uid,
          orgId: resolvedOrg,
          role: m.role === "assistant" ? "assistant" : "user",
          content: clampStr(m.content, 40000),
          orderIndex: idx,
          createdAt: serverTimestamp(),
        };
        if (m.model) payload.model = clampStr(m.model, 80);
        if (m.thought) payload.thought = clampStr(m.thought, 20000);
        const serializedSources = serializeSources(m.sources);
        if (serializedSources) payload.sourcesText = serializedSources;
        extraBatch.set(doc(db, msgColPath, mid), payload);
      }
      await withRetry(() => extraBatch.commit());
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${chatPath}/${chatId}`);
  }
}

export async function renameUserChat(uid: string, chatId: string, title: string): Promise<void> {
  const id = safeId(chatId, "t");
  const path = `users/${uid}/chats`;
  try {
    await withRetry(() =>
      updateDoc(doc(db, path, id), {
        title: clampStr(title.trim() || "Consulta jurídica", 160),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${path}/${id}`);
  }
}

/**
 * Deletes ALL subcollection messages in batches of 400 (no orphaned docs ever!)
 * before removing the parent chat thread.
 */
export async function deleteUserChat(uid: string, chatId: string): Promise<void> {
  const safeChatId = safeId(chatId, "t");
  const chatPath = `users/${uid}/chats`;
  const msgPath = `${chatPath}/${safeChatId}/messages`;
  try {
    while (true) {
      const snap = await withRetry(() =>
        getDocs(query(collection(db, msgPath), where("ownerId", "==", uid), limit(400)))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((m) => batch.delete(m.ref));
      await withRetry(() => batch.commit());
      if (snap.docs.length < 400) break;
    }
    await withRetry(() => deleteDoc(doc(db, chatPath, safeChatId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${chatPath}/${safeChatId}`);
  }
}

// -------------------------------------------------------------------
// Analyzed Documents + QA Subcollection + Storage Reference
// -------------------------------------------------------------------
function mapDocRecord(d: QueryDocumentSnapshot<DocumentData>): SavedDocumentRecord {
  const data = d.data();
  return {
    id: d.id,
    fileName: String(data.fileName || "documento"),
    mimeType: String(data.mimeType || "application/octet-stream"),
    sizeBytes: Number(data.sizeBytes || 0),
    analyzedAt: tsToIso(data.updatedAt),
    ownerId: String(data.ownerId || ""),
    orgId: String(data.orgId || ""),
    storagePath: data.storagePath ? String(data.storagePath) : undefined,
    downloadURL: data.downloadURL ? String(data.downloadURL) : undefined,
    analysis: {
      titulo: String(data.titulo || data.fileName || "Expediente"),
      tipoDocumento: String(data.tipoDocumento || "Documento"),
      resumenEjecutivo: String(data.resumenEjecutivo || ""),
      partes: Array.isArray(data.partes) ? data.partes.map(String) : [],
      montosYPlazos: Array.isArray(data.montosYPlazos) ? data.montosYPlazos.map(String) : [],
      normasAplicables: Array.isArray(data.normasAplicables) ? data.normasAplicables.map(String) : [],
      recomendaciones: Array.isArray(data.recomendaciones) ? data.recomendaciones.map(String) : [],
      fechasClave: Array.isArray(data.fechasClave) ? data.fechasClave : [],
      riesgosDetectados: Array.isArray(data.riesgosDetectados) ? data.riesgosDetectados : [],
    },
    extractedTextPreview: data.extractedTextPreview ? String(data.extractedTextPreview) : undefined,
    chunkCount: Number(data.chunkCount || 0),
    indexedAt: data.indexedAt ? tsToIso(data.indexedAt) : undefined,
    extractionStatus: data.extractionStatus === "complete" || data.extractionStatus === "partial" ? data.extractionStatus : "unavailable",
    caseMetadata: data.caseMetadata && typeof data.caseMetadata === "object" ? {
      caseId: data.caseMetadata.caseId ? String(data.caseMetadata.caseId) : undefined,
      caseNumber: String(data.caseMetadata.caseNumber || ""),
      jurisdiction: String(data.caseMetadata.jurisdiction || ""),
      court: String(data.caseMetadata.court || ""),
      district: String(data.caseMetadata.district || ""),
      clientName: String(data.caseMetadata.clientName || ""),
      opposingParty: String(data.caseMetadata.opposingParty || ""),
      clientRole: String(data.caseMetadata.clientRole || ""),
      proceduralStage: String(data.caseMetadata.proceduralStage || ""),
      status: ["activo", "suspendido", "finalizado", "archivado"].includes(data.caseMetadata.status) ? data.caseMetadata.status : "activo",
      openedAt: String(data.caseMetadata.openedAt || ""),
      assignedTo: String(data.caseMetadata.assignedTo || ""),
      notes: String(data.caseMetadata.notes || ""),
      tasks: Array.isArray(data.caseMetadata.tasks) ? data.caseMetadata.tasks.slice(0, 100).map((task: any, index: number) => ({
        id: String(task.id || `task-${index}`),
        title: String(task.title || ""),
        description: String(task.description || ""),
        dueDate: task.dueDate ? String(task.dueDate) : undefined,
        dueDateVerified: task.dueDateVerified === true,
        dateSource: task.dateSource ? String(task.dateSource) : undefined,
        status: ["pendiente", "en_curso", "cumplida", "cancelada"].includes(task.status) ? task.status : "pendiente",
        priority: ["urgente", "alta", "media", "baja"].includes(task.priority) ? task.priority : "media",
        createdAt: String(task.createdAt || ""),
        completedAt: task.completedAt ? String(task.completedAt) : undefined,
      })) : [],
    } as ExpedienteMetadata : undefined,
  };
}

export function subscribeToDocuments(
  uid: string,
  pageSize: number,
  onData: (docs: SavedDocumentRecord[], lastDoc: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/documents`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize + 1)
  );
  return onSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > pageSize;
      const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      onData(sliced.map(mapDocRecord), sliced[sliced.length - 1] ?? null, hasMore);
    },
    (err) => onError(err)
  );
}

export async function loadMoreDocuments(
  uid: string,
  cursor: QueryDocumentSnapshot<DocumentData>,
  pageSize = 20
): Promise<{ items: SavedDocumentRecord[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  const path = `users/${uid}/documents`;
  const q = query(
    collection(db, path),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(cursor),
    limit(pageSize + 1)
  );
  const snap = await withRetry(() => getDocs(q));
  const hasMore = snap.docs.length > pageSize;
  const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: sliced.map(mapDocRecord),
    lastDoc: sliced[sliced.length - 1] ?? null,
    hasMore,
  };
}

export async function loadDocumentsByCaseNumber(uid: string, caseNumber: string): Promise<SavedDocumentRecord[]> {
  const normalized = caseNumber.trim();
  if (!normalized) return [];
  const q = query(
    collection(db, `users/${uid}/documents`),
    where("ownerId", "==", uid),
    where("caseMetadata.caseNumber", "==", normalized),
    orderBy("updatedAt", "desc"),
    limit(500)
  );
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map(mapDocRecord);
}

export async function loadDocumentsByCaseId(uid: string, caseId: string): Promise<SavedDocumentRecord[]> {
  const normalized = caseId.trim();
  if (!normalized) return [];
  const q = query(
    collection(db, `users/${uid}/documents`),
    where("ownerId", "==", uid),
    where("caseMetadata.caseId", "==", normalized),
    orderBy("updatedAt", "desc"),
    limit(500)
  );
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map(mapDocRecord);
}

export async function loadAllDocumentIds(uid: string): Promise<Set<string>> {
  const q = query(collection(db, `users/${uid}/documents`), where("ownerId", "==", uid), limit(500));
  const snap = await withRetry(() => getDocs(q));
  return new Set(snap.docs.map((d) => d.id));
}

export async function saveUserDocument(
  uid: string,
  record: SavedDocumentRecord,
  orgId?: string
): Promise<void> {
  const id = safeId(record.id, "doc");
  const path = `users/${uid}/documents`;
  const ref = doc(db, path, id);
  const resolvedOrg = safeId(orgId || record.orgId || getDefaultOrgId(uid), "org");

  try {
    const snap = await withRetry(() => getDoc(ref));
    const fields = {
      titulo: clampStr(record.analysis.titulo || record.fileName || "Documento", 255),
      tipoDocumento: clampStr(record.analysis.tipoDocumento || "Documento jurídico", 160),
      resumenEjecutivo: clampStr(record.analysis.resumenEjecutivo || "Sin resumen", 12000),
      partes: (record.analysis.partes ?? []).slice(0, 50).map((s) => clampStr(String(s), 400)),
      montosYPlazos: (record.analysis.montosYPlazos ?? []).slice(0, 50).map((s) => clampStr(String(s), 400)),
      normasAplicables: (record.analysis.normasAplicables ?? []).slice(0, 50).map((s) => clampStr(String(s), 400)),
      recomendaciones: (record.analysis.recomendaciones ?? []).slice(0, 50).map((s) => clampStr(String(s), 600)),
      fechasClave: (record.analysis.fechasClave ?? []).slice(0, 50).map((fc) => ({
        fecha: clampStr(String(fc.fecha || ""), 120),
        descripcion: clampStr(String(fc.descripcion || ""), 400),
      })),
      riesgosDetectados: (record.analysis.riesgosDetectados ?? []).slice(0, 50).map((r) => ({
        nivel: clampStr(String(r.nivel || "Medio"), 40),
        clausula: clampStr(String(r.clausula || ""), 250),
        detalle: clampStr(String(r.detalle || ""), 600),
      })),
      ...(record.extractedTextPreview
        ? { extractedTextPreview: clampStr(record.extractedTextPreview, 12000) }
        : {}),
      ...(record.storagePath ? { storagePath: clampStr(record.storagePath, 400) } : {}),
      ...(record.downloadURL ? { downloadURL: clampStr(record.downloadURL, 1000) } : {}),
      ...(typeof record.chunkCount === "number" ? { chunkCount: Math.max(0, Math.min(MAX_CHUNKS_PER_DOCUMENT, record.chunkCount)) } : {}),
      ...(record.indexedAt ? { indexedAt: record.indexedAt } : {}),
      ...(record.extractionStatus ? { extractionStatus: record.extractionStatus } : {}),
      ...(record.caseMetadata ? {
        caseMetadata: {
          ...(record.caseMetadata.caseId ? { caseId: clampStr(record.caseMetadata.caseId, 160) } : {}),
          caseNumber: clampStr(record.caseMetadata.caseNumber.trim(), 120),
          jurisdiction: clampStr(record.caseMetadata.jurisdiction, 80),
          court: clampStr(record.caseMetadata.court, 200),
          district: clampStr(record.caseMetadata.district, 120),
          clientName: clampStr(record.caseMetadata.clientName, 200),
          opposingParty: clampStr(record.caseMetadata.opposingParty, 200),
          clientRole: clampStr(record.caseMetadata.clientRole, 80),
          proceduralStage: clampStr(record.caseMetadata.proceduralStage, 120),
          status: record.caseMetadata.status,
          openedAt: clampStr(record.caseMetadata.openedAt, 40),
          assignedTo: clampStr(record.caseMetadata.assignedTo, 160),
          notes: clampStr(record.caseMetadata.notes, 4000),
          tasks: record.caseMetadata.tasks.slice(0, 100).map((task) => ({
            id: safeId(task.id, "task"),
            title: clampStr(task.title, 240),
            description: clampStr(task.description || "", 1200),
            dueDate: clampStr(task.dueDate || "", 40),
            dueDateVerified: task.dueDateVerified === true,
            dateSource: clampStr(task.dateSource || "", 500),
            status: task.status,
            priority: task.priority,
            createdAt: clampStr(task.createdAt, 40),
            completedAt: clampStr(task.completedAt || "", 40),
          })),
        },
      } : {}),
    };

    if (!snap.exists()) {
      await withRetry(() =>
        setDoc(ref, {
          ownerId: uid,
          orgId: resolvedOrg,
          fileName: clampStr(record.fileName || "documento", 255),
          mimeType: clampStr(record.mimeType || "application/octet-stream", 160),
          sizeBytes: Math.min(25000000, Math.max(0, Number(record.sizeBytes) || 0)),
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await withRetry(() =>
        updateDoc(ref, {
          ...fields,
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
}

export async function renameUserDocument(uid: string, docId: string, titulo: string): Promise<void> {
  const id = safeId(docId, "doc");
  try {
    await withRetry(() =>
      updateDoc(doc(db, `users/${uid}/documents`, id), {
        titulo: clampStr(titulo.trim() || "Expediente", 255),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/documents/${id}`);
  }
}

export async function loadDocumentQa(uid: string, docId: string): Promise<DocumentQaEntry[]> {
  const id = safeId(docId, "doc");
  const path = `users/${uid}/documents/${id}/qa`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      orderBy("createdAt", "asc"),
      limit(100)
    );
    const snap = await withRetry(() => getDocs(q));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        q: String(data.q || ""),
        a: String(data.a || ""),
        createdAt: tsToIso(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDocumentQaEntry(
  uid: string,
  docId: string,
  entry: DocumentQaEntry,
  orgId?: string
): Promise<void> {
  const safeDocId = safeId(docId, "doc");
  const qaId = safeId(entry.id, "qa");
  const path = `users/${uid}/documents/${safeDocId}/qa`;
  try {
    await withRetry(() =>
      setDoc(doc(db, path, qaId), {
        ownerId: uid,
        orgId: safeId(orgId || getDefaultOrgId(uid), "org"),
        q: clampStr(entry.q.trim(), 2000),
        a: clampStr(entry.a.trim(), 20000),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${qaId}`);
  }
}

export async function saveDocumentChunks(
  uid: string,
  docId: string,
  chunks: DocumentChunkRecord[],
  orgId?: string
): Promise<void> {
  const safeDocId = safeId(docId, "doc");
  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    throw new Error("El índice documental supera el máximo permitido de 60 fragmentos.");
  }
  const path = `users/${uid}/documents/${safeDocId}/chunks`;
  const existing = await withRetry(() =>
    getDocs(query(collection(db, path), where("ownerId", "==", uid), limit(400)))
  );
  const resolvedOrg = safeId(orgId || getDefaultOrgId(uid), "org");
  // Replace the index in one atomic Firestore batch so a failed write cannot
  // leave the document without its previous semantic index.
  const batch = writeBatch(db);
  const incomingIds = new Set(chunks.map((chunk) => safeId(chunk.id, "chunk")));
  existing.docs.forEach((item) => {
    if (!incomingIds.has(item.id)) batch.delete(item.ref);
  });
  chunks.forEach((chunk) => {
    const chunkId = safeId(chunk.id, "chunk");
    if (!Array.isArray(chunk.embedding) || chunk.embedding.length !== 768 ||
        chunk.embedding.some((value) => !Number.isFinite(Number(value)))) {
      throw new Error("El índice contiene un vector documental inválido.");
    }
    batch.set(doc(db, path, chunkId), {
      ownerId: uid,
      orgId: resolvedOrg,
      chunkIndex: Math.max(0, Math.min(MAX_CHUNKS_PER_DOCUMENT - 1, Number(chunk.chunkIndex) || 0)),
      text: clampStr(chunk.text, 6000),
      location: clampStr(chunk.location || "Ubicación no identificada", 160),
      embedding: chunk.embedding.map((value) => Number(value)),
      createdAt: serverTimestamp(),
    });
  });
  try {
    await withRetry(() => batch.commit());
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadDocumentChunks(uid: string, docId: string): Promise<DocumentChunkRecord[]> {
  const safeDocId = safeId(docId, "doc");
  const path = `users/${uid}/documents/${safeDocId}/chunks`;
  const q = query(
    collection(db, path),
    where("ownerId", "==", uid),
    orderBy("chunkIndex", "asc"),
    limit(MAX_CHUNKS_PER_DOCUMENT)
  );
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map((item) => {
    const data = item.data();
    return {
      id: item.id,
      chunkIndex: Number(data.chunkIndex || 0),
      text: String(data.text || ""),
      location: String(data.location || "Ubicación no identificada"),
      embedding: Array.isArray(data.embedding) ? data.embedding.map(Number) : [],
      ownerId: String(data.ownerId || ""),
      orgId: String(data.orgId || ""),
    };
  });
}

export async function deleteUserDocument(uid: string, docId: string, storagePath?: string): Promise<void> {
  const id = safeId(docId, "doc");
  const path = `users/${uid}/documents`;
  const qaPath = `${path}/${id}/qa`;
  const chunksPath = `${path}/${id}/chunks`;
  try {
    while (true) {
      const chunkSnap = await withRetry(() =>
        getDocs(query(collection(db, chunksPath), where("ownerId", "==", uid), limit(400)))
      );
      if (chunkSnap.empty) break;
      const chunkBatch = writeBatch(db);
      chunkSnap.docs.forEach((item) => chunkBatch.delete(item.ref));
      await withRetry(() => chunkBatch.commit());
      if (chunkSnap.docs.length < 400) break;
    }
    while (true) {
      const snap = await withRetry(() =>
        getDocs(query(collection(db, qaPath), where("ownerId", "==", uid), limit(400)))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await withRetry(() => batch.commit());
      if (snap.docs.length < 400) break;
    }
    await withRetry(() => deleteDoc(doc(db, path, id)));
    await deleteStoragePathSafe(storagePath);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

// -------------------------------------------------------------------
// Legal Drafts (/users/{uid}/drafts/{draftId})
// -------------------------------------------------------------------
function mapDraftDoc(d: QueryDocumentSnapshot<DocumentData>): SavedDraft {
  const data = d.data();
  return {
    id: d.id,
    title: String(data.title || "Borrador"),
    docType: String(data.docType || "Instrumento jurídico"),
    city: String(data.city || "Asunción"),
    content: String(data.content || ""),
    updatedAt: tsToIso(data.updatedAt),
    model: data.model ? String(data.model) : undefined,
    ownerId: String(data.ownerId || ""),
    orgId: String(data.orgId || ""),
    versionNumber: Number(data.versionNumber || 0),
    versions: Array.isArray(data.versions) ? data.versions.slice(-8) as DraftVersion[] : [],
    reviewStatus: ["draft", "pending_approval", "approved", "changes_requested"].includes(data.reviewStatus) ? data.reviewStatus : "draft",
    approval: data.approval && typeof data.approval === "object" ? data.approval : undefined,
    auditTrail: Array.isArray(data.auditTrail) ? data.auditTrail.slice(-40) as DraftAuditEvent[] : [],
    legalTrace: data.legalTrace && typeof data.legalTrace === "object" ? data.legalTrace : undefined,
    sources: Array.isArray(data.sources) ? data.sources.slice(0, 10) : [],
    sourceWarning: typeof data.sourceWarning === "string" ? data.sourceWarning : undefined,
  };
}

export function subscribeToDrafts(
  uid: string,
  pageSize: number,
  onData: (drafts: SavedDraft[], lastDoc: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/drafts`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize + 1)
  );
  return onSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > pageSize;
      const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      onData(sliced.map(mapDraftDoc), sliced[sliced.length - 1] ?? null, hasMore);
    },
    (err) => onError(err)
  );
}

export async function loadMoreDrafts(
  uid: string,
  cursor: QueryDocumentSnapshot<DocumentData>,
  pageSize = 25
): Promise<{ items: SavedDraft[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> {
  const q = query(
    collection(db, `users/${uid}/drafts`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(cursor),
    limit(pageSize + 1)
  );
  const snap = await withRetry(() => getDocs(q));
  const hasMore = snap.docs.length > pageSize;
  const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: sliced.map(mapDraftDoc),
    lastDoc: sliced[sliced.length - 1] ?? null,
    hasMore,
  };
}

export async function loadAllDraftIds(uid: string): Promise<Set<string>> {
  const q = query(collection(db, `users/${uid}/drafts`), where("ownerId", "==", uid), limit(500));
  const snap = await withRetry(() => getDocs(q));
  return new Set(snap.docs.map((d) => d.id));
}

export async function loadUserDraftVersions(uid: string, draftId: string): Promise<DraftVersion[]> {
  const id = safeId(draftId, "dr");
  const versionsRef = collection(db, `users/${uid}/drafts/${id}/versions`);
  const q = query(versionsRef, orderBy("versionNumber", "asc"));
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map((item) => {
    const data = item.data();
    return {
      id: item.id,
      versionNumber: Number(data.versionNumber || 0),
      title: String(data.title || "Borrador"),
      docType: String(data.docType || "Instrumento jurídico"),
      city: String(data.city || "Asunción"),
      content: String(data.content || ""),
      createdAt: tsToIso(data.createdAt),
      createdByUid: String(data.createdByUid || ""),
      createdByEmail: String(data.createdByEmail || ""),
      changeSummary: String(data.changeSummary || ""),
    };
  });
}

export async function saveUserDraft(uid: string, draft: SavedDraft, orgId?: string): Promise<void> {
  const id = safeId(draft.id, "dr");
  const path = `users/${uid}/drafts`;
  const ref = doc(db, path, id);
  const resolvedOrg = safeId(orgId || draft.orgId || getDefaultOrgId(uid), "org");
  try {
    const versionEntries = (draft.versions || []).slice(-8).map((version) => ({
      ref: doc(db, `${path}/${id}/versions`, safeId(version.id, "dv")),
      value: {
        id: safeId(version.id, "dv"),
        versionNumber: Math.max(1, Math.min(9999, Number(version.versionNumber || 1))),
        title: clampStr(version.title, 200),
        docType: clampStr(version.docType, 200),
        city: clampStr(version.city, 120),
        content: clampStr(version.content, 50000),
        createdAt: clampStr(version.createdAt, 40),
        createdByUid: clampStr(version.createdByUid, 128) || "local",
        createdByEmail: clampStr(version.createdByEmail, 200),
        changeSummary: clampStr(version.changeSummary, 500),
        ownerId: uid,
        orgId: resolvedOrg,
        draftId: id,
      },
    }));
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      const versionSnapshots = await Promise.all(versionEntries.map((entry) => transaction.get(entry.ref)));
      const fields: Record<string, unknown> = {
        title: clampStr(draft.title.trim() || "Borrador sin título", 200),
        docType: clampStr(draft.docType.trim() || "Instrumento jurídico", 200),
        city: clampStr(draft.city.trim() || "Asunción", 120),
        content: clampStr(draft.content, 50000),
        versionNumber: Math.max(0, Math.min(9999, Number(draft.versionNumber || 0))),
        versions: (draft.versions || []).slice(-8).map((version) => ({
          id: clampStr(version.id, 100),
          versionNumber: Math.max(1, Number(version.versionNumber || 1)),
          title: clampStr(version.title, 200),
          docType: clampStr(version.docType, 200),
          city: clampStr(version.city, 120),
          content: clampStr(version.content, 50000),
          createdAt: clampStr(version.createdAt, 40),
          createdByUid: clampStr(version.createdByUid, 128),
          createdByEmail: clampStr(version.createdByEmail, 200),
          changeSummary: clampStr(version.changeSummary, 500),
        })),
        reviewStatus: draft.reviewStatus || "draft",
        auditTrail: (draft.auditTrail || []).slice(-40).map((event) => ({
          id: clampStr(event.id, 100),
          action: clampStr(event.action, 80),
          actorUid: clampStr(event.actorUid, 128),
          actorEmail: clampStr(event.actorEmail, 200),
          details: clampStr(event.details, 500),
          createdAt: clampStr(event.createdAt, 40),
        })),
        updatedAt: serverTimestamp(),
      };
      if (draft.approval) fields.approval = draft.approval;
      else if (snap.exists()) fields.approval = null;
      if (draft.legalTrace) fields.legalTrace = draft.legalTrace;
      else if (snap.exists()) fields.legalTrace = null;
      if (draft.sources) fields.sources = draft.sources.slice(0, 10);
      if (draft.sourceWarning) fields.sourceWarning = clampStr(draft.sourceWarning, 1000);
      else if (snap.exists()) fields.sourceWarning = "";
      if (draft.model) fields.model = clampStr(draft.model, 80);
      if (!snap.exists()) {
        transaction.set(ref, { ownerId: uid, orgId: resolvedOrg, ...fields, createdAt: serverTimestamp() });
      } else {
        transaction.update(ref, fields);
      }
      versionSnapshots.forEach((versionSnap, index) => {
        if (!versionSnap.exists()) transaction.set(versionEntries[index].ref, versionEntries[index].value);
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
}
export async function deleteUserDraft(uid: string, draftId: string): Promise<void> {
  const id = safeId(draftId, "dr");
  const path = `users/${uid}/drafts`;
  const versionsPath = `${path}/${id}/versions`;
  try {
    const versionsRef = collection(db, versionsPath);
    while (true) {
      const page = await withRetry(() =>
        getDocsFromServer(query(versionsRef, limit(400)))
      );
      if (page.empty) break;

      const batch = writeBatch(db);
      page.docs.forEach((version) => batch.delete(version.ref));
      await withRetry(() => batch.commit());
    }

    await withRetry(() => deleteDoc(doc(db, path, id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

// -------------------------------------------------------------------
// Custom Semantic Corpus (/users/{uid}/corpus/{corpusId})
// -------------------------------------------------------------------
function mapCorpusDoc(d: QueryDocumentSnapshot<DocumentData>): CustomSemanticDoc {
  const data = d.data();
  return {
    id: d.id,
    title: String(data.title || ""),
    citation: String(data.citation || ""),
    area: String(data.area || "Biblioteca propia"),
    summary: String(data.summary || ""),
    updatedAt: tsToIso(data.updatedAt),
    ownerId: String(data.ownerId || ""),
    orgId: String(data.orgId || ""),
  };
}

export function subscribeToCorpus(
  uid: string,
  pageSize: number,
  onData: (items: CustomSemanticDoc[], lastDoc: QueryDocumentSnapshot<DocumentData> | null, hasMore: boolean) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/corpus`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(pageSize + 1)
  );
  return onSnapshot(
    q,
    (snap) => {
      const hasMore = snap.docs.length > pageSize;
      const sliced = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
      onData(sliced.map(mapCorpusDoc), sliced[sliced.length - 1] ?? null, hasMore);
    },
    (err) => onError(err)
  );
}

export async function loadAllCorpusIds(uid: string): Promise<Set<string>> {
  const q = query(collection(db, `users/${uid}/corpus`), where("ownerId", "==", uid), limit(500));
  const snap = await withRetry(() => getDocs(q));
  return new Set(snap.docs.map((d) => d.id));
}

export async function saveUserCorpusItem(
  uid: string,
  item: CustomSemanticDoc,
  orgId?: string
): Promise<void> {
  const id = safeId(item.id, "c");
  const path = `users/${uid}/corpus`;
  const ref = doc(db, path, id);
  const resolvedOrg = safeId(orgId || item.orgId || getDefaultOrgId(uid), "org");
  try {
    const snap = await withRetry(() => getDoc(ref));
    const fields = {
      title: clampStr(item.title.trim() || "Nota jurídica", 200),
      citation: clampStr(item.citation.trim() || "Referencia propia", 200),
      area: clampStr(item.area.trim() || "Biblioteca propia", 120),
      summary: clampStr(item.summary.trim() || "Sin contenido", 10000),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await withRetry(() =>
        setDoc(ref, {
          ownerId: uid,
          orgId: resolvedOrg,
          ...fields,
          createdAt: serverTimestamp(),
        })
      );
    } else {
      await withRetry(() => updateDoc(ref, fields));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
}

export async function deleteUserCorpusItem(uid: string, itemId: string): Promise<void> {
  const id = safeId(itemId, "c");
  try {
    await withRetry(() => deleteDoc(doc(db, `users/${uid}/corpus`, id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/corpus/${id}`);
  }
}

// -------------------------------------------------------------------
// Research History (/users/{uid}/researches/{researchId})
// -------------------------------------------------------------------
export function subscribeToResearches(
  uid: string,
  onData: (items: SavedResearch[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/researches`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            mode: data.mode === "deep" ? "deep" : "web",
            title: String(data.title || "Investigación"),
            query: String(data.query || ""),
            focus: String(data.focus || "legislacion"),
            status: String(data.status || "completed"),
            report: String(data.report || ""),
            sources: parseSources(data.sourcesText) ?? [],
            thoughts: Array.isArray(data.thoughts) ? data.thoughts.map(String) : undefined,
            interactionId: data.interactionId ? String(data.interactionId) : undefined,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
            ownerId: String(data.ownerId || ""),
            orgId: String(data.orgId || ""),
          };
        })
      );
    },
    (err) => onError(err)
  );
}

export async function saveUserResearch(
  uid: string,
  item: SavedResearch,
  orgId?: string
): Promise<void> {
  const id = safeId(item.id, "res");
  const path = `users/${uid}/researches`;
  const ref = doc(db, path, id);
  try {
    const snap = await withRetry(() => getDoc(ref));
    const fields: Record<string, unknown> = {
      title: clampStr(item.title.trim() || item.query.slice(0, 120) || "Investigación", 200),
      status: clampStr(item.status || "completed", 40),
      report: clampStr(item.report || "", 50000),
      sourcesText: serializeSources(item.sources),
      thoughts: (item.thoughts ?? []).slice(0, 20).map((t) => clampStr(String(t), 1200)),
      updatedAt: serverTimestamp(),
    };
    if (item.interactionId) fields.interactionId = clampStr(item.interactionId, 160);
    if (!snap.exists()) {
      await withRetry(() =>
        setDoc(ref, {
          ownerId: uid,
          orgId: safeId(orgId || item.orgId || getDefaultOrgId(uid), "org"),
          mode: item.mode === "deep" ? "deep" : "web",
          query: clampStr(item.query || "", 4000),
          focus: clampStr(item.focus || "legislacion", 40),
          ...fields,
          createdAt: serverTimestamp(),
        })
      );
    } else {
      await withRetry(() => updateDoc(ref, fields));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
}

export async function deleteUserResearch(uid: string, researchId: string): Promise<void> {
  const id = safeId(researchId, "res");
  try {
    await withRetry(() => deleteDoc(doc(db, `users/${uid}/researches`, id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/researches/${id}`);
  }
}

// -------------------------------------------------------------------
// Generated Visuals (/users/{uid}/visuals/{visualId}) — Stored in Storage
// -------------------------------------------------------------------
export function subscribeToVisuals(
  uid: string,
  onData: (items: SavedVisual[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/visuals`),
    where("ownerId", "==", uid),
    orderBy("createdAt", "desc"),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            prompt: String(data.prompt || ""),
            imageSize: String(data.imageSize || "1K"),
            aspectRatio: String(data.aspectRatio || "16:9"),
            model: String(data.model || ""),
            storagePath: data.storagePath ? String(data.storagePath) : undefined,
            downloadURL: data.downloadURL ? String(data.downloadURL) : undefined,
            createdAt: tsToIso(data.createdAt),
            ownerId: String(data.ownerId || ""),
            orgId: String(data.orgId || ""),
          };
        })
      );
    },
    (err) => onError(err)
  );
}

export async function saveUserVisual(uid: string, item: SavedVisual, orgId?: string): Promise<void> {
  const id = safeId(item.id, "vis");
  const path = `users/${uid}/visuals`;
  try {
    await withRetry(() =>
      setDoc(doc(db, path, id), {
        ownerId: uid,
        orgId: safeId(orgId || item.orgId || getDefaultOrgId(uid), "org"),
        prompt: clampStr(item.prompt, 4000),
        imageSize: clampStr(item.imageSize, 10),
        aspectRatio: clampStr(item.aspectRatio, 10),
        model: clampStr(item.model, 80),
        storagePath: clampStr(item.storagePath || "", 400),
        downloadURL: clampStr(item.downloadURL || "", 1000),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${id}`);
  }
}

export async function deleteUserVisual(uid: string, visualId: string, storagePath?: string): Promise<void> {
  const id = safeId(visualId, "vis");
  try {
    await withRetry(() => deleteDoc(doc(db, `users/${uid}/visuals`, id)));
    await deleteStoragePathSafe(storagePath);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/visuals/${id}`);
  }
}

// -------------------------------------------------------------------
// Voice & Translation Transcripts (/users/{uid}/voiceSessions/{sessionId})
// -------------------------------------------------------------------
export function subscribeToVoiceSessions(
  uid: string,
  onData: (items: SavedVoiceSession[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/voiceSessions`),
    where("ownerId", "==", uid),
    orderBy("updatedAt", "desc"),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || "Sesión de voz"),
            mode: data.mode === "translate" ? "translate" : "live",
            targetLanguage: data.targetLanguage ? String(data.targetLanguage) : undefined,
            voiceName: data.voiceName ? String(data.voiceName) : undefined,
            lines: Array.isArray(data.lines) ? data.lines : [],
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
            ownerId: String(data.ownerId || ""),
            orgId: String(data.orgId || ""),
          };
        })
      );
    },
    (err) => onError(err)
  );
}

export async function saveUserVoiceSession(
  uid: string,
  item: SavedVoiceSession,
  orgId?: string
): Promise<void> {
  const id = safeId(item.id, "vs");
  const path = `users/${uid}/voiceSessions`;
  try {
    await withRetry(() =>
      setDoc(doc(db, path, id), {
        ownerId: uid,
        orgId: safeId(orgId || item.orgId || getDefaultOrgId(uid), "org"),
        title: clampStr(item.title.trim() || "Sesión de voz", 200),
        mode: item.mode === "translate" ? "translate" : "live",
        targetLanguage: clampStr(item.targetLanguage || "", 20),
        voiceName: clampStr(item.voiceName || "", 40),
        lines: item.lines.slice(0, 120).map((l) => ({
          id: safeId(l.id, "l"),
          speaker: l.speaker === "model" ? "model" : "user",
          text: clampStr(String(l.text || ""), 2000),
        })),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${path}/${id}`);
  }
}

export async function deleteUserVoiceSession(uid: string, sessionId: string): Promise<void> {
  const id = safeId(sessionId, "vs");
  try {
    await withRetry(() => deleteDoc(doc(db, `users/${uid}/voiceSessions`, id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/voiceSessions/${id}`);
  }
}

// -------------------------------------------------------------------
// Saved Calculations (/users/{uid}/calculations/{calcId})
// -------------------------------------------------------------------
export function subscribeToCalculations(
  uid: string,
  onData: (items: SavedCalculation[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, `users/${uid}/calculations`),
    where("ownerId", "==", uid),
    orderBy("createdAt", "desc"),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            type: data.type === "plazos" ? "plazos" : "laboral",
            title: String(data.title || "Cálculo"),
            inputsSummary: String(data.inputsSummary || ""),
            resultSummary: String(data.resultSummary || ""),
            totalAmountPyg: typeof data.totalAmountPyg === "number" ? data.totalAmountPyg : undefined,
            dueDate: data.dueDate ? String(data.dueDate) : undefined,
            explanation: data.explanation ? String(data.explanation) : undefined,
            createdAt: tsToIso(data.createdAt),
            ownerId: String(data.ownerId || ""),
            orgId: String(data.orgId || ""),
          };
        })
      );
    },
    (err) => onError(err)
  );
}

export async function saveUserCalculation(
  uid: string,
  item: SavedCalculation,
  orgId?: string
): Promise<void> {
  const id = safeId(item.id, "calc");
  const path = `users/${uid}/calculations`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      orgId: safeId(orgId || item.orgId || getDefaultOrgId(uid), "org"),
      type: item.type === "plazos" ? "plazos" : "laboral",
      title: clampStr(item.title.trim() || "Cálculo jurídico", 200),
      inputsSummary: clampStr(item.inputsSummary, 2000),
      resultSummary: clampStr(item.resultSummary, 2000),
      createdAt: serverTimestamp(),
    };
    if (typeof item.totalAmountPyg === "number") payload.totalAmountPyg = Math.max(0, item.totalAmountPyg);
    if (item.dueDate) payload.dueDate = clampStr(item.dueDate, 80);
    if (item.explanation) payload.explanation = clampStr(item.explanation, 8000);
    await withRetry(() => setDoc(doc(db, path, id), payload));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${id}`);
  }
}

export async function deleteUserCalculation(uid: string, calcId: string): Promise<void> {
  const id = safeId(calcId, "calc");
  try {
    await withRetry(() => deleteDoc(doc(db, `users/${uid}/calculations`, id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/calculations/${id}`);
  }
}

// -------------------------------------------------------------------
// SaaS Multi-Tenant Organizations, Members, Audit Logs & Usage
// -------------------------------------------------------------------
export async function ensurePersonalOrganization(user: User): Promise<Organization> {
  const orgId = getDefaultOrgId(user.uid);
  const orgRef = doc(db, "organizations", orgId);
  const memberRef = doc(db, `organizations/${orgId}/members`, user.uid);
  const snap = await withRetry(() => getDoc(orgRef));
  if (!snap.exists()) {
    const batch = writeBatch(db);
    batch.set(orgRef, {
      ownerId: user.uid,
      name: clampStr(`Estudio personal de ${user.displayName || "Usuario"}`, 160),
      plan: "gratuito",
      memberCount: 1,
      memberUids: [user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: user.uid,
      email: clampStr(user.email || "", 200),
      displayName: clampStr(user.displayName || user.email?.split("@")[0] || "Usuario", 120),
      role: "owner" as OrgRole,
      joinedAt: serverTimestamp(),
    });
    await withRetry(() => batch.commit());
  }
  const latest = await withRetry(() => getDoc(orgRef));
  const data = latest.data() ?? {};
  return {
    id: orgId,
    name: String(data.name || "Espacio personal"),
    ownerId: String(data.ownerId || user.uid),
    plan: (data.plan === "profesional" || data.plan === "estudio" ? data.plan : "gratuito"),
    memberCount: Number(data.memberCount || 1),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function loadUserOrganizations(uid: string): Promise<Organization[]> {
  const q = query(
    collection(db, "organizations"),
    where("memberUids", "array-contains", uid),
    limit(20)
  );
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name || "Organización"),
      ownerId: String(data.ownerId || ""),
      plan: data.plan === "profesional" || data.plan === "estudio" ? data.plan : "gratuito",
      memberCount: Number(data.memberCount || 1),
      createdAt: tsToIso(data.createdAt),
      updatedAt: tsToIso(data.updatedAt),
    };
  });
}

export async function createLawFirmOrganization(user: User, name: string): Promise<Organization> {
  const orgId = `org_${user.uid.slice(0, 8)}_${Date.now()}`;
  const cleanName = clampStr(name.trim() || "Nuevo Estudio Jurídico", 160);
  const batch = writeBatch(db);
  batch.set(doc(db, "organizations", orgId), {
    ownerId: user.uid,
    name: cleanName,
    plan: "gratuito",
    memberCount: 1,
    memberUids: [user.uid],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, `organizations/${orgId}/members`, user.uid), {
    uid: user.uid,
    email: clampStr(user.email || "", 200),
    displayName: clampStr(user.displayName || user.email?.split("@")[0] || "Titular", 120),
    role: "owner" as OrgRole,
    joinedAt: serverTimestamp(),
  });
  await withRetry(() => batch.commit());
  return {
    id: orgId,
    name: cleanName,
    ownerId: user.uid,
    plan: "gratuito",
    memberCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function loadOrgMembers(orgId: string): Promise<OrgMember[]> {
  const q = query(collection(db, `organizations/${safeId(orgId, "org")}/members`), limit(50));
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: String(data.uid || d.id),
      email: String(data.email || ""),
      displayName: String(data.displayName || ""),
      role: (data.role || "lectura") as OrgRole,
      joinedAt: tsToIso(data.joinedAt),
    };
  });
}

const MANAGED_ORG_ROLES = new Set<OrgRole>(["admin", "abogado", "asistente", "lectura"]);

export async function addOrganizationMember(
  orgId: string,
  member: { uid: string; email: string; displayName: string; role: Exclude<OrgRole, "owner"> }
): Promise<void> {
  const safeOrgId = safeId(orgId, "org");
  const memberUid = member.uid.trim();
  const email = member.email.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(memberUid)) {
    throw new Error("El UID de Firebase del miembro no tiene un formato válido.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    throw new Error("El correo del miembro no tiene un formato válido.");
  }
  if (!MANAGED_ORG_ROLES.has(member.role)) {
    throw new Error("El rol solicitado no está permitido.");
  }

  const orgRef = doc(db, "organizations", safeOrgId);
  const memberRef = doc(db, `organizations/${safeOrgId}/members`, memberUid);
  await withRetry(() =>
    runTransaction(db, async (transaction) => {
      const [orgSnap, memberSnap] = await Promise.all([
        transaction.get(orgRef),
        transaction.get(memberRef),
      ]);
      if (!orgSnap.exists()) throw new Error("La organización no existe.");
      if (memberSnap.exists()) throw new Error("Este UID ya pertenece a la organización.");

      const orgData = orgSnap.data();
      const currentUids = Array.isArray(orgData.memberUids)
        ? orgData.memberUids.filter((value: unknown): value is string => typeof value === "string")
        : [];
      if (currentUids.includes(memberUid)) {
        throw new Error("El UID ya figura en la lista de miembros; actualiza la lista antes de volver a agregarlo.");
      }
      if (currentUids.length >= 50) throw new Error("La organización alcanzó el límite de 50 miembros.");
      const nextUids = [...currentUids, memberUid];
      transaction.update(orgRef, {
        memberUids: nextUids,
        memberCount: nextUids.length,
        updatedAt: serverTimestamp(),
      });
      transaction.set(memberRef, {
        uid: memberUid,
        email: clampStr(email, 200),
        displayName: clampStr(member.displayName.trim() || email.split("@")[0], 120),
        role: member.role,
        joinedAt: serverTimestamp(),
      });
    })
  );
}

export async function updateOrganizationMemberRole(
  orgId: string,
  ownerUid: string,
  memberUid: string,
  role: Exclude<OrgRole, "owner">
): Promise<void> {
  const safeOrgId = safeId(orgId, "org");
  const targetUid = memberUid.trim();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(targetUid)) throw new Error("UID de miembro inválido.");
  if (targetUid === ownerUid) throw new Error("No se puede modificar el rol del propietario.");
  if (!MANAGED_ORG_ROLES.has(role)) throw new Error("El rol solicitado no está permitido.");
  const orgSnap = await withRetry(() => getDoc(doc(db, "organizations", safeOrgId)));
  if (!orgSnap.exists()) throw new Error("La organización no existe.");
  if (orgSnap.data().ownerId === targetUid) throw new Error("No se puede modificar el rol del propietario.");
  await withRetry(() =>
    updateDoc(doc(db, `organizations/${safeOrgId}/members`, targetUid), { role })
  );
}

export async function removeOrganizationMember(
  orgId: string,
  ownerUid: string,
  memberUid: string
): Promise<void> {
  const safeOrgId = safeId(orgId, "org");
  const targetUid = memberUid.trim();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(targetUid)) throw new Error("UID de miembro inválido.");
  if (targetUid === ownerUid) throw new Error("El propietario no puede quitarse de la organización.");
  const orgRef = doc(db, "organizations", safeOrgId);
  const memberRef = doc(db, `organizations/${safeOrgId}/members`, targetUid);
  await withRetry(() =>
    runTransaction(db, async (transaction) => {
      const orgSnap = await transaction.get(orgRef);
      if (!orgSnap.exists()) throw new Error("La organización no existe.");
      if (orgSnap.data().ownerId === targetUid) {
        throw new Error("El propietario no puede ser eliminado de la organización.");
      }
      const currentUids: string[] = Array.isArray(orgSnap.data().memberUids)
        ? orgSnap.data().memberUids.filter((value: unknown): value is string => typeof value === "string")
        : [];
      if (!currentUids.includes(targetUid)) return;
      const nextUids = currentUids.filter((uid: string) => uid !== targetUid);
      transaction.update(orgRef, {
        memberUids: nextUids,
        memberCount: nextUids.length,
        updatedAt: serverTimestamp(),
      });
      transaction.delete(memberRef);
    })
  );
}

export async function logAuditEvent(
  orgId: string,
  user: User,
  action: string,
  resourceType: string,
  resourceId: string,
  details?: string
): Promise<void> {
  const safeOrg = safeId(orgId, "org");
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, `organizations/${safeOrg}/auditLogs`, logId), {
      actorUid: user.uid,
      actorEmail: clampStr(user.email || "", 200),
      action: clampStr(action, 80),
      resourceType: clampStr(resourceType, 60),
      resourceId: clampStr(resourceId, 128),
      details: clampStr(details || "", 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging
  }
}

export async function loadAuditLogs(orgId: string): Promise<AuditLogEntry[]> {
  const safeOrg = safeId(orgId, "org");
  const q = query(
    collection(db, `organizations/${safeOrg}/auditLogs`),
    orderBy("createdAt", "desc"),
    limit(30)
  );
  const snap = await withRetry(() => getDocs(q));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      actorUid: String(data.actorUid || ""),
      actorEmail: String(data.actorEmail || ""),
      action: String(data.action || ""),
      resourceType: String(data.resourceType || ""),
      resourceId: String(data.resourceId || ""),
      details: data.details ? String(data.details) : undefined,
      createdAt: tsToIso(data.createdAt),
    };
  });
}

export async function incrementUsageMetric(
  orgId: string,
  metric:
    | "chatRequests"
    | "documentAnalyses"
    | "draftGenerations"
    | "researchQueries"
    | "semanticSearches"
    | "voiceMinutes"
    | "imageGenerations"
): Promise<void> {
  const safeOrg = safeId(orgId, "org");
  const monthKey = getCurrentMonthKey();
  const ref = doc(db, `organizations/${safeOrg}/usage`, monthKey);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        monthKey,
        chatRequests: metric === "chatRequests" ? 1 : 0,
        documentAnalyses: metric === "documentAnalyses" ? 1 : 0,
        draftGenerations: metric === "draftGenerations" ? 1 : 0,
        researchQueries: metric === "researchQueries" ? 1 : 0,
        semanticSearches: metric === "semanticSearches" ? 1 : 0,
        voiceMinutes: metric === "voiceMinutes" ? 1 : 0,
        imageGenerations: metric === "imageGenerations" ? 1 : 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        [metric]: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking usage metering
  }
}

export async function loadUsageSummary(orgId: string): Promise<UsageSummary | null> {
  const safeOrg = safeId(orgId, "org");
  const monthKey = getCurrentMonthKey();
  const snap = await withRetry(() => getDoc(doc(db, `organizations/${safeOrg}/usage`, monthKey)));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    monthKey: String(data.monthKey || monthKey),
    chatRequests: Number(data.chatRequests || 0),
    documentAnalyses: Number(data.documentAnalyses || 0),
    draftGenerations: Number(data.draftGenerations || 0),
    researchQueries: Number(data.researchQueries || 0),
    semanticSearches: Number(data.semanticSearches || 0),
    voiceMinutes: Number(data.voiceMinutes || 0),
    imageGenerations: Number(data.imageGenerations || 0),
    updatedAt: tsToIso(data.updatedAt),
  };
}

// -------------------------------------------------------------------
// Export All User Data (Ley N° 6534/20 Portability)
// -------------------------------------------------------------------
export async function exportAllUserCloudData(uid: string): Promise<Record<string, unknown>> {
  const output: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    uid,
    exportFormatVersion: 2,
  };
  const profileSnap = await getDoc(doc(db, `users/${uid}/profile`, "info"));
  output.profile = profileSnap.exists() ? profileSnap.data() : null;

  // Paginate instead of silently truncating collections at the first 500 records.
  const readOwnedCollection = async (path: string): Promise<Array<Record<string, unknown>>> => {
    const records: Array<Record<string, unknown>> = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | undefined;
    const pageSize = 400;

    while (true) {
      const source = collection(db, path);
      const pageQuery = cursor
        ? query(source, where("ownerId", "==", uid), startAfter(cursor), limit(pageSize))
        : query(source, where("ownerId", "==", uid), limit(pageSize));
      const snap = await getDocs(pageQuery);
      records.push(...snap.docs.map((item) => ({ ...item.data(), id: item.id })));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return records;
  };

  const chats = await readOwnedCollection(`users/${uid}/chats`);
  for (const chat of chats) {
    const chatId = String(chat.id);
    chat.messages = await readOwnedCollection(`users/${uid}/chats/${chatId}/messages`);
  }
  output.chats = chats;

  const documents = await readOwnedCollection(`users/${uid}/documents`);
  for (const legalDocument of documents) {
    const documentIdValue = String(legalDocument.id);
    legalDocument.qa = await readOwnedCollection(
      `users/${uid}/documents/${documentIdValue}/qa`
    );
  }
  output.documents = documents;

  for (const colName of ["drafts", "corpus", "researches", "visuals", "voiceSessions", "calculations"]) {
    output[colName] = await readOwnedCollection(`users/${uid}/${colName}`);
  }
  return output;
}

// -------------------------------------------------------------------
// Safe Account & Data Deletion (Client SDK + Re-auth if needed)
// -------------------------------------------------------------------
export async function deleteAllUserDataAndAccount(user: User): Promise<void> {
  const uid = user.uid;

  // Reauthenticate BEFORE any destructive operation. If Google rejects or the
  // user cancels, no Firestore or Storage data has been removed.
  await reauthenticateWithPopup(user, googleProvider);

  // Delete every chat page + its messages; never stop at the first 500 records.
  while (true) {
    const chatsSnap = await getDocs(
      query(collection(db, `users/${uid}/chats`), where("ownerId", "==", uid), limit(400))
    );
    if (chatsSnap.empty) break;
    for (const d of chatsSnap.docs) {
      await deleteUserChat(uid, d.id);
    }
    if (chatsSnap.docs.length < 400) break;
  }

  // Delete every document page, its QA subcollection, and any referenced Storage file.
  while (true) {
    const docsSnap = await getDocs(
      query(collection(db, `users/${uid}/documents`), where("ownerId", "==", uid), limit(400))
    );
    if (docsSnap.empty) break;
    for (const d of docsSnap.docs) {
      const sp = d.data().storagePath;
      await deleteUserDocument(uid, d.id, typeof sp === "string" ? sp : undefined);
    }
    if (docsSnap.docs.length < 400) break;
  }

  // Delete every visual page and its optional Storage file.
  while (true) {
    const visSnap = await getDocs(
      query(collection(db, `users/${uid}/visuals`), where("ownerId", "==", uid), limit(400))
    );
    if (visSnap.empty) break;
    for (const d of visSnap.docs) {
      const sp = d.data().storagePath;
      await deleteUserVisual(uid, d.id, typeof sp === "string" ? sp : undefined);
    }
    if (visSnap.docs.length < 400) break;
  }

  // Delete remaining flat subcollections
  for (const colName of ["drafts", "corpus", "researches", "voiceSessions", "calculations"]) {
    while (true) {
      const snap = await getDocs(
        query(collection(db, `users/${uid}/${colName}`), where("ownerId", "==", uid), limit(400))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.docs.length < 400) break;
    }
  }

  // Delete profile doc
  await deleteDoc(doc(db, `users/${uid}/profile`, "info")).catch(() => undefined);

  // Delete the authenticated Firebase account only after all owned data is removed.
  await deleteUser(user);
}
