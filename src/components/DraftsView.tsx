import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Search, Trash2 } from "lucide-react";
import type { CitationSource, DraftAuditEvent, DraftLegalAudit, DraftVersion, LegalTrace, SavedDraft } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface DraftsViewProps {
  drafts: SavedDraft[];
  onChangeDrafts: (drafts: SavedDraft[] | ((prev: SavedDraft[]) => SavedDraft[])) => void;
  initialContent?: { title: string; content: string } | null;
  onClearInitial?: () => void;
  onPersistDraft?: (draft: SavedDraft) => void | Promise<void>;
  onDeleteDraft?: (draftId: string) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  actor?: { uid: string; email: string; emailVerified: boolean; displayName: string };
  onAuditEvent?: (action: string, details: string, draftId: string) => void;
  onLoadVersions?: (draftId: string) => Promise<DraftVersion[]>;
  onLoadAuditTrail?: (draftId: string) => Promise<DraftAuditEvent[]>;
  onLoadLegalAudits?: (draftId: string) => Promise<DraftLegalAudit[]>;
}

const DOC_TYPES = [
  { id: "Contrato de locación de inmueble (Código Civil Ley 1183/85)", label: "Contrato de alquiler / locación" },
  { id: "Contrato individual de trabajo por tiempo indefinido (Ley 213/93)", label: "Contrato laboral" },
  { id: "Demanda ordinaria civil", label: "Demanda civil ordinaria" },
  { id: "Acción de Amparo Constitucional (Art. 134 CN)", label: "Acción de Amparo" },
  { id: "Intimación extrajudicial / Notificación de cobro", label: "Intimación extrajudicial" },
  { id: "Poder Especial para asuntos judiciales", label: "Poder especial" },
  { id: "Dictamen jurídico profesional", label: "Dictamen jurídico" },
  { id: "Escrito de mero trámite", label: "Escrito de mero trámite" },
  { id: "Solicitud de medida cautelar", label: "Solicitud de medida cautelar" },
  { id: "Incidente de nulidad procesal", label: "Incidente de nulidad procesal" },
  { id: "Recurso de reposición", label: "Recurso de reposición" },
  { id: "Recurso de apelación", label: "Recurso de apelación" },
  { id: "Contestación de traslado", label: "Contestación de traslado" },
  { id: "Alegato de bien probado", label: "Alegato de bien probado" },
  { id: "Solicitud de regulación de honorarios", label: "Regulación de honorarios" },
  { id: "Recurso administrativo", label: "Recurso administrativo" },
  { id: "Descargo en sumario administrativo", label: "Descargo en sumario administrativo" },
  { id: "Nota o presentación administrativa", label: "Nota / presentación administrativa" },
  { id: "Estatuto social de Empresa por Acciones Simplificadas (EAS - Ley 6480/2020)", label: "Estatuto EAS (Ley 6480/2020)" },
];

