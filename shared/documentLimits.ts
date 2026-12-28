/** RAG limits shared by client and server, in sync with firestore.rules. */
export const MAX_DOCUMENT_CHARS = 120_000;
export const MAX_CHUNKS_PER_DOCUMENT = 60;
export const MAX_DOCUMENTS_PER_QUERY = 8;
export const MAX_RETRIEVAL_CANDIDATES = MAX_CHUNKS_PER_DOCUMENT * MAX_DOCUMENTS_PER_QUERY;
