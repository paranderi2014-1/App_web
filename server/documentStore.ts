import type { IndexedDocumentChunk } from "./documentRag.ts";
import {
  MAX_CHUNKS_PER_DOCUMENT,
  MAX_DOCUMENTS_PER_QUERY,
  MAX_RETRIEVAL_CANDIDATES,
} from "../shared/documentLimits.ts";

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};
type FirestoreDocument = { name?: string; fields?: Record<string, FirestoreValue> };

function valueNumber(value?: FirestoreValue): number {
  if (!value) return Number.NaN;
  if (typeof value.doubleValue === "number") return value.doubleValue;
  if (typeof value.integerValue === "string") return Number(value.integerValue);
  return Number.NaN;
}
function valueString(value?: FirestoreValue): string {
  return typeof value?.stringValue === "string" ? value.stringValue : "";
}
function valueVector(value?: FirestoreValue): number[] {
  return (value?.arrayValue?.values ?? []).map(valueNumber);
}
function fail(message: string, status: number, code: string): never {
  const error = new Error(message) as Error & { status?: number; code?: string };
  error.status = status; error.code = code; throw error;
}
function firestoreBase(projectId: string, databaseId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

export async function loadCaseChunks(
  token: string,
  uid: string,
  documentIds: string[],
  expectedOrgId: string,
  projectId: string,
  databaseId: string,
  fetchImpl: typeof fetch = fetch
): Promise<IndexedDocumentChunk[]> {
  const ids = [...new Set(documentIds)];
  if (!token || !uid || !projectId || ids.length < 1 || ids.length > MAX_DOCUMENTS_PER_QUERY ||
      ids.some((id) => !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) {
    fail("La selección de documentos no es válida.", 400, "DOCUMENT_IDS_INVALID");
  }
  const base = firestoreBase(projectId, databaseId);
  const documents: Array<{ id: string; fileName: string; caseId: string }> = [];
  for (const id of ids) {
    const response = await fetchImpl(`${base}/users/${encodeURIComponent(uid)}/documents/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (response.status === 401) fail("Tu sesión expiró. Vuelve a iniciar sesión.", 401, "AUTH_TOKEN_INVALID");
    if (response.status === 403 || response.status === 404) fail("No tienes acceso a uno de los documentos seleccionados.", 403, "DOCUMENT_FORBIDDEN");
    if (!response.ok) fail("Firestore no está disponible para recuperar el expediente.", 503, "DOCUMENT_STORE_UNAVAILABLE");
    const doc = await response.json() as FirestoreDocument;
    const fields = doc.fields ?? {};
    if (valueString(fields.ownerId) !== uid || valueString(fields.orgId) !== expectedOrgId) fail("El documento no pertenece al usuario y organización autenticados.", 403, "DOCUMENT_FORBIDDEN");
    const caseFields = fields.caseMetadata?.mapValue?.fields ?? {};
    documents.push({ id, fileName: valueString(fields.fileName) || id, caseId: valueString(caseFields.caseId).trim() });
  }
  // A docket number is not a unique key across courts or jurisdictions.
  // Multi-document RAG is allowed only when every record carries the same stable caseId.
  const caseIds = new Set(documents.map((doc) => doc.caseId).filter(Boolean));
  if (documents.length > 1 && (caseIds.size !== 1 || documents.some((doc) => !doc.caseId))) {
    fail("Los documentos seleccionados no pertenecen al mismo expediente identificado por caseId.", 422, "CASE_DOCUMENTS_MISMATCH");
  }

  const chunks: IndexedDocumentChunk[] = [];
  for (const document of documents) {
    const url = `${base}/users/${encodeURIComponent(uid)}/documents/${encodeURIComponent(document.id)}/chunks?pageSize=${MAX_CHUNKS_PER_DOCUMENT}&orderBy=chunkIndex`;
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    if (response.status === 401) fail("Tu sesión expiró. Vuelve a iniciar sesión.", 401, "AUTH_TOKEN_INVALID");
    if (response.status === 403 || response.status === 404) fail("No tienes acceso al índice documental solicitado.", 403, "DOCUMENT_FORBIDDEN");
    if (!response.ok) fail("No se pudo recuperar el índice documental desde Firestore.", 503, "DOCUMENT_STORE_UNAVAILABLE");
    const payload = await response.json() as { documents?: FirestoreDocument[] };
    for (const item of payload.documents ?? []) {
      const fields = item.fields ?? {};
      const vector = valueVector(fields.embedding);
      const text = valueString(fields.text);
      const chunkIndex = valueNumber(fields.chunkIndex);
      if (valueString(fields.ownerId) !== uid || valueString(fields.orgId) !== expectedOrgId || !text || text.length > 6000 ||
          !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_CHUNKS_PER_DOCUMENT ||
          vector.length !== 768 || vector.some((value) => !Number.isFinite(value))) continue;
      chunks.push({
        id: item.name?.split("/").pop() || `chunk-${chunks.length}`,
        chunkIndex,
        text,
        location: `${document.fileName} · ${valueString(fields.location) || "Ubicación no identificada"}`.slice(0, 160),
        embedding: vector,
      });
    }
  }
  if (chunks.length === 0) fail("Los documentos seleccionados no tienen un índice RAG disponible. Reconstruye el índice antes de consultar.", 409, "DOCUMENT_NOT_INDEXED");
  return chunks.slice(0, MAX_RETRIEVAL_CANDIDATES);
}
