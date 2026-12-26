/**
 * Automated Firebase Storage Security Rules Test Suite (requires Java 11+ & Firebase Local Emulator Suite).
 * Run locally with:
 *   firebase emulators:exec --only storage "node --import tsx --test storage.rules.test.ts"
 */
import test, { before, after, beforeEach } from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";

let testEnv: RulesTestEnvironment;

const USER_A = "user_alpha_001";
const USER_B = "user_beta_002";
const USER_UNVERIFIED = "user_unverified_003";

before(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), "storage.rules"), "utf-8");
  testEnv = await initializeTestEnvironment({
    projectId: "lex-ia-paraguay-test",
    storage: {
      rules,
      host: "127.0.0.1",
      port: 9199,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearStorage();
});

after(async () => {
  await testEnv.cleanup();
});

function storageA() {
  return testEnv.authenticatedContext(USER_A, { email: "a@estudio.py", email_verified: true }).storage();
}
function storageB() {
  return testEnv.authenticatedContext(USER_B, { email: "b@estudio.py", email_verified: true }).storage();
}
function storageUnverified() {
  return testEnv.authenticatedContext(USER_UNVERIFIED, { email: "u@estudio.py", email_verified: false }).storage();
}
function storageAnon() {
  return testEnv.unauthenticatedContext().storage();
}

test("unauthenticated and unverified users cannot upload or read any file", async () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  await assertFails(uploadBytes(ref(storageAnon(), `users/${USER_A}/documents/d1/test.pdf`), pdf, { contentType: "application/pdf" }));
  await assertFails(uploadBytes(ref(storageUnverified(), `users/${USER_UNVERIFIED}/documents/d1/test.pdf`), pdf, { contentType: "application/pdf" }));
});

test("owner can upload, download, and delete valid PDF expediente; user B is blocked", async () => {
  const sA = storageA();
  const sB = storageB();
  const docPath = `users/${USER_A}/documents/doc_1/contrato.pdf`;
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);

  await assertSucceeds(uploadBytes(ref(sA, docPath), pdf, { contentType: "application/pdf" }));
  await assertSucceeds(getBytes(ref(sA, docPath)));

  // Cross-user isolation
  await assertFails(getBytes(ref(sB, docPath)));
  await assertFails(uploadBytes(ref(sB, docPath), pdf, { contentType: "application/pdf" }));
  await assertFails(deleteObject(ref(sB, docPath)));

  await assertSucceeds(deleteObject(ref(sA, docPath)));
});

test("disallowed MIME types and oversized documents/visuals are rejected", async () => {
  const sA = storageA();
  await assertFails(
    uploadBytes(ref(sA, `users/${USER_A}/documents/doc_2/evil.exe`), new Uint8Array([0x4d, 0x5a]), {
      contentType: "application/octet-stream",
    })
  );
  await assertFails(
    uploadBytes(ref(sA, `users/${USER_A}/visuals/v1.svg`), new Uint8Array([0x3c, 0x73, 0x76, 0x67]), {
      contentType: "image/svg+xml",
    })
  );
  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await assertSucceeds(
    uploadBytes(ref(sA, `users/${USER_A}/visuals/v1.png`), validPng, {
      contentType: "image/png",
    })
  );

  // Oversized PDF (> 20 MiB) and oversized PNG (> 10 MiB) MUST fail
  const bigPdf = new Uint8Array(20 * 1024 * 1024 + 1024);
  bigPdf.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  await assertFails(
    uploadBytes(ref(sA, `users/${USER_A}/documents/doc_big/big.pdf`), bigPdf, {
      contentType: "application/pdf",
    })
  );

  const bigPng = new Uint8Array(10 * 1024 * 1024 + 1024);
  bigPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await assertFails(
    uploadBytes(ref(sA, `users/${USER_A}/visuals/big.png`), bigPng, {
      contentType: "image/png",
    })
  );
});
