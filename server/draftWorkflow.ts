import { createHash } from "node:crypto";
import { getApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import type { Express, Request, RequestHandler, Response } from "express";
import type { DocumentData, DocumentReference, Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import { ai, extractFullOutputText, extractSources } from "./gemini.ts";
import { isOfficialParaguayLegalSource } from "./legalSources.ts";
import { prepareDynamicLegalContext } from "./legalResearchEngine.ts";
import { buildLegalSafetyRulesBlock, LEGAL_SAFETY_POLICY_VERSION } from "./legalSafety.ts";
import type { AuthenticatedUser } from "./auth.ts";
import { getFirestoreDatabaseId } from "./auth.ts";

const DraftSaveSchema = z.object({
  title: z.string().trim().min(1).max(200),
  docType: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(120),
  content: z.string().min(1).max(50000),
  versionNumber: z.number().int().min(1).max(9999),
  changeSummary: z.string().trim().max(500).optional().default("Edición del escrito."),
  model: z.string().max(80).optional(),
  legalTrace: z.record(z.string(), z.unknown()).optional(),
  sources: z.array(z.record(z.string(), z.unknown())).max(10).optional(),
  sourceWarning: z.string().max(1000).optional(),
  versions: z.array(z.object({
    id: z.string().max(100).optional(),
    versionNumber: z.number().int().min(1).max(9999),
    title: z.string().max(200),
    docType: z.string().max(200),
    city: z.string().max(120),
    content: z.string().max(50000),
    createdAt: z.string().max(80).optional(),
    createdByUid: z.string().max(128).optional(),
    createdByEmail: z.string().max(200).optional(),
    changeSummary: z.string().max(500).optional(),
  })).max(250).optional(),
});

const DecisionSchema = z.object({
  decision: z.enum(["approved", "changes_requested", "rejected"]),
  versionNumber: z.number().int().min(1).max(9999),
  reason: z.string().trim().max(4000).optional().default(""),
  professionalRegistration: z.string().trim().max(80).optional().default(""),
  declaration: z.string().trim().max(2000).optional().default(""),
});

const ID_PATTERN = /^[A-Za-z0-9_-]{3,128}$/;
const APPROVER_ROLES = new Set(["owner", "abogado"]);
const db = () => getFirestore(getApp(), getFirestoreDatabaseId());

function actorOf(req: Request): AuthenticatedUser | null {
  return req.authUser ?? null;
}

function draftPath(uid: string, draftId: string) {
  return db().doc(`users/${uid}/drafts/${draftId}`);
}

function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function fail(res: Response, status: number, code: string, error: string) {
  res.status(status).json({ code, error });
}

function appendAudit(
  tx: Transaction,
  draftRef: DocumentReference<DocumentData>,
  actor: AuthenticatedUser,
  action: string,
  details: string,
  versionNumber?: number,
  reason?: string
) {
  const ref = draftRef.collection("workflowAudit").doc();
  tx.create(ref, {
    action,
    details: details.slice(0, 1000),
    ...(reason ? { reason: reason.slice(0, 4000) } : {}),
    ...(versionNumber ? { versionNumber } : {}),
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.name || actor.email,
    actorRole: actor.orgRole,
    createdAt: FieldValue.serverTimestamp(),
  });
}

function requireOwnedDraft(
  actor: AuthenticatedUser,
  data: DocumentData | undefined
): boolean {
  return Boolean(data && data.ownerId === actor.uid);
}

export function registerDraftWorkflowRoutes(
  app: Express,
  requireAuth: RequestHandler,
  standardRateLimit: RequestHandler,
  heavyRateLimit: RequestHandler
): void {
  app.post("/api/drafts/:draftId/workflow/save", requireAuth, standardRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    if (!actor || !ID_PATTERN.test(draftId)) {
      fail(res, 400, "DRAFT_ID_INVALID", "El identificador del escrito no es válido.");
      return;
    }
    const parsed = DraftSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "DRAFT_VALIDATION_ERROR", parsed.error.issues[0]?.message || "Los datos del escrito no son válidos.");
      return;
    }

    const input = parsed.data;
    const contentHash = hashContent(JSON.stringify({ title: input.title, docType: input.docType, city: input.city, content: input.content }));
    const ref = draftPath(actor.uid, draftId);
    const versionRef = ref.collection("versions").doc("server-v" + String(input.versionNumber).padStart(6, "0"));
    const auditRef = ref.collection("workflowAudit").doc();
    const legacyVersions = [...new Map((input.versions || [])
      .filter((version) => version.versionNumber < input.versionNumber && version.content.trim())
      .map((version) => [version.versionNumber, version] as const)).values()];
    const legacyVersionRefs = legacyVersions.map((version) =>
      ref.collection("versions").doc("server-v" + String(version.versionNumber).padStart(6, "0"))
    );
    try {
      await db().runTransaction(async (tx) => {
        const snapshots = await Promise.all([tx.get(ref), tx.get(versionRef), ...legacyVersionRefs.map((versionDoc) => tx.get(versionDoc))]);
        const [draftSnap, versionSnap] = snapshots;
        const legacySnapshots = snapshots.slice(2);
        const existing = draftSnap.exists ? draftSnap.data() : undefined;
        if (existing && !requireOwnedDraft(actor, existing)) {
          throw Object.assign(new Error("No tienes acceso a este escrito."), { status: 403, code: "DRAFT_FORBIDDEN" });
        }

        const currentVersion = Number(existing?.versionNumber || 0);
        const currentHash = String(existing?.contentHash || "");
        const actualExistingHash = existing ? hashContent(JSON.stringify({ title: existing.title, docType: existing.docType, city: existing.city, content: existing.content })) : "";
        const tamperedExisting = Boolean(existing && currentHash && actualExistingHash !== currentHash);
        const contentChanged = !existing || (currentHash ? currentHash !== contentHash : String(existing.content || "") !== input.content || String(existing.title || "") !== input.title || String(existing.docType || "") !== input.docType || String(existing.city || "") !== input.city);
        if (contentChanged && existing && input.versionNumber <= currentVersion) {
          throw Object.assign(new Error("El contenido cambió, pero el número de versión no avanzó. Guarda una nueva versión."), { status: 409, code: "VERSION_INCREMENT_REQUIRED" });
        }
        if (versionSnap.exists && String(versionSnap.get("contentHash") || "") !== contentHash) {
          throw Object.assign(new Error("Ya existe otra versión con ese número. Actualiza el historial antes de continuar."), { status: 409, code: "VERSION_CONFLICT" });
        }

        const now = FieldValue.serverTimestamp();
        legacyVersions.forEach((version, index) => {
          const legacySnap = legacySnapshots[index];
          const legacyHash = hashContent(JSON.stringify({ title: version.title, docType: version.docType, city: version.city, content: version.content }));
          if (legacySnap.exists) {
            if (legacySnap.get("contentHash") && String(legacySnap.get("contentHash")) !== legacyHash) {
              throw Object.assign(new Error("El historial contiene dos contenidos distintos para la misma versión."), { status: 409, code: "LEGACY_VERSION_CONFLICT" });
            }
            return;
          }
          tx.create(legacyVersionRefs[index], {
            versionNumber: version.versionNumber,
            title: version.title, docType: version.docType, city: version.city, content: version.content,
            contentHash: legacyHash,
            changeSummary: version.changeSummary || "Versión importada del historial anterior.",
            createdByUid: "", createdByEmail: "",
            claimedCreatedByUid: version.createdByUid || "",
            claimedCreatedByEmail: version.createdByEmail || "",
            createdAt: version.createdAt || now,
            migratedAt: now, migratedByUid: actor.uid,
            provenance: "legacy_client_unverified",
          });
        });
        if (!versionSnap.exists) {
          tx.create(versionRef, {
            versionNumber: input.versionNumber,
            title: input.title,
            docType: input.docType,
            city: input.city,
            content: input.content,
            contentHash,
            changeSummary: input.changeSummary,
            createdByUid: actor.uid,
            createdByEmail: actor.email,
            createdByName: actor.name || actor.email,
            createdAt: now,
          });
        }

        const nextStatus = contentChanged ? "draft" : String(existing?.reviewStatus || "draft");
        const parent: Record<string, unknown> = {
          ownerId: actor.uid,
          orgId: existing?.orgId || actor.orgId,
          title: input.title,
          docType: input.docType,
          city: input.city,
          content: input.content,
          versionNumber: input.versionNumber,
          contentHash,
          reviewStatus: nextStatus,
          updatedAt: now,
          ...(draftSnap.exists ? {} : { createdAt: now }),
        };
        if (input.model) parent.model = input.model;
        if (input.legalTrace) parent.legalTrace = input.legalTrace;
        if (input.sources) parent.sources = input.sources;
        if (input.sourceWarning !== undefined) parent.sourceWarning = input.sourceWarning;
        if (contentChanged) {
          parent.approval = FieldValue.delete();
          parent.latestAudit = FieldValue.delete();
          parent.reviewReason = FieldValue.delete();
          parent.submittedVersionNumber = FieldValue.delete();
          parent.resolvedVersionNumber = FieldValue.delete();
        }
        tx.set(ref, parent, { merge: true });

        tx.create(auditRef, {
          action: tamperedExisting ? "draft.integrity_recovery_version_created" : contentChanged ? (existing ? "draft.version_created" : "draft.created") : "draft.saved",
          details: tamperedExisting ? "Se detectó una alteración directa fuera del flujo. Se guardó una nueva versión íntegra; el contenido previo no se considera versión autenticada." : contentChanged ? input.changeSummary : "Se guardaron metadatos sin alterar el contenido de la versión.",
          integrityRecovery: tamperedExisting,
          ...(tamperedExisting ? { previousStoredHash: currentHash } : {}),
          versionNumber: input.versionNumber,
          contentHash,
          actorUid: actor.uid,
          actorEmail: actor.email,
          actorName: actor.name || actor.email,
          actorRole: actor.orgRole,
          createdAt: now,
        });
      });
      res.json({ ok: true, draftId, versionNumber: input.versionNumber, contentHash });
    } catch (error) {
      const err = error as Error & { status?: number; code?: string };
      fail(res, err.status || 503, err.code || "DRAFT_WORKFLOW_STORAGE_ERROR", err.message || "No se pudo guardar el flujo del escrito.");
    }
  });

  app.post("/api/drafts/:draftId/workflow/submit", requireAuth, standardRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    const versionNumber = Number(req.body?.versionNumber);
    if (!actor || !ID_PATTERN.test(draftId) || !Number.isInteger(versionNumber) || versionNumber < 1) {
      fail(res, 400, "SUBMISSION_INVALID", "La solicitud de revisión no contiene un identificador o versión válida.");
      return;
    }
    const ref = draftPath(actor.uid, draftId);
    try {
      await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!requireOwnedDraft(actor, snap.data())) {
          throw Object.assign(new Error("No tienes acceso a este escrito."), { status: 403, code: "DRAFT_FORBIDDEN" });
        }
        if (String(snap.get("orgId") || "") !== actor.orgId) {
          throw Object.assign(new Error("Selecciona el estudio al que pertenece este escrito para remitirlo a revisión."), { status: 403, code: "DRAFT_ORG_MISMATCH" });
        }
        const currentHash = hashContent(JSON.stringify({
          title: snap.get("title"), docType: snap.get("docType"), city: snap.get("city"), content: snap.get("content"),
        }));
        if (!snap.get("contentHash") || currentHash !== snap.get("contentHash")) {
          throw Object.assign(new Error("El contenido del escrito cambió fuera del circuito de versiones. Guarda una nueva versión antes de remitirlo."), { status: 409, code: "DRAFT_CONTENT_TAMPERED" });
        }
        if (Number(snap.get("versionNumber")) !== versionNumber) {
          throw Object.assign(new Error("La versión cambió. Guarda y vuelve a remitir el escrito."), { status: 409, code: "DRAFT_VERSION_STALE" });
        }
        const versionRef = ref.collection("versions").doc("server-v" + String(versionNumber).padStart(6, "0"));
        const versionSnap = await tx.get(versionRef);
        if (!versionSnap.exists || versionSnap.get("contentHash") !== snap.get("contentHash")) {
          throw Object.assign(new Error("No existe una versión íntegra para remitir a aprobación."), { status: 409, code: "DRAFT_VERSION_MISSING" });
        }
        tx.update(ref, {
          reviewStatus: "pending_approval",
          submittedVersionNumber: versionNumber,
          approval: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        appendAudit(tx, ref, actor, "draft.submitted_for_approval", "El escrito fue remitido para revisión profesional.", versionNumber);
      });
      res.json({ ok: true, reviewStatus: "pending_approval", versionNumber });
    } catch (error) {
      const err = error as Error & { status?: number; code?: string };
      fail(res, err.status || 503, err.code || "DRAFT_SUBMISSION_ERROR", err.message || "No se pudo remitir el escrito.");
    }
  });

  app.post("/api/drafts/:draftId/workflow/decision", requireAuth, standardRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    const parsed = DecisionSchema.safeParse(req.body);
    if (!actor || !ID_PATTERN.test(draftId) || !parsed.success) {
      fail(res, 400, "REVIEW_DECISION_INVALID", "La decisión profesional no contiene datos válidos.");
      return;
    }
    if (!APPROVER_ROLES.has(actor.orgRole)) {
      fail(res, 403, "REVIEWER_ROLE_REQUIRED", "Solo el titular o un miembro con rol de abogado puede resolver la revisión.");
      return;
    }
    const decision = parsed.data;
    if (decision.decision === "approved" && (!decision.professionalRegistration || !decision.declaration)) {
      fail(res, 400, "PROFESSIONAL_DECLARATION_REQUIRED", "La aprobación exige matrícula declarada y aceptación expresa de responsabilidad profesional.");
      return;
    }
    if (decision.decision !== "approved" && decision.reason.length < 10) {
      fail(res, 400, "REVIEW_REASON_REQUIRED", "Indica un motivo concreto de al menos 10 caracteres.");
      return;
    }

    const ref = draftPath(actor.uid, draftId);
    try {
      await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!requireOwnedDraft(actor, snap.data())) {
          throw Object.assign(new Error("No tienes acceso a este escrito."), { status: 403, code: "DRAFT_FORBIDDEN" });
        }
        if (String(snap.get("orgId") || "") !== actor.orgId) {
          throw Object.assign(new Error("La decisión debe registrarse desde el estudio al que pertenece este escrito."), { status: 403, code: "DRAFT_ORG_MISMATCH" });
        }
        const currentHash = hashContent(JSON.stringify({
          title: snap.get("title"), docType: snap.get("docType"), city: snap.get("city"), content: snap.get("content"),
        }));
        if (!snap.get("contentHash") || currentHash !== snap.get("contentHash")) {
          throw Object.assign(new Error("La versión fue alterada fuera del circuito de control. Debe guardarse y auditarse una nueva versión."), { status: 409, code: "DRAFT_CONTENT_TAMPERED" });
        }
        if (snap.get("reviewStatus") !== "pending_approval" || Number(snap.get("submittedVersionNumber")) !== decision.versionNumber || Number(snap.get("versionNumber")) !== decision.versionNumber) {
          throw Object.assign(new Error("La versión remitida ya no está pendiente o fue modificada. Debe remitirse nuevamente."), { status: 409, code: "REVIEW_VERSION_MISMATCH" });
        }
        const versionRef = ref.collection("versions").doc("server-v" + String(decision.versionNumber).padStart(6, "0"));
        const versionSnap = await tx.get(versionRef);
        if (!versionSnap.exists || versionSnap.get("contentHash") !== snap.get("contentHash")) {
          throw Object.assign(new Error("La versión a resolver no coincide con el historial íntegro."), { status: 409, code: "REVIEW_VERSION_INTEGRITY_ERROR" });
        }

        const approved = decision.decision === "approved";
        const now = FieldValue.serverTimestamp();
        const patch: Record<string, unknown> = {
          reviewStatus: decision.decision,
          updatedAt: now,
          reviewReason: decision.reason || "",
          resolvedVersionNumber: decision.versionNumber,
        };
        if (approved) {
          patch.approval = {
            approvedAt: new Date().toISOString(),
            approvedByUid: actor.uid,
            approvedByEmail: actor.email,
            approvedByName: actor.name || actor.email,
            professionalRegistration: decision.professionalRegistration,
            registrationVerification: "declarada_no_verificada",
            declaration: decision.declaration,
            versionNumber: decision.versionNumber,
            actorRole: actor.orgRole,
          };
        } else {
          patch.approval = FieldValue.delete();
        }
        tx.update(ref, patch);
        appendAudit(
          tx,
          ref,
          actor,
          decision.decision === "approved" ? "draft.approved" : decision.decision === "rejected" ? "draft.rejected" : "draft.changes_requested",
          approved ? "Aprobación profesional declarada para la versión remitida." : decision.reason,
          decision.versionNumber,
          decision.reason || undefined
        );
      });
      res.json({ ok: true, reviewStatus: decision.decision, versionNumber: decision.versionNumber });
    } catch (error) {
      const err = error as Error & { status?: number; code?: string };
      fail(res, err.status || 503, err.code || "REVIEW_DECISION_ERROR", err.message || "No se pudo registrar la decisión profesional.");
    }
  });

  app.delete("/api/drafts/:draftId/workflow", requireAuth, standardRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    if (!actor || !ID_PATTERN.test(draftId)) { fail(res, 400, "DRAFT_ID_INVALID", "El identificador del escrito no es válido."); return; }
    try {
      const ref = draftPath(actor.uid, draftId);
      const snap = await ref.get();
      if (!requireOwnedDraft(actor, snap.data())) { fail(res, 404, "DRAFT_NOT_FOUND", "No se encontró el escrito solicitado."); return; }
      await db().recursiveDelete(ref);
      res.json({ ok: true, deleted: true, draftId });
    } catch (error) {
      const err = error as Error & { message?: string };
      fail(res, 503, "DRAFT_DELETE_ERROR", err.message || "No se pudo eliminar el escrito y su historial.");
    }
  });
  app.get("/api/drafts/:draftId/workflow/history", requireAuth, standardRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    if (!actor || !ID_PATTERN.test(draftId)) {
      fail(res, 400, "DRAFT_ID_INVALID", "El identificador del escrito no es válido.");
      return;
    }
    try {
      const ref = draftPath(actor.uid, draftId);
      const snap = await ref.get();
      if (!requireOwnedDraft(actor, snap.data())) {
        fail(res, 404, "DRAFT_NOT_FOUND", "No se encontró el escrito solicitado.");
        return;
      }
      const [versionsSnap, auditSnap, legalAuditsSnap] = await Promise.all([
        ref.collection("versions").orderBy("versionNumber", "desc").limit(500).get(),
        ref.collection("workflowAudit").orderBy("createdAt", "desc").limit(1000).get(),
        ref.collection("legalAudits").orderBy("createdAt", "desc").limit(200).get(),
      ]);
      const serialize = (value: DocumentData) => {
        const createdAt = typeof value.createdAt === "string"
          ? value.createdAt
          : value.createdAt?.toDate?.()?.toISOString?.() || null;
        return { ...value, createdAt };
      };
      const serverVersionNumbers = new Set(
        versionsSnap.docs.filter((item) => item.id.startsWith("server-v")).map((item) => Number(item.get("versionNumber")))
      );
      const visibleVersions = versionsSnap.docs.filter(
        (item) => item.id.startsWith("server-v") || !serverVersionNumbers.has(Number(item.get("versionNumber")))
      );
      const legacyAudit = Array.isArray(snap.get("auditTrail"))
        ? (snap.get("auditTrail") as DocumentData[]).map((item, index) => ({ ...item, id: String(item.id || "legacy-" + index), source: "legacy_client" }))
        : [];
      const serverAudit = auditSnap.docs.slice().reverse().map((item) => ({ id: item.id, ...serialize(item.data()), source: "server" }));
      const auditById = new Map([...legacyAudit, ...serverAudit].map((item) => [item.id, item] as const));
      const combinedAudit = [...auditById.values()].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
      const legalAudits = legalAuditsSnap.docs.slice().reverse().map((item) => {
        const data = serialize(item.data());
        return { id: item.id, ...data, consultedAt: data.createdAt };
      });
      const storedHash = String(snap.get("contentHash") || "");
      const actualHash = hashContent(JSON.stringify({
        title: snap.get("title"), docType: snap.get("docType"), city: snap.get("city"), content: snap.get("content"),
      }));
      const integrityStatus = !storedHash ? "legacy_unverified" : actualHash === storedHash ? "intact" : "mismatch";
      res.json({
        versions: visibleVersions.slice().reverse().map((item) => ({ id: item.id, ...serialize(item.data()), provenance: item.id.startsWith("server-v") ? (item.get("provenance") || "server") : "legacy_client_unverified" })),
        auditTrail: combinedAudit,
        legalAudits,
        integrityStatus,
        reviewStatus: snap.get("reviewStatus") || "draft",
        versionNumber: Number(snap.get("versionNumber") || 0),
        contentHash: String(snap.get("contentHash") || ""),
        reviewReason: String(snap.get("reviewReason") || ""),
        approval: snap.get("approval") || null,
      });
    } catch (error) {
      const err = error as Error & { message?: string };
      fail(res, 503, "DRAFT_HISTORY_UNAVAILABLE", err.message || "No se pudo recuperar el historial del escrito.");
    }
  });

  app.post("/api/drafts/:draftId/workflow/audit", requireAuth, heavyRateLimit, async (req, res) => {
    const actor = actorOf(req);
    const draftId = String(req.params.draftId || "");
    if (!actor || !ID_PATTERN.test(draftId)) { fail(res, 400, "DRAFT_ID_INVALID", "El identificador del escrito no es válido."); return; }
    const ref = draftPath(actor.uid, draftId);
    try {
      const snap = await ref.get();
      const current = snap.data();
      if (!requireOwnedDraft(actor, current)) { fail(res, 404, "DRAFT_NOT_FOUND", "No se encontró el escrito solicitado."); return; }
      const versionNumber = Number(current?.versionNumber || 0);
      const content = String(current?.content || "");
      if (!content.trim() || versionNumber < 1) { fail(res, 409, "DRAFT_NOT_READY_FOR_AUDIT", "Guarda una versión completa antes de solicitar la auditoría."); return; }
      const contentHash = String(current?.contentHash || "");
      const actualHash = hashContent(JSON.stringify({
        title: current?.title, docType: current?.docType, city: current?.city, content,
      }));
      if (!contentHash || actualHash !== contentHash) {
        fail(res, 409, "DRAFT_CONTENT_TAMPERED", "El contenido fue alterado fuera del circuito de versiones. Guarda una nueva versión antes de auditar.");
        return;
      }
      const versionRef = ref.collection("versions").doc("server-v" + String(versionNumber).padStart(6, "0"));
      const versionSnap = await versionRef.get();
      if (!versionSnap.exists || String(versionSnap.get("contentHash") || "") !== contentHash) { fail(res, 409, "DRAFT_AUDIT_VERSION_MISMATCH", "La versión que se auditará no coincide con el historial íntegro."); return; }
      const dynamic = await prepareDynamicLegalContext(
        String(current?.docType || "") + " " + String(current?.title || "") + " " + content.slice(0, 14000),
        { module: "drafts_audit", uid: actor.uid, enableLiveProbe: true, webSearchSupported: true, maxProbeSources: 5 }
      );
      const prompt = [
        "Realiza una AUDITORÍA JURÍDICA INDEPENDIENTE del escrito; no lo reescribas ni presupongas que es correcto.",
        "Tipo de instrumento: " + String(current?.docType || "No indicado"),
        "Título: " + String(current?.title || "No indicado"),
        "Lugar: " + String(current?.city || "No indicado") + ", Paraguay",
        "Texto íntegro de la versión sometida a auditoría:", content,
        "Examina: competencia, legitimación y personería; coherencia entre hechos, pretensión, prueba y petitorio; contradicciones; requisitos formales según fuero y etapa; normas citadas, número/año/artículo y vigencia; jurisprudencia, identificación y pertinencia; plazos solo si están verificados; omisiones y riesgos.",
        "Entrega resumen ejecutivo; hallazgos críticos/altos/medios/bajos; cita o requisito, resultado, fuente oficial y estado; inconsistencias; información faltante; correcciones concretas. Distingue [VERIFICADO EN FUENTE OFICIAL], [NO VERIFICADO], [DATO DEL CLIENTE] y [INFERENCIA]. No inventes hechos, artículos, fallos, expedientes, fechas, plazos ni URLs.",
      ].join("\n\n");
      const interaction = await ai.interactions.create({
        model: "gemini-helium", input: prompt, tools: [{ type: "google_search" }],
        system_instruction: "Actúas como auditor jurídico independiente especializado en Derecho paraguayo. Detecta riesgos, no valides automáticamente. Prioriza BACN, Gaceta Oficial, CSJ/Poder Judicial y el órgano público competente. Distingue vigencia comprobada, antecedentes y proyectos. No sustituyas el juicio profesional.\n\n" + buildLegalSafetyRulesBlock("full") + "\n\n" + dynamic.promptContext,
        store: false,
      } as any);
      const allSources = extractSources(interaction);
      const officialSources = allSources.filter((source) => isOfficialParaguayLegalSource(source.url));
      const sources = officialSources.slice(0, 20);
      const excludedSourceCount = allSources.length - officialSources.length;
      const sourceWarning = sources.length === 0
        ? "No se recuperaron citas de fuentes oficiales paraguayas. Los extremos normativos y jurisprudenciales deben cotejarse manualmente antes de aprobar."
        : (excludedSourceCount ? "Se excluyeron " + excludedSourceCount + " fuente(s) ajena(s) al directorio oficial admitido." : "");
      const report = extractFullOutputText(interaction);
      const auditRef = ref.collection("legalAudits").doc();
      const consultedAt = new Date().toISOString();
      const auditRecord = { versionNumber, contentHash, report, sources, sourceWarning, legalTrace: dynamic.legalTrace, auditMethod: "ai_assisted", model: "gemini-helium", policyVersion: LEGAL_SAFETY_POLICY_VERSION, actorUid: actor.uid, actorEmail: actor.email, actorRole: actor.orgRole, createdAt: FieldValue.serverTimestamp() };
      const batch = db().batch();
      batch.create(auditRef, auditRecord);
      batch.set(ref, { latestAudit: { id: auditRef.id, versionNumber, contentHash, report, sources, sourceWarning, legalTrace: dynamic.legalTrace, auditMethod: "ai_assisted", model: "gemini-helium", policyVersion: LEGAL_SAFETY_POLICY_VERSION, consultedAt }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      const eventRef = ref.collection("workflowAudit").doc();
      batch.create(eventRef, { action: "draft.legal_audit_completed", details: "Auditoría jurídica independiente de la versión " + versionNumber + ".", versionNumber, contentHash, actorUid: actor.uid, actorEmail: actor.email, actorName: actor.name || actor.email, actorRole: actor.orgRole, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      res.json({ ok: true, audit: { id: auditRef.id, versionNumber, contentHash, report, sources, sourceWarning, legalTrace: dynamic.legalTrace, auditMethod: "ai_assisted", model: "gemini-helium", policyVersion: LEGAL_SAFETY_POLICY_VERSION, consultedAt } });
    } catch (error) {
      const err = error as Error & { status?: number; code?: string };
      fail(res, err.status || 503, err.code || "DRAFT_AUDIT_ERROR", err.message || "No se pudo completar la auditoría jurídica.");
    }
  });
}