export function DraftsView({
  drafts,
  onChangeDrafts,
  initialContent,
  onClearInitial,
  onPersistDraft,
  onDeleteDraft,
  onLoadMore,
  hasMore,
  isAuthenticated,
  onRequireSignIn,
  actor,
  onAuditEvent,
  onLoadVersions,
  onLoadAuditTrail,
  onLoadLegalAudits,
}: DraftsViewProps) {
  const [docType, setDocType] = useState(DOC_TYPES[0].id);
  const [title, setTitle] = useState(initialContent?.title ?? "");
  const [city, setCity] = useState("Asunción");
  const [parties, setParties] = useState("");
  const [court, setCourt] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [proceduralStage, setProceduralStage] = useState("");
  const [facts, setFacts] = useState("");
  const [pretension, setPretension] = useState("");
  const [evidence, setEvidence] = useState("");
  const [legalArguments, setLegalArguments] = useState("");
  const [terms, setTerms] = useState("");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [editorText, setEditorText] = useState(initialContent?.content ?? drafts[0]?.content ?? "");
  const [previewMode, setPreviewMode] = useState<"preview" | "edit">("preview");
  const [activeDraftId, setActiveDraftId] = useState(drafts[0]?.id ?? "");
  const [copied, setCopied] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedDraft | null>(null);
  const [lastTrace, setLastTrace] = useState<LegalTrace | null>(null);
  const [lastSources, setLastSources] = useState<CitationSource[]>([]);
  const [approvalConfirmed, setApprovalConfirmed] = useState(false);
  const [approvalRegistration, setApprovalRegistration] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [auditReport, setAuditReport] = useState<DraftLegalAudit | null>(null);
  const [versionHistory, setVersionHistory] = useState<DraftVersion[]>([]);
  const [auditHistory, setAuditHistory] = useState<DraftAuditEvent[]>([]);
  const [legalAuditHistory, setLegalAuditHistory] = useState<DraftLegalAudit[]>([]);
  const activeDraft = drafts.find((draft) => draft.id === activeDraftId) ?? null;
  const activeStatus = activeDraft?.reviewStatus ?? "draft";
  useEffect(() => {
    setAuditReport(activeDraft?.latestAudit ?? null);
    setAuditError("");
  }, [activeDraftId, activeDraft?.latestAudit?.id]);

  const makeAuditEvent = (action: string, details: string): DraftAuditEvent => ({
    id: "da-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
    action,
    actorUid: actor?.uid || "local",
    actorEmail: actor?.email || "",
    details,
    createdAt: new Date().toISOString(),
  });

  const makeVersion = (draft: Pick<SavedDraft, "title" | "docType" | "city" | "content">, versionNumber: number, changeSummary: string): DraftVersion => ({
    id: "dv-" + Date.now() + "-" + versionNumber,
    versionNumber,
    title: draft.title,
    docType: draft.docType,
    city: draft.city,
    content: draft.content,
    createdAt: new Date().toISOString(),
    createdByUid: actor?.uid || "local",
    createdByEmail: actor?.email || "",
    changeSummary,
  });

  const persistWorkflowChange = (updated: SavedDraft, action: string, details: string) => {
    onChangeDrafts((prev) => prev.map((item) => item.id === updated.id ? updated : item));
    onPersistDraft?.(updated);
    onAuditEvent?.(action, details, updated.id);
  };

  useEffect(() => {
    if (initialContent) {
      setTitle(initialContent.title);
      setEditorText(initialContent.content);
      setActiveDraftId("");
      setPreviewMode("preview");
      onClearInitial?.();
    }
  }, [initialContent, onClearInitial]);

  // Keep active selection aligned if drafts list changes (e.g. cloud sync deletion)
  useEffect(() => {
    if (activeDraftId && !drafts.some((d) => d.id === activeDraftId)) {
      const next = drafts[0];
      setActiveDraftId(next?.id ?? "");
      setEditorText(next?.content ?? "");
      setTitle(next?.title ?? "");
    }
  }, [drafts, activeDraftId]);

  useEffect(() => {
    if (!activeDraftId) { setVersionHistory([]); return; }
    if (!onLoadVersions) {
      setVersionHistory(drafts.find((item) => item.id === activeDraftId)?.versions || []);
      return;
    }
    let cancelled = false;
    onLoadVersions(activeDraftId)
      .then((items) => { if (!cancelled) setVersionHistory(items.length ? items : (drafts.find((item) => item.id === activeDraftId)?.versions || [])); })
      .catch(() => { if (!cancelled) setVersionHistory(drafts.find((item) => item.id === activeDraftId)?.versions || []); });
    return () => { cancelled = true; };
  }, [activeDraftId, onLoadVersions, drafts]);

  useEffect(() => {
    if (!activeDraftId) { setAuditHistory([]); return; }
    if (!onLoadAuditTrail) { setAuditHistory(drafts.find((item) => item.id === activeDraftId)?.auditTrail || []); return; }
    let cancelled = false;
    onLoadAuditTrail(activeDraftId)
      .then((items) => { if (!cancelled) setAuditHistory(items); })
      .catch(() => { if (!cancelled) setAuditHistory(drafts.find((item) => item.id === activeDraftId)?.auditTrail || []); });
    return () => { cancelled = true; };
  }, [activeDraftId, onLoadAuditTrail]);
  useEffect(() => {
    if (!activeDraftId) { setLegalAuditHistory([]); return; }
    if (!onLoadLegalAudits) {
      const latest = drafts.find((item) => item.id === activeDraftId)?.latestAudit;
      setLegalAuditHistory(latest ? [latest] : []);
      return;
    }
    let cancelled = false;
    onLoadLegalAudits(activeDraftId)
      .then((items) => { if (!cancelled) setLegalAuditHistory(items); })
      .catch(() => { if (!cancelled) { const latest = drafts.find((item) => item.id === activeDraftId)?.latestAudit; setLegalAuditHistory(latest ? [latest] : []); } });
    return () => { cancelled = true; };
  }, [activeDraftId, onLoadLegalAudits]);
  const filteredDrafts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.docType.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q)
    );
  }, [drafts, searchText]);

  const handleGenerate = async () => {
    const kind = docType.toLowerCase();
    const isPleading = /(demanda|recurso|escrito|contestación|incidente|medida cautelar|alegato|descargo|amparo|solicitud)/i.test(kind);
    const isContractual = /(contrato|alquiler|estatuto|poder)/i.test(kind);
    const isNotice = /(intimación|notificación|carta)/i.test(kind);
    const intakeIssues: string[] = [];
    if (!city.trim()) intakeIssues.push("Indica la ciudad o lugar de otorgamiento.");
    if ((isPleading || isContractual || isNotice) && !parties.trim()) intakeIssues.push("Identifica las partes intervinientes.");
    if ((isPleading || kind.includes("dictamen") || isNotice) && !facts.trim()) intakeIssues.push("Describe los hechos o antecedentes en orden cronológico.");
    if (isPleading && !(pretension.trim() || terms.trim())) intakeIssues.push("Define la pretensión o el petitorio solicitado.");
    if ((isContractual || isNotice) && !terms.trim()) intakeIssues.push("Indica las condiciones, obligaciones y cláusulas principales.");
    if (!isPleading && !isContractual && !kind.includes("dictamen") && !(facts.trim() || terms.trim() || legalArguments.trim())) {
      intakeIssues.push("Aporta antecedentes, condiciones o fundamentos para orientar la redacción.");
    }
    if (intakeIssues.length) {
      setError(intakeIssues.join(" "));
      return;
    }
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para redactar borradores con IA.");
      onRequireSignIn?.();
      return;
    }
    setError("");
    setGenerating(true);
    try {
      const res = await authenticatedFetch("/api/drafts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType, title, city, parties, court, caseNumber, proceduralStage,
          facts, pretension, evidence, legalArguments, terms, specialInstructions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo generar el borrador.");
      }

      const finalTitle =
        title.trim() || DOC_TYPES.find((d) => d.id === docType)?.label || "Borrador legal";
      const newDraft: SavedDraft = {
        id: `dr-${Date.now()}`,
        title: finalTitle,
        docType,
        city,
        content: data.draft,
        updatedAt: new Date().toISOString(),
        model: data.model,
        legalTrace: data.legalTrace ?? undefined,
        sources: Array.isArray(data.sources) ? data.sources.slice(0, 10) : [],
        sourceWarning: typeof data.sourceWarning === "string" ? data.sourceWarning : "",
        versionNumber: 1,
        versions: [],
        reviewStatus: "draft",
        auditTrail: [],
      };
      newDraft.versions = [makeVersion(newDraft, 1, "Versión inicial generada con asistencia de IA.")];
      newDraft.auditTrail = [makeAuditEvent("draft.created", "Se generó el borrador inicial.")];
      onChangeDrafts((prev) => [newDraft, ...prev]);
      await onPersistDraft?.(newDraft);
      onAuditEvent?.("draft.created", "Se generó un nuevo borrador con búsqueda jurídica web.", newDraft.id);
      setActiveDraftId(newDraft.id);
      setEditorText(data.draft);
      setLastTrace(data.legalTrace ?? null);
      setLastSources(Array.isArray(data.sources) ? data.sources : []);
      setApprovalConfirmed(false);
      setApprovalRegistration("");
      setPreviewMode("preview");
    } catch (err: any) {
      setError(err?.message || "Error al redactar el documento.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!editorText.trim()) return;
    if (activeDraftId) {
      const existing = drafts.find((d) => d.id === activeDraftId);
      const nextTitle = title.trim() || existing?.title || "Borrador sin título";
      const contentChanged = !existing || existing.content !== editorText || existing.title !== nextTitle;
      let nextVersion = existing?.versionNumber || versionHistory.length || existing?.versions?.length || 0;
      let nextVersions = [...(versionHistory.length ? versionHistory : (existing?.versions || []))];
      if (contentChanged) {
        if (existing?.content && nextVersions.length === 0) {
          nextVersion = Math.max(1, nextVersion);
          nextVersions.push(makeVersion({ title: existing.title, docType: existing.docType, city: existing.city, content: existing.content }, nextVersion, "Versión anterior preservada antes de activar el historial."));
        }
        nextVersion = Math.max(nextVersion, nextVersions[nextVersions.length - 1]?.versionNumber || 0) + 1;
        nextVersions.push(makeVersion({ title: nextTitle, docType: existing?.docType || docType, city: existing?.city || city, content: editorText }, nextVersion, "Edición manual del profesional."));
        setVersionHistory(nextVersions);
      }
      const audit = makeAuditEvent(contentChanged ? "draft.version_created" : "draft.saved", contentChanged ? "Se guardó una nueva versión del escrito." : "Se guardaron los metadatos del escrito.");
      const updatedDraft: SavedDraft = {
        ...(existing || {} as SavedDraft),
        id: activeDraftId,
        title: nextTitle,
        docType: existing?.docType || docType,
        city: existing?.city || city,
        content: editorText,
        updatedAt: new Date().toISOString(),
        model: existing?.model,
        versionNumber: nextVersion,
        versions: nextVersions,
        reviewStatus: contentChanged ? "draft" : (existing?.reviewStatus || "draft"),
        approval: contentChanged ? undefined : existing?.approval,
        sourceWarning: contentChanged ? "Esta versión fue modificada manualmente; las fuentes de la generación original no acreditan la verificación de los cambios. Requiere nueva auditoría jurídica." : existing?.sourceWarning,
        latestAudit: contentChanged ? undefined : existing?.latestAudit,
        reviewReason: contentChanged ? undefined : existing?.reviewReason,
        auditTrail: [...(existing?.auditTrail || []), audit],
      };
      onChangeDrafts((prev) => prev.map((d) => (d.id === activeDraftId ? updatedDraft : d)));
      await onPersistDraft?.(updatedDraft);
      if (onLoadAuditTrail) void onLoadAuditTrail(updatedDraft.id).then(setAuditHistory).catch(() => undefined);
      onAuditEvent?.(audit.action, audit.details, updatedDraft.id);
      setApprovalConfirmed(false);
    } else {
      const newDraft: SavedDraft = {
        id: `dr-${Date.now()}`,
        title: title.trim() || "Borrador sin título",
        docType,
        city,
        content: editorText,
        updatedAt: new Date().toISOString(),
        versionNumber: 1,
        versions: [],
        reviewStatus: "draft",
        auditTrail: [],
      };
      newDraft.versions = [makeVersion(newDraft, 1, "Versión inicial guardada.")];
      newDraft.auditTrail = [makeAuditEvent("draft.created", "Se creó un escrito manualmente.")];
      onChangeDrafts((prev) => [newDraft, ...prev]);
      await onPersistDraft?.(newDraft);
      if (onLoadAuditTrail) void onLoadAuditTrail(newDraft.id).then(setAuditHistory).catch(() => undefined);
      setActiveDraftId(newDraft.id);
      onAuditEvent?.("draft.created", "Se creó un escrito manualmente.", newDraft.id);
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    onChangeDrafts((prev) => prev.filter((x) => x.id !== id));
    onDeleteDraft?.(id);
    if (activeDraftId === id) {
      setActiveDraftId("");
      setEditorText("");
      setTitle("");
    }
    setDeleteTarget(null);
  };


  const callWorkflowApi = async (path: string, payload?: Record<string, unknown>) => {
    const res = await authenticatedFetch(path, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo completar la operación del flujo de escritos.");
    return data;
  };

  const handleSubmitForApproval = async () => {
    if (!activeDraft || !editorText.trim() || workflowBusy) return;
    setWorkflowBusy(true);
    setError("");
    try {
      const changed = activeDraft.content !== editorText || activeDraft.title !== (title.trim() || activeDraft.title);
      let versionNumber = Number(activeDraft.versionNumber || 1);
      const versions = [...(versionHistory.length ? versionHistory : (activeDraft.versions || []))];
      if (changed) {
        if (activeDraft.content && versions.length === 0) {
          versions.push(makeVersion(activeDraft, versionNumber, "Versión anterior preservada antes de remitir a aprobación."));
        }
        versionNumber += 1;
        versions.push(makeVersion(
          { title: title.trim() || activeDraft.title, docType: activeDraft.docType, city: activeDraft.city, content: editorText },
          versionNumber,
          "Cambios guardados al remitir a aprobación."
        ));
      }
      const updated: SavedDraft = {
        ...activeDraft,
        title: title.trim() || activeDraft.title,
        content: editorText,
        versionNumber,
        versions,
        reviewStatus: "draft",
        approval: undefined,
        latestAudit: changed ? undefined : activeDraft.latestAudit,
        reviewReason: changed ? undefined : activeDraft.reviewReason,
        sourceWarning: changed ? "Se modificó el texto al remitirlo a aprobación; la auditoría jurídica debe repetirse sobre esta versión." : activeDraft.sourceWarning,
        updatedAt: new Date().toISOString(),
      };
      await onPersistDraft?.(updated);
      const savedHistory = await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/history`);
      updated.contentHash = String(savedHistory.contentHash || "");
      updated.integrityStatus = savedHistory.integrityStatus;
      await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/submit`, { versionNumber });
      const pending = { ...updated, reviewStatus: "pending_approval" as const };
      onChangeDrafts((prev) => prev.map((item) => item.id === pending.id ? pending : item));
      setVersionHistory(versions);
      if (onLoadAuditTrail) void onLoadAuditTrail(pending.id).then(setAuditHistory).catch(() => undefined);
      setApprovalConfirmed(false);
      onAuditEvent?.("draft.submitted_for_approval", "El escrito fue remitido a revisión profesional, con versión identificada.", pending.id);
    } catch (err: any) {
      setError(err?.message || "No se pudo remitir el escrito a aprobación.");
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!activeDraft || activeStatus !== "pending_approval" || activeDraft.content !== editorText || !actor?.uid || !actor.emailVerified || !approvalConfirmed || !approvalRegistration.trim() || workflowBusy) return;
    setWorkflowBusy(true);
    setError("");
    const declaration = "Declaro que revisé integralmente el contenido, los hechos, la prueba, las citas normativas y jurisprudenciales, la competencia, la pretensión y el petitorio; asumo la responsabilidad profesional por esta versión.";
    try {
      await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/decision`, {
        decision: "approved",
        versionNumber: activeDraft.versionNumber || 1,
        professionalRegistration: approvalRegistration.trim(),
        declaration,
      });
      let workflowState: any = {};
      try { workflowState = await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/history`); } catch { /* La decisión ya fue confirmada por el servidor; se usa el respaldo local. */ }
      const audit = makeAuditEvent("draft.approved", "Aprobación profesional declarada de la versión " + (activeDraft.versionNumber || 1) + ".");
      const updated: SavedDraft = {
        ...activeDraft,
        reviewStatus: "approved",
        approval: workflowState.approval || {
          approvedAt: new Date().toISOString(),
          approvedByUid: actor.uid,
          approvedByEmail: actor.email,
          approvedByName: actor.displayName || actor.email,
          professionalRegistration: approvalRegistration.trim(),
          registrationVerification: "declarada_no_verificada",
          declaration,
          versionNumber: activeDraft.versionNumber || 1,
        },
        auditTrail: [...(activeDraft.auditTrail || []), audit],
        updatedAt: new Date().toISOString(),
      };
      onChangeDrafts((prev) => prev.map((item) => item.id === updated.id ? updated : item));
      if (onLoadAuditTrail) void onLoadAuditTrail(updated.id).then(setAuditHistory).catch(() => undefined);
      onAuditEvent?.(audit.action, audit.details, updated.id);
      setApprovalConfirmed(false);
    } catch (err: any) {
      setError(err?.message || "No se pudo registrar la aprobación profesional.");
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!activeDraft || activeStatus !== "pending_approval" || reviewReason.trim().length < 10 || workflowBusy) return;
    setWorkflowBusy(true);
    setError("");
    try {
      await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/decision`, {
        decision: "changes_requested",
        versionNumber: activeDraft.versionNumber || 1,
        reason: reviewReason.trim(),
      });
      const audit = makeAuditEvent("draft.changes_requested", reviewReason.trim());
      const updated = { ...activeDraft, reviewStatus: "changes_requested" as const, reviewReason: reviewReason.trim(), approval: undefined, auditTrail: [...(activeDraft.auditTrail || []), audit], updatedAt: new Date().toISOString() };
      onChangeDrafts((prev) => prev.map((item) => item.id === updated.id ? updated : item));
      if (onLoadAuditTrail) setAuditHistory(await onLoadAuditTrail(updated.id));
      onAuditEvent?.(audit.action, audit.details, updated.id);
      setReviewReason("");
    } catch (err: any) {
      setError(err?.message || "No se pudo registrar la solicitud de modificaciones.");
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleReject = async () => {
    if (!activeDraft || activeStatus !== "pending_approval" || reviewReason.trim().length < 10 || workflowBusy) return;
    setWorkflowBusy(true);
    setError("");
    try {
      await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/decision`, {
        decision: "rejected",
        versionNumber: activeDraft.versionNumber || 1,
        reason: reviewReason.trim(),
      });
      const audit = makeAuditEvent("draft.rejected", reviewReason.trim());
      const updated = { ...activeDraft, reviewStatus: "rejected" as const, reviewReason: reviewReason.trim(), approval: undefined, auditTrail: [...(activeDraft.auditTrail || []), audit], updatedAt: new Date().toISOString() };
      onChangeDrafts((prev) => prev.map((item) => item.id === updated.id ? updated : item));
      if (onLoadAuditTrail) setAuditHistory(await onLoadAuditTrail(updated.id));
      onAuditEvent?.(audit.action, audit.details, updated.id);
      setReviewReason("");
    } catch (err: any) {
      setError(err?.message || "No se pudo registrar el rechazo.");
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleRunAudit = async () => {
    if (!activeDraft || !activeDraft.contentHash || activeDraft.integrityStatus === "mismatch" || !editorText.trim() || editorText !== activeDraft.content || auditing) {
      setAuditError("Guarda primero la versión que deseas auditar.");
      return;
    }
    setAuditing(true);
    setAuditError("");
    try {
      const data = await callWorkflowApi(`/api/drafts/${encodeURIComponent(activeDraft.id)}/workflow/audit`, {});
      const audit = data.audit as DraftLegalAudit;
      setAuditReport(audit);
      onChangeDrafts((prev) => prev.map((item) => item.id === activeDraft.id ? { ...item, latestAudit: audit } : item));
      if (onLoadAuditTrail) void onLoadAuditTrail(activeDraft.id).then(setAuditHistory).catch(() => undefined);
      if (onLoadLegalAudits) void onLoadLegalAudits(activeDraft.id).then(setLegalAuditHistory).catch(() => undefined);
      setLastTrace((audit as any).legalTrace ?? null);
      onAuditEvent?.("draft.legal_audit_completed", "Auditoría jurídica independiente de la versión " + audit.versionNumber + ".", activeDraft.id);
    } catch (err: any) {
      setAuditError(err?.message || "No se pudo completar la auditoría jurídica.");
    } finally {
      setAuditing(false);
    }
  };

  const handleRestoreVersion = async (version: DraftVersion) => {
    if (!activeDraft) return;
    const nextNumber = (activeDraft.versionNumber || 0) + 1;
    const restored = { title: version.title, docType: version.docType, city: version.city, content: version.content };
    const audit = makeAuditEvent("draft.version_restored", "Se restauró la versión " + version.versionNumber + "; se creó la versión " + nextNumber + ".");
    const updated: SavedDraft = { ...activeDraft, ...restored, versionNumber: nextNumber, versions: [...(versionHistory.length ? versionHistory : (activeDraft.versions || [])), makeVersion(restored, nextNumber, "Restauración de la versión " + version.versionNumber + ".")], reviewStatus: "draft", approval: undefined, latestAudit: undefined, reviewReason: undefined, sourceWarning: "Se restauró una versión histórica. Verificar nuevamente vigencia normativa y fuentes antes de aprobar.", auditTrail: [...(activeDraft.auditTrail || []), audit], updatedAt: new Date().toISOString() };
    setTitle(restored.title);
    setEditorText(restored.content);
    setLastTrace(null);
    setLastSources([]);
    onChangeDrafts((prev) => prev.map((item) => item.id === updated.id ? updated : item));
    setVersionHistory(updated.versions || []);
    await onPersistDraft?.(updated);
    if (onLoadAuditTrail) void onLoadAuditTrail(updated.id).then(setAuditHistory).catch(() => undefined);
    onAuditEvent?.(audit.action, audit.details, updated.id);
    setApprovalConfirmed(false);
  };

  const handleCopy = async () => {
    if (!editorText.trim()) return;
    try {
      await navigator.clipboard.writeText(editorText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="no-print space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Redactor Legal</h1>
        <p className="text-sm text-[#4B5563]">
          Genera borradores formales adaptados a la práctica judicial y notarial paraguaya, con
          edición directa y exportación en TXT, DOCX y PDF.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="no-print lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Tipo de instrumento</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Título / Carátula</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Locación Depto. Villa Morra"
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Ciudad / Fuero</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Asunción"
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Partes intervinientes</label>
              <textarea
                rows={2}
                value={parties}
                onChange={(e) => setParties(e.target.value)}
                placeholder="Ej. Locador: Juan Pérez (C.I. ...). Locatario: María Gómez..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Juzgado / órgano competente</label>
                <input value={court} onChange={(e) => setCourt(e.target.value)} placeholder="Ej. Juzgado de Primera Instancia..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Expediente / referencia</label>
                <input value={caseNumber} onChange={(e) => setCaseNumber(e.target.value)} placeholder="Número y año (si existe)" className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Etapa procesal / administrativa</label>
              <input value={proceduralStage} onChange={(e) => setProceduralStage(e.target.value)} placeholder="Ej. traslado, apertura a prueba, ejecución, sumario..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Hechos / Antecedentes</label>
              <textarea
                rows={3}
                value={facts}
                onChange={(e) => setFacts(e.target.value)}
                placeholder="Describe el objeto, inmueble, relación laboral o hechos relevantes..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Pretensión / resultado solicitado</label>
              <textarea rows={2} value={pretension} onChange={(e) => setPretension(e.target.value)} placeholder="Qué debe resolverse, ordenarse, reconocerse o disponerse..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Pruebas / documentos disponibles</label>
              <textarea rows={2} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Individualiza documentos, testigos, informes y demás elementos..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Fundamentos jurídicos propuestos (opcional)</label>
              <textarea rows={3} value={legalArguments} onChange={(e) => setLegalArguments(e.target.value)} placeholder="Normas, artículos, precedentes o argumentos que deben analizarse y verificarse..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">
                Monto, plazo y cláusulas clave
              </label>
              <textarea
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                placeholder="Ej. Canon mensual Gs. 3.500.000, plazo 12 meses, garantía 1 mes..."
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Instrucciones especiales</label>
              <textarea rows={2} value={specialInstructions} onChange={(e) => setSpecialInstructions(e.target.value)} placeholder="Extensión, tono, puntos que deben tratarse o evitarse..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm" />
            </div>
            <p className="text-[11px] text-[#6B7280]">La búsqueda jurídica web y el contraste con fuentes oficiales se aplican en cada generación. Los datos no proporcionados se identificarán como pendientes; no se presumirán hechos ni citas.</p>

            {error && (
              <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={generating || (!parties.trim() && !facts.trim() && !terms.trim() && !pretension.trim())}
              onClick={() => void handleGenerate()}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
            >
              {generating ? "Redactando instrumento..." : "Generar borrador formal"}
            </button>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-[#111827]">
              Borradores guardados ({drafts.length})
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-2.5" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar borrador..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md"
              />
            </div>
            <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] max-h-64 overflow-y-auto">
              {filteredDrafts.length === 0 ? (
                <p className="p-4 text-xs text-[#6B7280]">No hay borradores guardados.</p>
              ) : (
                filteredDrafts.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => {
                      setActiveDraftId(d.id);
                      setTitle(d.title);
                      setEditorText(d.content);
                      setLastTrace(d.legalTrace ?? null);
                      setLastSources(Array.isArray(d.sources) ? d.sources : []);
                      setApprovalConfirmed(false);
                      setApprovalRegistration("");
                      setPreviewMode("preview");
                    }}
                    className={`group px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                      activeDraftId === d.id ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#111827] truncate">{d.title}</p>
                      <p className="text-[11px] text-[#6B7280]">{formatShortDate(d.updatedAt)}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Eliminar borrador"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(d);
                      }}
                      className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-0 group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
            {hasMore && onLoadMore && (
              <button
                type="button"
                onClick={onLoadMore}
                className="w-full py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                Cargar más borradores
              </button>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#E5E7EB] flex flex-col min-h-[620px]">
          <div className="no-print px-5 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 bg-[#F3F4F6] p-1 rounded-md">
              <button
                type="button"
                onClick={() => setPreviewMode("preview")}
                className={`px-3 py-1 text-xs font-medium rounded-sm cursor-pointer ${
                  previewMode === "preview" ? "bg-white text-[#111827]" : "text-[#4B5563]"
                }`}
              >
                Vista previa
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("edit")}
                className={`px-3 py-1 text-xs font-medium rounded-sm cursor-pointer ${
                  previewMode === "edit" ? "bg-white text-[#111827]" : "text-[#4B5563]"
                }`}
              >
                Editar texto
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveEdits()}
                disabled={!editorText.trim()}
                className="px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-50 rounded-md cursor-pointer"
              >
                Guardar cambios
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!editorText.trim()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#4B5563] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-50 rounded-md cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
              <ExportButtons
                title={title.trim() || "Borrador legal"}
                subtitle={`${city} · Lex IA Paraguay`}
                content={editorText}
              />
            </div>
          </div>


          {activeDraft && (
            <div className="no-print border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#111827]">Control profesional del escrito</p>
                  <p className="text-[11px] text-[#6B7280]">Versión {activeDraft.versionNumber || 1} · {versionHistory.length || activeDraft.versions?.length || 0} versiones conservadas</p>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[#D1D5DB] bg-white text-[#374151]">
                  {activeDraft.integrityStatus === "mismatch" ? "Integridad alterada — aprobación suspendida" : activeStatus === "approved" ? "Aprobación profesional declarada" : activeStatus === "pending_approval" ? "Pendiente de aprobación" : activeStatus === "changes_requested" ? "Requiere modificaciones" : activeStatus === "rejected" ? "Rechazado" : "Borrador en edición"}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleSubmitForApproval()} disabled={!editorText.trim() || activeStatus === "approved" || activeStatus === "pending_approval" || workflowBusy} className="px-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md disabled:opacity-50">Remitir a aprobación</button>
                <button type="button" onClick={() => void handleRequestChanges()} disabled={!actor?.uid || activeStatus !== "pending_approval" || reviewReason.trim().length < 10 || workflowBusy} className="px-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md disabled:opacity-50">Solicitar modificaciones</button>
                <button type="button" onClick={() => void handleRunAudit()} disabled={auditing || !activeDraft || !activeDraft.contentHash || activeDraft.integrityStatus === "mismatch" || editorText !== activeDraft.content} className="px-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md disabled:opacity-50">{auditing ? "Auditando..." : "Auditar versión"}</button>
              </div>
              {activeStatus === "pending_approval" && (
                <div className="space-y-2 border-t border-[#E5E7EB] pt-3">
                  <label className="block text-[11px] font-medium text-[#374151]">Matrícula profesional (CSJ)
                    <input value={approvalRegistration} onChange={(e) => setApprovalRegistration(e.target.value)} placeholder="Número de matrícula del profesional aprobante" className="mt-1 w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs" />
                  </label>
                  <label className="flex items-start gap-2 text-[11px] leading-relaxed text-[#374151]">
                    <input type="checkbox" checked={approvalConfirmed} onChange={(e) => setApprovalConfirmed(e.target.checked)} className="mt-0.5" />
                    Declaro que revisé integralmente esta versión y asumo la responsabilidad profesional por su contenido, hechos, pruebas, citas y petitorio.
                  </label>
                  <button type="button" onClick={() => void handleApprove()} disabled={!actor?.uid || !actor.emailVerified || !approvalConfirmed || !approvalRegistration.trim() || !editorText.trim() || activeStatus !== "pending_approval" || workflowBusy} className="px-3 py-1.5 text-xs font-semibold text-white bg-[#162B4D] rounded-md disabled:opacity-40">Aprobar versión actual</button>
                  {!actor?.emailVerified && <p className="text-[10px] text-[#6B7280]">La aprobación requiere una sesión autenticada con correo verificado.</p>}
                  <p className="text-[10px] text-[#6B7280]">La matrícula se registra como declaración; el sistema no verifica automáticamente la habilitación ante la CSJ ni esta aprobación equivale a firma electrónica o presentación judicial.</p>
                  <label className="block text-[11px] font-medium text-[#374151]">Motivo de observación o rechazo (mínimo 10 caracteres)
                    <textarea value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} rows={2} className="mt-1 w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-xs" placeholder="Explica concretamente qué debe corregirse o por qué se rechaza." />
                  </label>
                  <button type="button" onClick={() => void handleReject()} disabled={reviewReason.trim().length < 10 || workflowBusy} className="px-3 py-1.5 text-xs border border-[#D1D5DB] text-[#9E1B32] rounded-md disabled:opacity-40">Rechazar con motivo</button>
                </div>
              )}
              {activeDraft.sourceWarning && <p className="text-[11px] text-[#8A4B08]">{activeDraft.sourceWarning}</p>}
              {activeDraft.reviewReason && <p className="text-[11px] text-[#9E1B32]">Motivo de la última decisión: {activeDraft.reviewReason}</p>}
              {!activeDraft.contentHash && <p className="text-[10px] text-[#8A4B08]">Guarda el escrito para fijar una versión íntegra antes de solicitar auditoría jurídica.</p>}
              {activeDraft.integrityStatus === "mismatch" && <p className="text-[11px] text-[#9E1B32]">Se detectó una modificación del contenido fuera del circuito de versiones. La auditoría y aprobación quedan bloqueadas hasta guardar una nueva versión.</p>}
              {activeDraft.integrityStatus === "legacy_unverified" && <p className="text-[10px] text-[#8A4B08]">Borrador heredado: guarda una nueva versión para fijar su integridad en el servidor.</p>}
              {auditError && <p className="text-[11px] text-[#9E1B32]">{auditError}</p>}
              {(auditReport || activeDraft.latestAudit) && (
                <details className="border-t border-[#E5E7EB] pt-3" open>
                  <summary className="cursor-pointer text-xs font-medium text-[#374151]">Auditoría jurídica · versión {(auditReport || activeDraft.latestAudit)?.versionNumber}</summary>
                  <p className="text-[10px] text-[#6B7280] mt-1">Consulta: {(auditReport || activeDraft.latestAudit)?.consultedAt ? formatShortDate((auditReport || activeDraft.latestAudit)!.consultedAt) : "—"} · Política {(auditReport || activeDraft.latestAudit)?.policyVersion}</p>
                  <p className="text-[10px] text-[#6B7280]">Auditoría asistida por IA; no sustituye la verificación ni la aprobación profesional.</p>
                  {(auditReport || activeDraft.latestAudit)?.sourceWarning && <p className="text-[11px] text-[#8A4B08] mt-1">{(auditReport || activeDraft.latestAudit)?.sourceWarning}</p>}
                  <div className="mt-2 max-h-96 overflow-y-auto bg-white border border-[#E5E7EB] rounded-md p-3"><MarkdownContent content={(auditReport || activeDraft.latestAudit)?.report || ""} /></div>
                  {((auditReport || activeDraft.latestAudit)?.sources || []).length > 0 && <ul className="mt-2 space-y-1">{(auditReport || activeDraft.latestAudit)!.sources.map((source) => <li key={source.url} className="text-[10px]"><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-[#245B9E] hover:underline break-all">{source.title || source.url}</a></li>)}</ul>}
                </details>
              )}
              {activeDraft.approval && <p className="text-[11px] text-[#374151]">Aprobación declarada por {activeDraft.approval.approvedByName || activeDraft.approval.approvedByEmail} · Matrícula CSJ {activeDraft.approval.professionalRegistration} · {formatShortDate(activeDraft.approval.approvedAt)} · versión {activeDraft.approval.versionNumber}</p>}              {legalAuditHistory.filter((item) => item.id !== (auditReport || activeDraft.latestAudit)?.id).length > 0 && (
                <details className="border-t border-[#E5E7EB] pt-3">
                  <summary className="cursor-pointer text-xs font-medium text-[#374151]">Auditorías anteriores ({legalAuditHistory.filter((item) => item.id !== (auditReport || activeDraft.latestAudit)?.id).length})</summary>
                  <div className="mt-2 space-y-2 max-h-72 overflow-y-auto">
                    {legalAuditHistory.filter((item) => item.id !== (auditReport || activeDraft.latestAudit)?.id).slice().reverse().map((audit) => (
                      <details key={audit.id} className="border border-[#E5E7EB] bg-white rounded-md p-2">
                        <summary className="cursor-pointer text-[11px] font-medium">Versión {audit.versionNumber} · {formatShortDate(audit.consultedAt)}</summary>
                        {audit.sourceWarning && <p className="text-[10px] text-[#8A4B08] mt-1">{audit.sourceWarning}</p>}
                        <div className="mt-2"><MarkdownContent content={audit.report} /></div>
                        {audit.sources?.length > 0 && <ul className="mt-2 space-y-1">{audit.sources.map((source) => <li key={source.url} className="text-[10px]"><a href={source.url} target="_blank" rel="noopener noreferrer" className="text-[#245B9E] hover:underline break-all">{source.title || source.url}</a></li>)}</ul>}
                      </details>
                    ))}
                  </div>
                </details>
              )}
              {(versionHistory.length || activeDraft.versions?.length || 0) > 0 && (
                <details className="border-t border-[#E5E7EB] pt-3">
                  <summary className="cursor-pointer text-xs font-medium text-[#374151]">Historial de versiones ({versionHistory.length || activeDraft.versions?.length || 0})</summary>
                  <div className="mt-2 space-y-2 max-h-48 overflow-y-auto">
                    {[...(versionHistory.length ? versionHistory : (activeDraft.versions || []))].slice().reverse().map((version) => (
                      <div key={version.id} className="flex items-center justify-between gap-3 border border-[#E5E7EB] bg-white rounded-md px-3 py-2">
                        <div className="min-w-0"><p className="text-xs font-medium">Versión {version.versionNumber} · {version.changeSummary}</p><p className="text-[10px] text-[#6B7280]">{formatShortDate(version.createdAt)} · {version.createdByEmail || "Autor no verificado"} · {version.provenance === "legacy_client_unverified" ? "Historial anterior no verificado" : "Registro del servidor"}</p></div>
                        {version.versionNumber !== (activeDraft.versionNumber || 1) && <button type="button" onClick={() => void handleRestoreVersion(version)} className="shrink-0 text-[11px] text-[#245B9E] underline">Restaurar</button>}
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {(auditHistory.length || activeDraft.auditTrail?.length || 0) > 0 && (
                <details className="border-t border-[#E5E7EB] pt-3">
                  <summary className="cursor-pointer text-xs font-medium text-[#374151]">Auditoría del escrito ({auditHistory.length || activeDraft.auditTrail?.length || 0})</summary>
                  <ol className="mt-2 space-y-1 max-h-40 overflow-y-auto">{[...(auditHistory.length ? auditHistory : (activeDraft.auditTrail || []))].reverse().map((event) => <li key={event.id} className="text-[10px] text-[#4B5563]">{formatShortDate(event.createdAt)} · {event.action} · {event.actorEmail || "Sesión local"} · {event.source === "server" ? "Servidor" : event.source === "legacy_client" ? "Historial anterior" : "Local"} — {event.details}</li>)}</ol>
                </details>
              )}
            </div>
          )}
          <div className="flex-1 p-6 lg:p-8 overflow-y-auto">
            {!editorText ? (
              <p className="text-sm text-[#6B7280] py-16 text-center">
                Completa los datos a la izquierda y genera un borrador para revisarlo, editarlo y
                exportarlo en TXT, DOCX o PDF.
              </p>
            ) : previewMode === "edit" ? (
              <textarea
                value={editorText}
                onChange={(e) => setEditorText(e.target.value)}
                className="w-full h-[540px] font-mono text-xs leading-relaxed border border-[#D1D5DB] p-4 rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
              />
            ) : (
              <div className="print-sheet font-editorial">
                <MarkdownContent content={editorText} />
                {lastTrace && (
                  <div className="no-print mt-4">
                    <LegalTracePanel trace={lastTrace} title="Referencias normativas del borrador" />
                  </div>
                )}
                {lastSources.length > 0 && (
                  <div className="no-print mt-4 border-t border-[#E5E7EB] pt-3">
                    <h3 className="text-xs font-semibold text-[#162B4D] mb-2">Fuentes consultadas por búsqueda web</h3>
                    <ul className="space-y-1">
                      {lastSources.map((source) => (
                        <li key={source.url} className="text-xs">
                          <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-[#245B9E] hover:underline break-all">
                            {source.title || source.url}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar este borrador?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}» de forma permanente.`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
