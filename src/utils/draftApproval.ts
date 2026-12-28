export interface DraftApprovalContent {
  title: string;
  docType: string;
  city: string;
  content: string;
}

/**
 * SHA-256 fingerprint for the exact draft version submitted for self-declared approval.
 * This detects later content changes; it is not a digital signature or independent attestation.
 */
export async function createDraftContentHash(draft: DraftApprovalContent): Promise<string> {
  const payload = JSON.stringify([draft.title, draft.docType, draft.city, draft.content]);
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload)
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
