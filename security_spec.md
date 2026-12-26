# Security Specification — Lex IA Paraguay Firestore Rules

## 1. Data Invariants
- All legal records (`profile`, `chats`, `messages`, `documents`, `drafts`, `corpus`) live strictly inside `/users/{userId}/...`.
- Only the authenticated, email-verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) can read, list, create, update, or delete their own records.
- Every `ownerId` / `uid` field must match `request.auth.uid` on create and remain immutable on update.
- `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
- No shadow/unknown fields are allowed on create (`hasOnly`) or update (`affectedKeys().hasOnly()`).
- Messages inside `/users/{userId}/chats/{chatId}/messages/{messageId}` require the parent chat thread to exist (`exists(...)`) and belong to `request.auth.uid`.
- All strings enforce explicit `.size()` bounds; all arrays enforce bounded lengths and first-element type validation.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/u1/drafts/d1`.
2. **Cross-user read** of `/users/u2/profile/info` by `u1`.
3. **Cross-user list** scraping `/users/u2/documents` by `u1`.
4. **Unverified email write** creating `/users/u1/drafts/d1` with `email_verified: false`.
5. **Identity spoofing on create**: `ownerId: "u2"` inside `/users/u1/drafts/d1`.
6. **Shadow/ghost field on create**: adding `isAdmin: true` to `/users/u1/profile/info`.
7. **Shadow/ghost field on update**: updating `title` and `verified: true` on `/users/u1/drafts/d1`.
8. **Immutable field tampering**: modifying `ownerId` or `createdAt` during update of `/users/u1/chats/c1`.
9. **Client-forged timestamp**: setting `createdAt` to a past timestamp instead of `request.time`.
10. **ID poisoning**: creating a document with ID exceeding 128 chars or containing special chars (`../bad!`).
11. **Oversized payload / array**: `content` exceeding 50,000 chars or `partes` array exceeding 50 items.
12. **Orphaned message write**: creating `/users/u1/chats/nonexistent/messages/m1` without an existing parent chat document.
