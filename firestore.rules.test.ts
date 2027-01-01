/**
 * Automated Firestore Security Rules Test Suite (requires Java 11+ & Firebase Local Emulator Suite).
 * Run locally with:
 *   firebase emulators:exec --only firestore "node --import tsx --test firestore.rules.test.ts"
 */
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, deleteDoc, where, writeBatch } from "firebase/firestore";

let testEnv: RulesTestEnvironment;

const USER_A = "user_alpha_001";
const USER_B = "user_beta_002";
const USER_UNVERIFIED = "user_unverified_003";
const ORG_A = "org_estudio_a";

before(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf-8");
  testEnv = await initializeTestEnvironment({
    projectId: "lex-ia-paraguay-test",
    firestore: {
      rules,
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

function ctxA() {
  return testEnv.authenticatedContext(USER_A, { email: "a@estudio.py", email_verified: true });
}
function ctxB() {
  return testEnv.authenticatedContext(USER_B, { email: "b@estudio.py", email_verified: true });
}
function ctxUnverified() {
  return testEnv.authenticatedContext(USER_UNVERIFIED, { email: "u@estudio.py", email_verified: false });
}
function ctxAnon() {
  return testEnv.unauthenticatedContext();
}

test("unauthenticated users cannot read or write any collection", async () => {
  const db = ctxAnon().firestore();
  await assertFails(getDoc(doc(db, `users/${USER_A}/profile/info`)));
  await assertFails(setDoc(doc(db, `users/${USER_A}/drafts/d1`), { ownerId: USER_A, title: "x" }));
  await assertFails(getDoc(doc(db, `organizations/${ORG_A}`)));
});

test("users with unverified email are denied all operations", async () => {
  const db = ctxUnverified().firestore();
  await assertFails(
    setDoc(doc(db, `users/${USER_UNVERIFIED}/profile/info`), {
      uid: USER_UNVERIFIED,
      displayName: "Sin Verificar",
      email: "u@estudio.py",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test("user A can CRUD own profile, draft, research, and calculation; user B is strictly isolated", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  await assertSucceeds(
    setDoc(doc(dbA, `users/${USER_A}/profile/info`), {
      uid: USER_A,
      displayName: "Abog. Alpha",
      email: "a@estudio.py",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(dbA, `users/${USER_A}/profile/info`)));
  await assertFails(getDoc(doc(dbB, `users/${USER_A}/profile/info`)));

  const draftRefA = doc(dbA, `users/${USER_A}/drafts/dr1`);
  await assertSucceeds(
    setDoc(draftRefA, {
      ownerId: USER_A,
      orgId: `personal_${USER_A}`,
      title: "Demanda civil",
      docType: "Demanda ordinaria civil",
      city: "Asunción",
      content: "Contenido de prueba",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // User B cannot read, update, or delete User A's draft
  await assertFails(getDoc(doc(dbB, `users/${USER_A}/drafts/dr1`)));
  await assertFails(updateDoc(doc(dbB, `users/${USER_A}/drafts/dr1`), { title: "Hack", updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(dbB, `users/${USER_A}/drafts/dr1`)));

  // User A can update and delete own draft
  await assertSucceeds(updateDoc(draftRefA, { title: "Demanda editada", updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(draftRefA));
});

test("draft workflow metadata and immutable version subcollection are owner-scoped", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();
  const draftRef = doc(dbA, `users/${USER_A}/drafts/workflow1`);
  const versionRef = doc(dbA, `users/${USER_A}/drafts/workflow1/versions/dv-1`);
  const batch = writeBatch(dbA);

  batch.set(draftRef, {
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    title: "Demanda civil",
    docType: "Demanda ordinaria",
    city: "Asunción",
    content: "Contenido del borrador",
    versionNumber: 1,
    versions: [{
      id: "dv-1",
      versionNumber: 1,
      title: "Demanda civil",
      docType: "Demanda ordinaria",
      city: "Asunción",
      content: "Contenido del borrador",
      createdAt: new Date().toISOString(),
      createdByUid: "local",
      createdByEmail: "",
      changeSummary: "Versión inicial",
    }],
    reviewStatus: "draft",
    auditTrail: [{
      id: "da-1",
      action: "created",
      actorUid: "local",
      actorEmail: "",
      details: "Creación inicial",
      createdAt: new Date().toISOString(),
    }],
    legalTrace: { policyVersion: "v1" },
    sources: [{ url: "https://www.bacn.gov.py/leyes-paraguayas" }],
    sourceWarning: "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(versionRef, {
    id: "dv-1",
    versionNumber: 1,
    title: "Demanda civil",
    docType: "Demanda ordinaria",
    city: "Asunción",
    content: "Contenido del borrador",
    createdAt: new Date().toISOString(),
    createdByUid: "local",
    createdByEmail: "",
    changeSummary: "Versión inicial",
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    draftId: "workflow1",
  });
  await assertSucceeds(batch.commit());

  await assertFails(getDoc(doc(dbB, `users/${USER_A}/drafts/workflow1/versions/dv-1`)));
  await assertFails(updateDoc(versionRef, { changeSummary: "Alterada" }));
  await assertFails(updateDoc(draftRef, {
    reviewStatus: "approved",
    approval: {
      approvedAt: new Date().toISOString(),
      approvedByUid: USER_B,
      approvedByEmail: "b@estudio.py",
      approvedByName: "Usuario B",
      professionalRegistration: "42.293",
      declaration: "Aprobación",
      versionNumber: 1,
    },
    updatedAt: serverTimestamp(),
  }));
});

test("atomic chat + message creation succeeds via batch and blocks orphan messages", async () => {
  const dbA = ctxA().firestore();
  const chatRef = doc(dbA, `users/${USER_A}/chats/chat1`);
  const msgRef = doc(dbA, `users/${USER_A}/chats/chat1/messages/m1`);

  // Orphan message without parent chat MUST fail
  await assertFails(
    setDoc(msgRef, {
      ownerId: USER_A,
      orgId: `personal_${USER_A}`,
      role: "user",
      content: "Huérfano",
      orderIndex: 0,
      createdAt: serverTimestamp(),
    })
  );

  // Atomic batch creating chat + message MUST succeed
  const batch = writeBatch(dbA);
  batch.set(chatRef, {
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    title: "Consulta laboral",
    role: "laboral",
    messageCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(msgRef, {
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    role: "user",
    content: "¿Cómo se calcula el preaviso?",
    orderIndex: 0,
    createdAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());
});

test("organization isolation blocks cross-org access and protects auditLogs immutability", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  const batch = writeBatch(dbA);
  batch.set(doc(dbA, `organizations/${ORG_A}`), {
    ownerId: USER_A,
    name: "Estudio Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Titular A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  assert.equal((await getDoc(doc(dbA, `organizations/${ORG_A}`))).exists(), true);
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}`)));
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_A}`)));

  // Audit logs are create-only & immutable
  const logRef = doc(dbA, `organizations/${ORG_A}/auditLogs/log1`);
  await assertSucceeds(
    setDoc(logRef, {
      actorUid: USER_A,
      actorEmail: "a@estudio.py",
      action: "CREATE",
      resourceType: "draft",
      resourceId: "dr1",
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(updateDoc(logRef, { action: "TAMPERED" }));
  await assertFails(deleteDoc(logRef));
});


test("caseId is accepted as stable case identity and bounded", async () => {
  const dbA = ctxA().firestore();
  const validRef = doc(dbA, `users/${USER_A}/documents/case_id_valid`);
  await assertSucceeds(setDoc(validRef, {
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    fileName: "Expediente",
    mimeType: "application/x-lexia-case",
    sizeBytes: 0,
    titulo: "Expediente",
    tipoDocumento: "Expediente",
    resumenEjecutivo: "Registro principal",
    partes: [],
    montosYPlazos: [],
    normasAplicables: [],
    recomendaciones: [],
    fechasClave: [],
    riesgosDetectados: [],
    caseMetadata: { caseId: "case-uuid-123", caseNumber: "123/2026", status: "activo", tasks: [] },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  const invalidRef = doc(dbA, `users/${USER_A}/documents/case_id_invalid`);
  await assertFails(setDoc(invalidRef, {
    ownerId: USER_A,
    orgId: `personal_${USER_A}`,
    fileName: "Expediente",
    mimeType: "application/x-lexia-case",
    sizeBytes: 0,
    titulo: "Expediente",
    tipoDocumento: "Expediente",
    resumenEjecutivo: "Registro principal",
    partes: [],
    montosYPlazos: [],
    normasAplicables: [],
    recomendaciones: [],
    fechasClave: [],
    riesgosDetectados: [],
    caseMetadata: { caseId: "x".repeat(161), caseNumber: "124/2026", status: "activo", tasks: [] },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
});

test("caseId cannot be changed after first assignment", async () => {
  const dbA = ctxA().firestore();
  const ref = doc(dbA, `users/${USER_A}/documents/case_id_immutable`);
  await assertSucceeds(setDoc(ref, {
    ownerId: USER_A, orgId: `personal_${USER_A}`, fileName: "Expediente",
    mimeType: "application/x-lexia-case", sizeBytes: 0, titulo: "Expediente",
    tipoDocumento: "Expediente", resumenEjecutivo: "Registro principal",
    partes: [], montosYPlazos: [], normasAplicables: [], recomendaciones: [],
    fechasClave: [], riesgosDetectados: [],
    caseMetadata: { caseId: "case-original-123", caseNumber: "1/2026", status: "activo", tasks: [] },
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(ref, {
    caseMetadata: { caseId: "case-substituted-456", caseNumber: "1/2026", status: "activo", tasks: [] },
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(ref, {
    caseMetadata: { caseNumber: "1/2026", status: "activo", tasks: [] },
    updatedAt: serverTimestamp(),
  }));
});
test("user isolation: a second authenticated user cannot update another user's case", async () => {
  const dbA = ctxA().firestore();
  const ref = doc(dbA, `users/${USER_A}/documents/two_user_case`);
  await assertSucceeds(setDoc(ref, {
    ownerId: USER_A, orgId: `personal_${USER_A}`, fileName: "Expediente",
    mimeType: "application/x-lexia-case", sizeBytes: 0, titulo: "Expediente",
    tipoDocumento: "Expediente", resumenEjecutivo: "Registro principal",
    partes: [], montosYPlazos: [], normasAplicables: [], recomendaciones: [],
    fechasClave: [], riesgosDetectados: [],
    caseMetadata: { caseId: "owner-a-case", caseNumber: "77/2026", status: "activo", tasks: [] },
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
  const dbB = ctxB().firestore();
  const foreignRef = doc(dbB, `users/${USER_A}/documents/two_user_case`);
  await assertFails(getDoc(foreignRef));
  await assertFails(updateDoc(foreignRef, {
    titulo: "Modificado por otro usuario", updatedAt: serverTimestamp(),
  }));
});
test("oversized document array elements are rejected", async () => {
  const dbA = ctxA().firestore();
  await assertFails(
    setDoc(doc(dbA, `users/${USER_A}/documents/doc_bad`), {
      ownerId: USER_A,
      orgId: `personal_${USER_A}`,
      fileName: "test.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100,
      titulo: "Test",
      tipoDocumento: "Contrato",
      resumenEjecutivo: "Resumen",
      partes: ["x".repeat(500)], // Exceeds maxElemLen 400
      montosYPlazos: [],
      normasAplicables: [],
      recomendaciones: [],
      fechasClave: [],
      riesgosDetectados: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test("organization membership revocation immediately blocks former member and prevents role escalation", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  const createBatch = writeBatch(dbA);
  createBatch.set(doc(dbA, `organizations/${ORG_A}`), {
    ownerId: USER_A,
    name: "Estudio Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  createBatch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Titular A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(createBatch.commit());

  // Owner adds User B as abogado atomically with memberUids/memberCount
  const memberBRef = doc(dbA, `organizations/${ORG_A}/members/${USER_B}`);
  const addBatch = writeBatch(dbA);
  addBatch.set(memberBRef, {
    uid: USER_B,
    email: "b@estudio.py",
    displayName: "Abog. Beta",
    role: "abogado",
    joinedAt: serverTimestamp(),
  });
  addBatch.update(doc(dbA, `organizations/${ORG_A}`), {
    memberUids: [USER_A, USER_B],
    memberCount: 2,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(addBatch.commit());

  // Active member B can read org & own membership, CANNOT escalate self to admin/owner or rename org
  await assertSucceeds(getDoc(doc(dbB, `organizations/${ORG_A}`)));
  await assertFails(updateDoc(doc(dbB, `organizations/${ORG_A}`), { name: "Secuestrado", updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_B}`), { role: "admin" }));
  await assertFails(updateDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_B}`), { role: "owner" }));

  // Non-atomic delete leaving User B in memberUids MUST FAIL
  await assertFails(deleteDoc(memberBRef));

  // Atomic removal of member doc + memberUids -> access is revoked immediately
  const revokeBatch = writeBatch(dbA);
  revokeBatch.delete(memberBRef);
  revokeBatch.update(doc(dbA, `organizations/${ORG_A}`), {
    memberUids: [USER_A],
    memberCount: 1,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(revokeBatch.commit());
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}`)));
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_B}`)));
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}/auditLogs/log1`)));
});

test("organization usage counters reject negative values", async () => {
  const dbA = ctxA().firestore();
  const batch = writeBatch(dbA);
  batch.set(doc(dbA, `organizations/${ORG_A}`), {
    ownerId: USER_A,
    name: "Estudio Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Titular A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());

  await assertFails(
    setDoc(doc(dbA, `organizations/${ORG_A}/usage/2026-12`), {
      monthKey: "2026-12",
      chatRequests: -5,
      documentAnalyses: 0,
      draftGenerations: 0,
      researchQueries: 0,
      semanticSearches: 0,
      voiceMinutes: 0,
      imageGenerations: 0,
      updatedAt: serverTimestamp(),
    })
  );

  await assertSucceeds(
    setDoc(doc(dbA, `organizations/${ORG_A}/usage/2026-12`), {
      monthKey: "2026-12",
      chatRequests: 1,
      documentAnalyses: 0,
      draftGenerations: 0,
      researchQueries: 0,
      semanticSearches: 0,
      voiceMinutes: 0,
      imageGenerations: 0,
      updatedAt: serverTimestamp(),
    })
  );
  // Usage counters MUST be monotonic (cannot decrease)
  await assertFails(
    updateDoc(doc(dbA, `organizations/${ORG_A}/usage/2026-12`), {
      chatRequests: 0,
      updatedAt: serverTimestamp(),
    })
  );
});

test("personal workspace ID squatting and admin downgrading owner are blocked", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  // User A cannot squat on personal_${USER_B}
  const squatBatch = writeBatch(dbA);
  squatBatch.set(doc(dbA, `organizations/personal_${USER_B}`), {
    ownerId: USER_A,
    name: "Squatted",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  squatBatch.set(doc(dbA, `organizations/personal_${USER_B}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertFails(squatBatch.commit());

  // User A creates ORG_A and promotes User B to admin
  const createBatch = writeBatch(dbA);
  createBatch.set(doc(dbA, `organizations/${ORG_A}`), {
    ownerId: USER_A,
    name: "Estudio Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  createBatch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Owner A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(createBatch.commit());

  const addAdminBatch = writeBatch(dbA);
  addAdminBatch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_B}`), {
    uid: USER_B,
    email: "b@estudio.py",
    displayName: "Admin B",
    role: "admin",
    joinedAt: serverTimestamp(),
  });
  addAdminBatch.update(doc(dbA, `organizations/${ORG_A}`), {
    memberUids: [USER_A, USER_B],
    memberCount: 2,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(addAdminBatch.commit());

  // Admin B MUST NOT downgrade or remove Owner A
  await assertFails(
    updateDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_A}`), {
      role: "lectura",
    })
  );
  await assertFails(deleteDoc(doc(dbB, `organizations/${ORG_A}/members/${USER_A}`)));
  // Admin B CAN rename org keeping owner present
  await assertSucceeds(
    updateDoc(doc(dbB, `organizations/${ORG_A}`), {
      name: "Estudio Alpha Asociados",
      memberUids: [USER_A, USER_B],
      memberCount: 2,
      updatedAt: serverTimestamp(),
    })
  );
  // Admin B CANNOT drop owner from memberUids
  await assertFails(
    updateDoc(doc(dbB, `organizations/${ORG_A}`), {
      memberUids: [USER_B],
      memberCount: 1,
      updatedAt: serverTimestamp(),
    })
  );
});

test("organization list queries succeed for active members and fail for revoked members even if still in memberUids", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  const createBatch = writeBatch(dbA);
  createBatch.set(doc(dbA, `organizations/${ORG_A}`), {
    ownerId: USER_A,
    name: "Estudio Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  createBatch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_A}`), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Owner A",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(createBatch.commit());

  // Add B to members AND memberUids atomically
  const addBBatch = writeBatch(dbA);
  addBBatch.set(doc(dbA, `organizations/${ORG_A}/members/${USER_B}`), {
    uid: USER_B,
    email: "b@estudio.py",
    displayName: "Abog. B",
    role: "abogado",
    joinedAt: serverTimestamp(),
  });
  addBBatch.update(doc(dbA, `organizations/${ORG_A}`), {
    memberUids: [USER_A, USER_B],
    memberCount: 2,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(addBBatch.commit());

  // Active members A and B can list their organizations
  const listA = await assertSucceeds(
    getDocs(query(collection(dbA, "organizations"), where("memberUids", "array-contains", USER_A)))
  );
  assert.equal(listA.size, 1);

  const listBActive = await assertSucceeds(
    getDocs(query(collection(dbB, "organizations"), where("memberUids", "array-contains", USER_B)))
  );
  assert.equal(listBActive.size, 1);

  // Non-atomic delete WITHOUT removing B from memberUids is BLOCKED by rules
  await assertFails(deleteDoc(doc(dbA, `organizations/${ORG_A}/members/${USER_B}`)));

  // Atomic removal of B from members + memberUids
  const revokeBBatch = writeBatch(dbA);
  revokeBBatch.delete(doc(dbA, `organizations/${ORG_A}/members/${USER_B}`));
  revokeBBatch.update(doc(dbA, `organizations/${ORG_A}`), {
    memberUids: [USER_A],
    memberCount: 1,
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(revokeBBatch.commit());

  // Revoked member B sees ZERO orgs on list AND gets PERMISSION_DENIED on get
  const listBRevoked = await assertSucceeds(
    getDocs(query(collection(dbB, "organizations"), where("memberUids", "array-contains", USER_B)))
  );
  assert.equal(listBRevoked.size, 0);
  await assertFails(getDoc(doc(dbB, `organizations/${ORG_A}`)));
});

test("user-owned collection list queries enforce ownerId filter and block cross-user listing", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();

  await assertSucceeds(
    setDoc(doc(dbA, `users/${USER_A}/drafts/d1`), {
      ownerId: USER_A,
      orgId: `personal_${USER_A}`,
      title: "Escrito A",
      docType: "Demanda",
      city: "Asunción",
      content: "Contenido",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  const okList = await assertSucceeds(
    getDocs(query(collection(dbA, `users/${USER_A}/drafts`), where("ownerId", "==", USER_A)))
  );
  assert.equal(okList.size, 1);

  await assertFails(
    getDocs(query(collection(dbB, `users/${USER_A}/drafts`), where("ownerId", "==", USER_A)))
  );
});

test("first-login bootstrap creates profile, personal org, law firm org, and memberships without permission errors", async () => {
  const dbA = ctxA().firestore();
  const dbB = ctxB().firestore();
  const personalOrgIdA = `personal_${USER_A}`;
  const personalOrgRefA = doc(dbA, "organizations", personalOrgIdA);

  // 1. Checking non-existent own personal workspace MUST succeed with exists() === false (exact ensurePersonalOrganization flow)
  const preSnap = await assertSucceeds(getDoc(personalOrgRefA));
  assert.equal(preSnap.exists(), false);

  // User B MUST NOT probe User A's non-existent personal workspace or arbitrary non-existent orgs
  await assertFails(getDoc(doc(dbB, "organizations", personalOrgIdA)));
  await assertFails(getDoc(doc(dbA, "organizations", "org_does_not_exist")));

  // 2. Profile creation & update (exact ensureUserProfile + updateUserDisplayName flow)
  const profileRefA = doc(dbA, `users/${USER_A}/profile`, "info");
  const profilePre = await assertSucceeds(getDoc(profileRefA));
  assert.equal(profilePre.exists(), false);
  await assertSucceeds(
    setDoc(profileRefA, {
      uid: USER_A,
      displayName: "Abog. Alpha",
      email: "a@estudio.py",
      photoURL: "",
      defaultOrgId: personalOrgIdA,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(profileRefA, {
      displayName: "Abog. Alpha Actualizado",
      updatedAt: serverTimestamp(),
    })
  );

  // 3. Personal org + owner membership atomic batch
  const personalBatch = writeBatch(dbA);
  personalBatch.set(personalOrgRefA, {
    ownerId: USER_A,
    name: "Estudio personal de Abog. Alpha",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  personalBatch.set(doc(dbA, `organizations/${personalOrgIdA}/members`, USER_A), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Abog. Alpha",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(personalBatch.commit());
  const postSnap = await assertSucceeds(getDoc(personalOrgRefA));
  assert.equal(postSnap.exists(), true);

  // 4. Law firm org + owner membership atomic batch (exact createLawFirmOrganization flow)
  const firmOrgId = `org_${USER_A.slice(0, 8)}_${Date.now()}`;
  const firmBatch = writeBatch(dbA);
  firmBatch.set(doc(dbA, "organizations", firmOrgId), {
    ownerId: USER_A,
    name: "Estudio Jurídico Alpha & Asociados",
    plan: "gratuito",
    memberCount: 1,
    memberUids: [USER_A],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  firmBatch.set(doc(dbA, `organizations/${firmOrgId}/members`, USER_A), {
    uid: USER_A,
    email: "a@estudio.py",
    displayName: "Abog. Alpha",
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  await assertSucceeds(firmBatch.commit());

  // 5. loadUserOrganizations & loadOrgMembers succeed
  const orgsSnap = await assertSucceeds(
    getDocs(query(collection(dbA, "organizations"), where("memberUids", "array-contains", USER_A)))
  );
  assert.equal(orgsSnap.size, 2);
  const membersSnap = await assertSucceeds(getDocs(collection(dbA, `organizations/${firmOrgId}/members`)));
  assert.equal(membersSnap.size, 1);

  // User B remains strictly blocked from User A's personal & firm orgs
  await assertFails(getDoc(doc(dbB, "organizations", personalOrgIdA)));
  await assertFails(getDoc(doc(dbB, "organizations", firmOrgId)));
  await assertFails(getDocs(collection(dbB, `organizations/${firmOrgId}/members`)));
});

