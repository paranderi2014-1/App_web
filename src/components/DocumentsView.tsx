import { useEffect, useMemo, useRef, useState } from "react";
import { Edit2, ExternalLink, FileText, RefreshCw, Search, Send, Trash2, Upload } from "lucide-react";
import type { CitationSource, CustomSemanticDoc, DocumentChunkRecord, DocumentQaEntry, ExpedienteMetadata, ExpedienteTask, LegalTrace, SavedDocumentRecord } from "../types.ts";
import { saveDocumentChunks, saveUserDocument } from "../utils/firestoreSync.ts";
import { authenticatedFetch } from "../utils/api.ts";
import { loadDocumentQa, loadDocumentsByCaseId, saveDocumentQaEntry, uploadExpedienteFile } from "../utils/firestoreSync.ts";
import { formatBytes, formatShortDate } from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";
import { CaseWorkspacePanel } from "./CaseWorkspacePanel.tsx";

interface DocumentsViewProps {
  docs: SavedDocumentRecord[];
  onChangeDocs: (docs: SavedDocumentRecord[] | ((prev: SavedDocumentRecord[]) => SavedDocumentRecord[])) => void;
  onIndexDocument: (item: CustomSemanticDoc) => void;
  onSendToDraft?: (content: string, title: string) => void;
  onPersistDoc?: (doc: SavedDocumentRecord) => Promise<void> | void;
  onDeleteDoc?: (docId: string, storagePath?: string) => void;
  onRenameDoc?: (docId: string, titulo: string) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  uid?: string;
  orgId?: string;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
}

export function DocumentsView({
  docs,
  onChangeDocs,
  onIndexDocument,
  onSendToDraft,
  onPersistDoc,
  onDeleteDoc,
  onRenameDoc,
  onLoadMore,
  hasMore,
  uid,
  orgId,
  isAuthenticated,
  onRequireSignIn,
}: DocumentsViewProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [error, setError] = useState("");
  const [activeDocId, setActiveDocId] = useState<string>(docs[0]?.id ?? "");
  const [question, setQuestion] = useState("");
  const [qaHistory, setQaHistory] = useState<DocumentQaEntry[]>([]);
  const [asking, setAsking] = useState(false);
  const [indexedNotice, setIndexedNotice] = useState("");
  const [searchText, setSearchText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedDocumentRecord | null>(null);
  const [renamingId, setRenamingId] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [lastTrace, setLastTrace] = useState<LegalTrace | null>(null);
  const [traceDocId, setTraceDocId] = useState("");
  const [analysisSources, setAnalysisSources] = useState<CitationSource[]>([]);
  const [sourcesDocId, setSourcesDocId] = useState("");
  const [caseDraft, setCaseDraft] = useState<ExpedienteMetadata>({
    caseId: "",
    caseNumber: "", jurisdiction: "", court: "", district: "", clientName: "",
    opposingParty: "", clientRole: "", proceduralStage: "", status: "activo",
    openedAt: "", assignedTo: "", notes: "", tasks: [],
  });
  const [caseSaving, setCaseSaving] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskDateVerified, setTaskDateVerified] = useState(false);
  const [taskDateSource, setTaskDateSource] = useState("");
  const [taskPriority, setTaskPriority] = useState<ExpedienteTask["priority"]>("media");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredDocs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        d.fileName.toLowerCase().includes(q) ||
        d.analysis.titulo.toLowerCase().includes(q) ||
        d.analysis.tipoDocumento.toLowerCase().includes(q)
    );
  }, [docs, searchText]);

  const activeDoc = docs.find((d) => d.id === activeDocId) ?? null;

  useEffect(() => {
    let cancelled = false;
    const emptyMetadata: ExpedienteMetadata = {
      caseId: activeDoc?.caseMetadata?.caseId || (activeDoc ? `legacy-${activeDoc.id}` : ""),
      caseNumber: "", jurisdiction: "", court: "", district: "", clientName: "",
      opposingParty: "", clientRole: "", proceduralStage: "", status: "activo",
      openedAt: "", assignedTo: "", notes: "", tasks: [],
    };
    setCaseDraft(activeDoc?.caseMetadata ?? emptyMetadata);
    // A matching case number is descriptive, not a unique identity. Never auto-link
    // documents by number; only an explicit, stable caseId may group records.
    setTaskTitle("");
    setTaskDescription("");
    setTaskDueDate("");
    setTaskDateVerified(false);
    setTaskDateSource("");
    setTaskPriority("media");
    return () => { cancelled = true; };
  }, [activeDocId, uid]);

  useEffect(() => {
    if (!activeDocId && docs.length > 0) setActiveDocId(docs[0].id);
    if (activeDocId && docs.length > 0 && !docs.some((doc) => doc.id === activeDocId)) {
      setActiveDocId(docs[0].id);
    }
  }, [activeDocId, docs]);

  // Load persisted QA subcollection when selecting a document
  useEffect(() => {
    if (!activeDocId || !uid) {
      setQaHistory(activeDoc?.qaHistory ?? []);
      return;
    }
    let cancelled = false;
    void loadDocumentQa(uid, activeDocId)
      .then((items) => {
        if (!cancelled) setQaHistory(items);
      })
      .catch(() => {
        if (!cancelled) setQaHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDocId, uid]);

  const handleAnalyze = async () => {
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para analizar expedientes.");
      onRequireSignIn?.();
      return;
    }
    if (!selectedFile) {
      setError("Selecciona primero un archivo PDF, DOCX, XLSX, PPTX o TXT.");
      return;
    }

    setAnalyzing(true);
    setError("");
    setQaHistory([]);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (prompt.trim()) formData.append("prompt", prompt.trim());

      const res = await authenticatedFetch("/api/documents/analyze", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Error (${res.status}) al analizar el documento.`);
      }

      const newId = `doc-${Date.now()}`;
      let storagePath: string | undefined;
      let downloadURL: string | undefined;
      let chunkCount = 0;
      let indexedAt: string | undefined;
      let pendingChunks: DocumentChunkRecord[] = [];
      const documentText = String(data.documentText || data.extractedTextPreview || "").slice(0, 120000);

      // Upload original binary file to Firebase Storage (non-blocking fallback if Storage not yet enabled)
      if (uid) {
        try {
          const uploaded = await uploadExpedienteFile(uid, newId, selectedFile);
          storagePath = uploaded.storagePath;
          downloadURL = uploaded.downloadURL;
        } catch {
          setIndexedNotice(
            "Análisis guardado en Firestore. Habilita Firebase Storage para respaldar el archivo binario original."
          );
          setTimeout(() => setIndexedNotice(""), 5000);
        }
      }

      if (uid && documentText.trim()) {
        try {
          const indexRes = await authenticatedFetch("/api/documents/index", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: documentText, fileName: data.fileName, mimeType: data.mimeType }),
          });
          const indexData = await indexRes.json();
          if (!indexRes.ok) throw new Error(indexData.error || "No se pudo indexar el contenido documental.");
          pendingChunks = Array.isArray(indexData.chunks) ? indexData.chunks : [];
          chunkCount = Number(indexData.chunkCount || pendingChunks.length);
          indexedAt = typeof indexData.indexedAt === "string" ? indexData.indexedAt : new Date().toISOString();
        } catch (indexError: any) {
          setIndexedNotice(indexError?.message || "El análisis se guardó, pero la indexación semántica quedó pendiente.");
          setTimeout(() => setIndexedNotice(""), 7000);
        }
      } else {
        setIndexedNotice("El documento fue analizado, pero no se obtuvo texto suficiente para indexarlo íntegramente.");
        setTimeout(() => setIndexedNotice(""), 7000);
      }

      const newRecord: SavedDocumentRecord = {
        id: newId,
        fileName: data.fileName,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        analyzedAt: new Date().toISOString(),
        analysis: data.analysis,
        extractedTextPreview: data.extractedTextPreview,
        storagePath,
        downloadURL,
        orgId,
        chunkCount: 0,
        indexedAt: undefined,
        extractionStatus: data.extractionStatus === "complete" ? "complete" : data.extractionStatus === "partial" ? "partial" : "unavailable",
      };

      // Persist the parent record first; Firestore rules require it before child chunks.
      await onPersistDoc?.(newRecord);
      if (uid && pendingChunks.length > 0) {
        try {
          await saveDocumentChunks(uid, newId, pendingChunks, orgId);
          newRecord.chunkCount = chunkCount;
          newRecord.indexedAt = indexedAt;
          await saveUserDocument(uid, newRecord, orgId);
        } catch (chunkError: any) {
          newRecord.chunkCount = 0;
          newRecord.indexedAt = undefined;
          setIndexedNotice(chunkError?.message || "El documento se guardó, pero no se pudo persistir su índice RAG.");
          setTimeout(() => setIndexedNotice(""), 7000);
        }
      }
      onChangeDocs((prev) => [newRecord, ...prev]);
      setActiveDocId(newRecord.id);
      setLastTrace(data.legalTrace ?? null);
      setTraceDocId(newRecord.id);
      setAnalysisSources(Array.isArray(data.sources) ? data.sources.filter((source: any) => typeof source?.url === "string") : []);
      setSourcesDocId(newRecord.id);
      setPrompt("");
    } catch (err: any) {
      setError(err?.message || "No se pudo analizar el documento.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReindex = async () => {
    if (!activeDoc || !uid) {
      setError("No se pudo identificar el expediente o la sesión del usuario.");
      return;
    }
    if (!selectedFile) {
      fileInputRef.current?.click();
      return;
    }
    const normalizedName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    if (normalizedName(selectedFile.name) !== activeDoc.fileName) {
      setError("El archivo seleccionado no coincide con el original del expediente activo. Selecciona el archivo original correcto.");
      return;
    }
    setReindexing(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const response = await authenticatedFetch("/api/documents/reindex", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo reconstruir el índice documental.");
      const chunks = Array.isArray(data.chunks) ? data.chunks as DocumentChunkRecord[] : [];
      if (chunks.length === 0) throw new Error("El servidor no devolvió fragmentos documentales.");
      // Replace the previous index only after extraction and embedding have completed.
      await saveDocumentChunks(uid, activeDoc.id, chunks, activeDoc.orgId || orgId);
      const updatedDoc: SavedDocumentRecord = {
        ...activeDoc,
        extractedTextPreview: String(data.extractedTextPreview || activeDoc.extractedTextPreview || ""),
        chunkCount: Number(data.chunkCount || chunks.length),
        indexedAt: String(data.indexedAt || new Date().toISOString()),
        extractionStatus: data.extractionStatus === "partial" ? "partial" : "complete",
      };
      if (onPersistDoc) await onPersistDoc(updatedDoc);
      else await saveUserDocument(uid, updatedDoc, orgId);
      onChangeDocs((prev) => prev.map((item) => item.id === updatedDoc.id ? updatedDoc : item));
      setIndexedNotice(`Índice RAG reconstruido: ${updatedDoc.chunkCount} fragmentos disponibles para este expediente.`);
      setTimeout(() => setIndexedNotice(""), 6000);
    } catch (err: any) {
      setError(err?.message || "No se pudo reconstruir el índice. El índice anterior se conserva si la operación no llegó a persistirse.");
    } finally {
      setReindexing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !activeDoc || asking) return;
    if (!isAuthenticated) {
      setError("Inicia sesión con Google para hacer preguntas sobre el documento.");
      onRequireSignIn?.();
      return;
    }
    setAsking(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("question", question.trim());
      const stableCaseId = activeDoc.caseMetadata?.caseId || caseDraft.caseId || `legacy-${activeDoc.id}`;
      const persistedCaseDocuments = uid
        ? await loadDocumentsByCaseId(uid, stableCaseId)
        : [];
      const documentsById = new Map(persistedCaseDocuments.map((item) => [item.id, item]));
      docs.forEach((item) => {
        if (item.caseMetadata?.caseId === stableCaseId) documentsById.set(item.id, item);
      });
      const linkedDocuments = Array.from(documentsById.values()).filter((item) =>
        item.id !== activeDoc.id && item.caseMetadata?.caseId === stableCaseId
      );
      const caseDocuments = [activeDoc, ...linkedDocuments];
      const caseMaster = caseDocuments.find((item) => item.mimeType === "application/x-lexia-case");
      const caseMetadataSource = caseMaster?.caseMetadata ?? activeDoc.caseMetadata ?? caseDraft;
      if (caseDocuments.length > 8) {
        throw new Error("Este flujo admite hasta 8 registros vinculados por consulta para mantener una recuperación documental acotada. Divide la consulta por grupos de documentos.");
      }
      const documentBearingDocs = caseDocuments.filter((item) =>
        item.mimeType !== "application/x-lexia-case"
      );
      const documentContext = [
        `Expediente: ${caseMetadataSource.caseNumber || "Número no registrado"}`,
        `Fuero: ${caseMetadataSource.jurisdiction || "No registrado"}`,
        `Juzgado: ${caseMetadataSource.court || "No registrado"}`,
        `Circunscripción: ${caseMetadataSource.district || "No registrada"}`,
        `Cliente: ${caseMetadataSource.clientName || "No registrado"}`,
        `Contraparte: ${caseMetadataSource.opposingParty || "No registrada"}`,
        `Etapa procesal: ${caseMetadataSource.proceduralStage || "No registrada"}`,
        ...caseDocuments.map((item, index) => [
          `DOCUMENTO ${index + 1}: ${item.fileName}`,
          `Tipo: ${item.analysis.tipoDocumento}`,
          `Título: ${item.analysis.titulo}`,
          `Resumen: ${item.analysis.resumenEjecutivo}`,
          `Partes: ${item.analysis.partes.join("; ")}`,
          `Fechas clave: ${item.analysis.fechasClave.map((date) => `${date.fecha}: ${date.descripcion}`).join("; ")}`,
          `Montos y plazos: ${item.analysis.montosYPlazos.join("; ")}`,
          `Normas mencionadas: ${item.analysis.normasAplicables.join("; ")}`,
          `Riesgos: ${item.analysis.riesgosDetectados.map((risk) => `${risk.nivel}: ${risk.clausula} — ${risk.detalle}`).join("; ")}`,
          `Recomendaciones: ${item.analysis.recomendaciones.join("; ")}`,
        ].join("\n")),
      ].join("\n\n").slice(0, 30000);
      formData.append("documentContext", documentContext);
      const documentIds = documentBearingDocs.map((item) => item.id);
      if (documentBearingDocs.length > 0) {
        const unindexed = documentBearingDocs.filter((item) => !item.chunkCount);
        if (unindexed.length > 0) {
          throw new Error(`Para consultar el expediente completo, primero indexa todos los documentos vinculados: ${unindexed.map((item) => item.fileName).join(", ")}.`);
        }
      }
      if (documentIds.length === 0 && !selectedFile && !activeDoc.extractedTextPreview && !activeDoc.analysis.resumenEjecutivo.trim()) {
        throw new Error("Este expediente todavía no contiene documentos analizables. Adjunta un archivo y vincúlalo expresamente mediante el ID permanente del expediente para consultarlo.");
      }
      if (documentIds.length > 0) {
        formData.append("documentIds", JSON.stringify(documentIds));
      } else if (
        selectedFile &&
        selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) === activeDoc.fileName
      ) {
        formData.append("file", selectedFile);
      } else {
        const fallbackContext =
          `${activeDoc.analysis.titulo}\n` +
          `${activeDoc.analysis.resumenEjecutivo}\n` +
          (activeDoc.extractedTextPreview ?? "");
        formData.append("contextText", fallbackContext);
      }

      const res = await authenticatedFetch("/api/documents/ask", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "No se pudo responder la pregunta.");
      }

      const sourceLinks = Array.isArray(data.sources)
        ? data.sources
            .filter((source: any) => typeof source?.url === "string" && /^https?:\/\//i.test(source.url))
            .slice(0, 12)
            .map((source: any) => {
              const kind = source.hierarchy === "primaria" ? "Fuente oficial primaria" : source.hierarchy === "secundaria" ? "Fuente secundaria" : "Fuente no clasificada";
              return `- [${kind}: ${String(source.title || "Recurso consultado").replace(/[\[\]]/g, "")}](${source.url})`;
            })
        : [];
      const evidenceLinks = Array.isArray(data.documentEvidence)
        ? data.documentEvidence.slice(0, 8).map((item: any) => {
            const reference = String(item.reference || "D");
            const location = String(item.location || "Ubicación no identificada");
            const chunk = Number(item.chunkIndex || 0);
            const excerpt = String(item.excerpt || "").replace(/\s+/g, " ").slice(0, 500);
            return `- [${reference}] ${location} · fragmento ${chunk}: “${excerpt}${excerpt.length >= 500 ? "…" : ""}”`;
          })
        : [];
      const answerWithSources = [
        String(data.answer || ""),
        ...(evidenceLinks.length > 0 ? ["", "Evidencia documental recuperada:", ...evidenceLinks] : []),
        ...(sourceLinks.length > 0 ? ["", "Fuentes jurídicas consultadas:", ...sourceLinks] : []),
      ].join("\n");
      const entry: DocumentQaEntry = {
        id: `qa-${Date.now()}`,
        q: question.trim(),
        a: answerWithSources,
        createdAt: new Date().toISOString(),
      };
      setQaHistory((prev) => [...prev, entry]);
      if (data.legalTrace) {
        setLastTrace(data.legalTrace);
        setTraceDocId(activeDoc.id);
      }
      if (Array.isArray(data.sources)) {
        setAnalysisSources(data.sources.filter((source: any) => typeof source?.url === "string"));
        setSourcesDocId(activeDoc.id);
      }
      setQuestion("");

      if (uid) {
        try {
          await saveDocumentQaEntry(uid, activeDoc.id, entry, orgId);
        } catch {
          setIndexedNotice("La respuesta se generó, pero no se pudo guardar en el historial persistente de este expediente.");
          setTimeout(() => setIndexedNotice(""), 7000);
        }
      }
    } catch (err: any) {
      setError(err?.message || "Error al consultar el documento.");
    } finally {
      setAsking(false);
    }
  };

  const handleCreateCase = async () => {
    if (!isAuthenticated) {
      setError("Inicia sesión para registrar un expediente.");
      onRequireSignIn?.();
      return;
    }
    const now = new Date().toISOString();
    const newCase: SavedDocumentRecord = {
      id: `case-${Date.now()}`,
      fileName: "Expediente sin documento",
      mimeType: "application/x-lexia-case",
      sizeBytes: 0,
      analyzedAt: now,
      analysis: {
        titulo: "Nuevo expediente",
        tipoDocumento: "Expediente",
        resumenEjecutivo: "Expediente registrado. Adjunta documentos para iniciar el análisis jurídico.",
        partes: [],
        fechasClave: [],
        montosYPlazos: [],
        riesgosDetectados: [],
        normasAplicables: [],
        recomendaciones: [],
      },
      extractionStatus: "unavailable",
      chunkCount: 0,
      caseMetadata: {
        caseId: `case-${crypto.randomUUID()}`,
        caseNumber: "", jurisdiction: "", court: "", district: "", clientName: "",
        opposingParty: "", clientRole: "", proceduralStage: "", status: "activo",
        openedAt: now.slice(0, 10), assignedTo: "", notes: "", tasks: [],
      },
    };
    try {
      if (onPersistDoc) await onPersistDoc(newCase);
      else if (uid) await saveUserDocument(uid, newCase, orgId);
      onChangeDocs((prev) => [newCase, ...prev]);
      setActiveDocId(newCase.id);
      setIndexedNotice("Expediente creado. Completa sus datos y vincula los documentos mediante el mismo número de expediente.");
      setTimeout(() => setIndexedNotice(""), 6000);
    } catch (err: any) {
      setError(err?.message || "No se pudo crear el expediente.");
    }
  };

  const handleSaveCaseMetadata = async () => {
    if (!activeDoc) return;
    setCaseSaving(true);
    setError("");
    try {
      const persistedCaseId = activeDoc.caseMetadata?.caseId;
      const stableCaseId = persistedCaseId || caseDraft.caseId || `legacy-${activeDoc.id}`;
      if (persistedCaseId && caseDraft.caseId && persistedCaseId !== caseDraft.caseId) {
        throw new Error("La identidad permanente del expediente no puede modificarse.");
      }
      // Query errors abort the save; they are never interpreted as an empty case.
      const relatedById = uid ? await loadDocumentsByCaseId(uid, stableCaseId) : [];
      const related = [...new Map([...relatedById, activeDoc].map((item) => [item.id, item])).values()];
      const targetRecord = activeDoc.mimeType === "application/x-lexia-case"
        ? activeDoc
        : related.find((item) => item.mimeType === "application/x-lexia-case") ?? activeDoc;
      const caseMetadata = { ...caseDraft, caseId: stableCaseId };
      const updatedRecords = related.map((item) => ({ ...item, caseMetadata }));
      for (const updatedDoc of updatedRecords) {
        // Count/audit the case-level save once; propagate linkage to sibling records
        // without inflating the document-analysis usage metric.
        if (updatedDoc.id === targetRecord.id && onPersistDoc) await onPersistDoc(updatedDoc);
        else if (uid) await saveUserDocument(uid, updatedDoc, orgId);
      }
      setCaseDraft(caseMetadata);
      onChangeDocs((prev) => {
        const next = new Map(prev.map((item) => [item.id, item]));
        updatedRecords.forEach((item) => next.set(item.id, item));
        return Array.from(next.values());
      });
      setIndexedNotice("Datos del expediente guardados en el registro principal.");
      setTimeout(() => setIndexedNotice(""), 4000);
    } catch (err: any) {
      setError(err?.message || "No se pudieron guardar los datos del expediente.");
    } finally {
      setCaseSaving(false);
    }
  };

  const handleAddCaseTask = () => {
    const title = taskTitle.trim();
    if (!title) return;
    const task: ExpedienteTask = {
      id: `task-${Date.now()}`,
      title,
      description: taskDescription.trim(),
      dueDate: taskDueDate || undefined,
      dueDateVerified: taskDueDate ? taskDateVerified && Boolean(taskDateSource.trim()) : false,
      dateSource: taskDateSource.trim() || undefined,
      status: "pendiente",
      priority: taskPriority,
      createdAt: new Date().toISOString(),
    };
    setCaseDraft((prev) => ({ ...prev, tasks: [...prev.tasks, task].slice(-100) }));
    setTaskTitle("");
    setTaskDescription("");
    setTaskDueDate("");
    setTaskDateVerified(false);
    setTaskDateSource("");
    setTaskPriority("media");
  };

  const handleUpdateCaseTask = (taskId: string, patch: Partial<ExpedienteTask>) => {
    setCaseDraft((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) => task.id === taskId
        ? {
            ...task,
            ...patch,
            ...(patch.status ? { completedAt: patch.status === "cumplida" ? new Date().toISOString() : undefined } : {}),
          }
        : task),
    }));
  };

  const handlePrepareDraft = (doc: SavedDocumentRecord) => {
    const a = doc.analysis;
    const context = [
      `EXPEDIENTE: ${caseDraft.caseNumber || "Número no registrado"}`,
      `Fuero: ${caseDraft.jurisdiction || "No registrado"}`,
      `Juzgado: ${caseDraft.court || "No registrado"}`,
      `Circunscripción: ${caseDraft.district || "No registrada"}`,
      `Cliente: ${caseDraft.clientName || "No registrado"}`,
      `Contraparte: ${caseDraft.opposingParty || "No registrada"}`,
      `Etapa procesal: ${caseDraft.proceduralStage || "No registrada"}`,
      `Actuaciones registradas: ${(caseDraft.tasks ?? []).map((task) => `${task.title} [${task.status}] ${task.dueDate ? `Vence: ${task.dueDate}` : ""}`).join("; ")}`,
      `DOCUMENTO BASE: ${doc.fileName}`,
      `Título: ${a.titulo}`,
      `Tipo: ${a.tipoDocumento}`,
      `RESUMEN EJECUTIVO:\n${a.resumenEjecutivo}`,
      a.partes.length ? `PARTES Y ORGANISMOS:\n${a.partes.map((item) => `- ${item}`).join("\n")}` : "",
      a.fechasClave.length ? `FECHAS IDENTIFICADAS:\n${a.fechasClave.map((item) => `- ${item.fecha}: ${item.descripcion}`).join("\n")}` : "",
      a.montosYPlazos.length ? `MONTOS Y PLAZOS:\n${a.montosYPlazos.map((item) => `- ${item}`).join("\n")}` : "",
      a.riesgosDetectados.length ? `RIESGOS DETECTADOS:\n${a.riesgosDetectados.map((item) => `- [${item.nivel}] ${item.clausula}: ${item.detalle}`).join("\n")}` : "",
      a.normasAplicables.length ? `NORMAS MENCIONADAS (requieren verificación oficial):\n${a.normasAplicables.map((item) => `- ${item}`).join("\n")}` : "",
      a.recomendaciones.length ? `ACTUACIONES Y RECOMENDACIONES:\n${a.recomendaciones.map((item) => `- ${item}`).join("\n")}` : "",
      "INSTRUCCIÓN DE REDACCIÓN: utilizar estos datos como contexto documental. No agregar hechos, fechas, partes, pretensiones ni pruebas que no consten. Verificar toda norma y plazo en fuentes oficiales paraguayas. Señalar los datos procesales faltantes en lugar de inventarlos.",
    ].filter(Boolean).join("\n\n");
    onSendToDraft?.(context, `Borrador basado en ${a.titulo || doc.fileName}`);
  };

  const handleSendToSemantic = (doc: SavedDocumentRecord) => {
    onIndexDocument({
      id: `idx-${doc.id}`,
      title: doc.analysis.titulo || doc.fileName,
      citation: doc.fileName,
      area: doc.analysis.tipoDocumento || "Expediente",
      summary: `${doc.analysis.resumenEjecutivo} Normas: ${doc.analysis.normasAplicables.join(", ")}`,
    });
    setIndexedNotice("Agregado a tu biblioteca de búsqueda semántica.");
    setTimeout(() => setIndexedNotice(""), 3000);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    onChangeDocs((prev) => prev.filter((d) => d.id !== id));
    onDeleteDoc?.(id, deleteTarget.storagePath);
    if (activeDocId === id) {
      const next = docs.find((d) => d.id !== id);
      setActiveDocId(next?.id ?? "");
      setQaHistory([]);
    }
    setDeleteTarget(null);
  };

  const submitRename = (id: string) => {
    const clean = renameValue.trim();
    if (clean) {
      onChangeDocs((prev) =>
        prev.map((d) => (d.id === id ? { ...d, analysis: { ...d.analysis, titulo: clean } } : d))
      );
      onRenameDoc?.(id, clean);
    }
    setRenamingId("");
  };

  const getRiskStyle = (level: string) => {
    const l = level.toLowerCase();
    if (l.includes("alto")) return "text-[#9E1B32] font-semibold";
    if (l.includes("medio")) return "text-[#B45309] font-semibold";
    return "text-[#166534] font-semibold";
  };

  const buildReportExport = (doc: SavedDocumentRecord) => {
    const a = doc.analysis;
    return [
      `Archivo: ${doc.fileName} (${formatBytes(doc.sizeBytes)})`,
      `Tipo: ${a.tipoDocumento}`,
      "",
      `RESUMEN EJECUTIVO\n${a.resumenEjecutivo}`,
      a.partes.length ? `\nPARTES\n${a.partes.map((x) => `- ${x}`).join("\n")}` : "",
      a.normasAplicables.length
        ? `\nNORMAS APLICABLES\n${a.normasAplicables.map((x) => `- ${x}`).join("\n")}`
        : "",
      a.riesgosDetectados.length
        ? `\nRIESGOS DETECTADOS\n${a.riesgosDetectados.map((r) => `- [${r.nivel}] ${r.clausula}: ${r.detalle}`).join("\n")}`
        : "",
      a.recomendaciones.length
        ? `\nRECOMENDACIONES\n${a.recomendaciones.map((x) => `- ${x}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">Analizador de Expedientes</h1>
        <p className="text-sm text-[#4B5563]">
          Sube contratos, demandas, dictámenes o planillas en formato PDF, Word (.docx), Excel
          (.xlsx) o PowerPoint (.pptx) para extraer puntos clave, riesgos y fundamentos bajo derecho
          paraguayo.
        </p>
      </div>

      {/* Upload Box */}
      <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#4B5563]">Registra un expediente primero o analiza un documento para incorporarlo a su seguimiento.</p>
          <button type="button" onClick={() => void handleCreateCase()} className="px-4 py-2 text-xs font-medium text-[#162B4D] border border-[#C7D2E0] hover:bg-[#F3F6FA] rounded-md cursor-pointer">
            Crear expediente vacío
          </button>
        </div>
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-[#9CA3AF] hover:border-[#162B4D] bg-[#F9FAFB] p-6 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setSelectedFile(f);
              setError("");
            }}
          />
          <Upload className="w-6 h-6 mx-auto text-[#162B4D]" />
          <p className="mt-2 text-sm font-medium text-[#111827]">
            {selectedFile ? selectedFile.name : "Haz clic para seleccionar un expediente o contrato"}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} · Validación estricta de formato y firma binaria`
              : "Compatible con PDF, DOCX, XLSX, PPTX, TXT y CSV (máx. 20 MB)"}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enfoque opcional (ej. revisar cláusulas de rescisión, multas y fuero judicial)"
            className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
          />
          <button
            type="button"
            disabled={analyzing || !selectedFile}
            onClick={() => void handleAnalyze()}
            className="px-5 py-2 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {analyzing ? "Analizando..." : "Analizar documento"}
          </button>
        </div>

        {error && (
          <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-3 py-2 rounded-md">
            {error}
          </p>
        )}
        {indexedNotice && (
          <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-3 py-2 rounded-md">
            {indexedNotice}
          </p>
        )}
      </section>

      {/* Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 space-y-3">
          <h2 className="text-sm font-semibold text-[#111827]">
            Expedientes analizados ({docs.length})
          </h2>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-2.5" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar expediente..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#D1D5DB] bg-white rounded-md"
            />
          </div>
          <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] max-h-[520px] overflow-y-auto">
            {filteredDocs.length === 0 ? (
              <p className="p-4 text-xs text-[#6B7280]">
                {docs.length === 0 ? "Aún no has analizado documentos." : "Sin resultados."}
              </p>
            ) : (
              filteredDocs.map((d) => (
                <div
                  key={d.id}
                  onClick={() => {
                    setActiveDocId(d.id);
                    setError("");
                  }}
                  className={`group px-4 py-3 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                    d.id === activeDocId ? "bg-[#EEF2F7]" : "hover:bg-[#F9FAFB]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {renamingId === d.id ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => submitRename(d.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") submitRename(d.id);
                          if (e.key === "Escape") setRenamingId("");
                        }}
                        className="w-full text-xs border border-[#162B4D] rounded px-1.5 py-0.5 bg-white"
                      />
                    ) : (
                      <p className="text-xs font-medium text-[#111827] truncate">
                        {d.analysis.titulo || d.fileName}
                      </p>
                    )}
                    <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                      {d.analysis.tipoDocumento} · {formatShortDate(d.analyzedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label="Renombrar expediente"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(d.id);
                        setRenameValue(d.analysis.titulo || d.fileName);
                      }}
                      className="p-1 text-[#6B7280] hover:text-[#162B4D] cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Eliminar expediente"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(d);
                      }}
                      className="p-1 text-[#6B7280] hover:text-[#9E1B32] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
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
              Cargar más expedientes
            </button>
          )}
        </aside>

        <section className="lg:col-span-8 bg-white border border-[#E5E7EB] p-6 space-y-6">
          {!activeDoc ? (
            <div className="py-12 text-center space-y-2">
              <FileText className="w-7 h-7 mx-auto text-[#9CA3AF]" />
              <p className="text-sm text-[#6B7280]">
                Selecciona un expediente analizado o sube uno nuevo para ver el informe completo.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#9E1B32]">
                    {activeDoc.analysis.tipoDocumento}
                  </p>
                  <h2 className="text-xl font-semibold text-[#111827]">
                    {activeDoc.analysis.titulo}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {activeDoc.fileName} · {formatBytes(activeDoc.sizeBytes)}
                    {activeDoc.downloadURL && (
                      <a
                        href={activeDoc.downloadURL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 inline-flex items-center gap-1 text-[#162B4D] underline"
                      >
                        Archivo original <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ExportButtons
                    title={activeDoc.analysis.titulo}
                    subtitle={activeDoc.fileName}
                    content={buildReportExport(activeDoc)}
                  />
                  <button
                    type="button"
                    onClick={() => handleSendToSemantic(activeDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#C7D2E0] hover:bg-[#F3F6FA] rounded-md cursor-pointer"
                    title="Guarda la ficha y el resumen; el contenido íntegro permanece indexado por expediente en su RAG propio"
                  >
                    Añadir ficha a biblioteca
                  </button>
                  {onSendToDraft && (
                    <button
                      type="button"
                      onClick={() => handlePrepareDraft(activeDoc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md cursor-pointer"
                    >
                      Preparar escrito
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] border border-[#D1D5DB] rounded-md whitespace-nowrap shrink-0">
                    <Search className="w-3.5 h-3.5" />
                    {activeDoc.chunkCount ? `RAG activo · ${activeDoc.chunkCount} fragmentos` : "Sin índice RAG"}
                  </span>
                  <button
                    type="button"
                    disabled={reindexing || analyzing}
                    onClick={() => void handleReindex()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#C7D2E0] hover:bg-[#F3F6FA] disabled:opacity-50 rounded-md cursor-pointer"
                    title={selectedFile ? "Reconstruir el índice con el archivo original seleccionado" : "Seleccionar el archivo original para reconstruir el índice"}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${reindexing ? "animate-spin" : ""}`} />
                    {reindexing ? "Reindexando..." : selectedFile ? "Reindexar original" : "Reindexar"}
                  </button>
                </div>
              </div>

              {activeDoc.extractedTextPreview && (
                <details className="border border-[#E5E7EB] bg-[#F9FAFB] p-4">
                  <summary className="text-sm font-medium text-[#162B4D] cursor-pointer">
                    Consultar vista previa del texto extraído
                  </summary>
                  <p className="mt-2 text-[11px] text-[#6B7280]">
                    Vista previa limitada a 12.000 caracteres. Para consultas sobre el documento completo utiliza el índice RAG o adjunta el original.
                  </p>
                  <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-[#374151]">
                    {activeDoc.extractedTextPreview}
                  </pre>
                </details>
              )}

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[#111827]">Resumen ejecutivo</h3>
                <p className="text-sm text-[#374151] leading-relaxed whitespace-pre-line">
                  {activeDoc.analysis.resumenEjecutivo}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-[#E5E7EB] pt-5">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Partes / Organismos</h3>
                  {activeDoc.analysis.partes.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">No especificadas.</p>
                  ) : (
                    <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside">
                      {activeDoc.analysis.partes.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Montos y plazos</h3>
                  {activeDoc.analysis.montosYPlazos.length === 0 ? (
                    <p className="text-xs text-[#6B7280]">No especificados.</p>
                  ) : (
                    <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside">
                      {activeDoc.analysis.montosYPlazos.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {activeDoc.analysis.fechasClave.length > 0 && (
                <div className="border-t border-[#E5E7EB] pt-5 space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Fechas clave</h3>
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                    {activeDoc.analysis.fechasClave.map((f, i) => (
                      <div key={i} className="px-4 py-2.5 flex justify-between gap-4 text-sm">
                        <span className="font-mono text-xs text-[#162B4D] shrink-0">{f.fecha}</span>
                        <span className="text-[#374151] text-right">{f.descripcion}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeDoc.analysis.riesgosDetectados.length > 0 && (
                <div className="border-t border-[#E5E7EB] pt-5 space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Riesgos detectados</h3>
                  <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                    {activeDoc.analysis.riesgosDetectados.map((r, i) => (
                      <div key={i} className="px-4 py-3 space-y-1 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#111827]">{r.clausula}</span>
                          <span className={`text-xs ${getRiskStyle(r.nivel)}`}>{r.nivel}</span>
                        </div>
                        <p className="text-xs text-[#4B5563] leading-relaxed">{r.detalle}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-[#E5E7EB] pt-5">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">
                    Normas paraguayas aplicables
                  </h3>
                  <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside">
                    {activeDoc.analysis.normasAplicables.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Recomendaciones</h3>
                  <ul className="space-y-1 text-sm text-[#374151] list-disc list-inside">
                    {activeDoc.analysis.recomendaciones.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {lastTrace && (
                <LegalTracePanel trace={lastTrace} title="Trazabilidad de investigación jurídica del expediente" />
              )}
              {sourcesDocId === activeDoc.id && analysisSources.length > 0 && (
                <section className="border-t border-[#E5E7EB] pt-5 space-y-2">
                  <h3 className="text-sm font-semibold text-[#111827]">Fuentes recuperadas durante el análisis</h3>
                  <ul className="space-y-1 text-xs text-[#374151]">
                    {analysisSources.map((source, index) => (
                      <li key={`${source.url}-${index}`}>
                        <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-[#162B4D] underline">
                          {source.title || source.url}
                        </a>
                        <span className="ml-2 text-[#6B7280]">
                          {source.hierarchy === "primaria" ? "Fuente oficial primaria" : source.hierarchy === "secundaria" ? "Fuente secundaria" : "Jerarquía no clasificada"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-[#6B7280]">La recuperación de un enlace no equivale por sí sola a la confirmación de vigencia ni de integridad normativa.</p>
                </section>
              )}

              <section className="border-t border-[#E5E7EB] pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#111827]">Gestión del expediente</h3>
                    <p className="text-xs text-[#6B7280]">Datos procesales, responsables, actuaciones pendientes y vencimientos documentados. Los documentos complementarios solo se vinculan mediante el ID permanente del expediente; el número no es una clave de asociación.</p>
                    <p className="mt-1 text-[11px] font-medium text-[#374151]">
                      {caseDraft.tasks.filter((task) => task.status === "pendiente" || task.status === "en_curso").length} actuaciones abiertas · {caseDraft.tasks.filter((task) => task.dueDate && task.dueDateVerified && task.dueDate < new Date().toLocaleDateString("en-CA") && task.status !== "cumplida" && task.status !== "cancelada").length} vencimientos confirmados superados
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={caseSaving}
                    onClick={() => void handleSaveCaseMetadata()}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    {caseSaving ? "Guardando..." : "Guardar expediente"}
                  </button>
                </div>
                {!activeDoc.caseMetadata?.caseId && <label className="block text-xs text-[#4B5563]">Vincular explícitamente a un expediente existente
                  <select value={(caseDraft.caseId || "").startsWith("legacy-") ? "" : (caseDraft.caseId || "")} onChange={(e) => setCaseDraft((p) => ({ ...p, caseId: e.target.value || `legacy-${activeDoc.id}` }))} className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]">
                    <option value="">Mantener como expediente independiente</option>
                    {docs.filter((item, index, all) => item.mimeType === "application/x-lexia-case" && Boolean(item.caseMetadata?.caseId) && all.findIndex((other) => other.caseMetadata?.caseId === item.caseMetadata?.caseId) === index).map((item) => <option key={item.caseMetadata!.caseId} value={item.caseMetadata!.caseId}>{item.caseMetadata!.caseNumber || "Sin número"} · {item.caseMetadata!.court || item.caseMetadata!.jurisdiction || "Órgano no indicado"} · {item.caseMetadata!.caseId}</option>)}
                  </select>
                </label>}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-xs text-[#4B5563]">ID permanente: {caseDraft.caseId || `legacy-${activeDoc.id}`} · N.º de expediente
                    <input value={caseDraft.caseNumber} onChange={(e) => setCaseDraft((p) => ({ ...p, caseNumber: e.target.value }))} placeholder="Número / año" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Fuero / jurisdicción
                    <input value={caseDraft.jurisdiction} onChange={(e) => setCaseDraft((p) => ({ ...p, jurisdiction: e.target.value }))} placeholder="Civil, penal, laboral..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Juzgado / órgano
                    <input value={caseDraft.court} onChange={(e) => setCaseDraft((p) => ({ ...p, court: e.target.value }))} placeholder="Juzgado, tribunal u órgano administrativo" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Circunscripción
                    <input value={caseDraft.district} onChange={(e) => setCaseDraft((p) => ({ ...p, district: e.target.value }))} placeholder="Circunscripción judicial" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Cliente / representado
                    <input value={caseDraft.clientName} onChange={(e) => setCaseDraft((p) => ({ ...p, clientName: e.target.value }))} placeholder="Nombre o razón social" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Contraparte
                    <input value={caseDraft.opposingParty} onChange={(e) => setCaseDraft((p) => ({ ...p, opposingParty: e.target.value }))} placeholder="Parte contraria" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Carácter de intervención
                    <input value={caseDraft.clientRole} onChange={(e) => setCaseDraft((p) => ({ ...p, clientRole: e.target.value }))} placeholder="Actor, demandado, querellante..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Etapa procesal
                    <input value={caseDraft.proceduralStage} onChange={(e) => setCaseDraft((p) => ({ ...p, proceduralStage: e.target.value }))} placeholder="Traslado, prueba, audiencia..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Estado
                    <select value={caseDraft.status} onChange={(e) => setCaseDraft((p) => ({ ...p, status: e.target.value as ExpedienteMetadata["status"] }))} className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]">
                      <option value="activo">Activo</option><option value="suspendido">Suspendido</option><option value="finalizado">Finalizado</option><option value="archivado">Archivado</option>
                    </select>
                  </label>
                  <label className="text-xs text-[#4B5563]">Fecha de apertura
                    <input type="date" value={caseDraft.openedAt} onChange={(e) => setCaseDraft((p) => ({ ...p, openedAt: e.target.value }))} className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                  <label className="text-xs text-[#4B5563]">Profesional responsable
                    <input value={caseDraft.assignedTo} onChange={(e) => setCaseDraft((p) => ({ ...p, assignedTo: e.target.value }))} placeholder="Responsable del seguimiento" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                  </label>
                </div>
                <label className="block text-xs text-[#4B5563]">Observaciones internas
                  <textarea value={caseDraft.notes} onChange={(e) => setCaseDraft((p) => ({ ...p, notes: e.target.value }))} rows={3} maxLength={4000} placeholder="Antecedentes de gestión, instrucciones del cliente y observaciones..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                </label>

                <div className="border-t border-[#E5E7EB] pt-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-[#111827]">Actuaciones y vencimientos</h4>
                    <p className="text-xs text-[#6B7280]">El sistema no calcula plazos procesales por inferencia. Marcá una fecha como confirmada únicamente cuando conste su fuente y cómputo.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <label className="text-xs text-[#4B5563] md:col-span-2">Actuación pendiente
                      <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Ej. Contestar traslado, ofrecer pruebas, presentar informe..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                    </label>
                    <label className="text-xs text-[#4B5563]">Descripción
                      <input value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} placeholder="Detalle de la gestión" className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                    </label>
                    <label className="text-xs text-[#4B5563]">Prioridad
                      <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as ExpedienteTask["priority"])} className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]">
                        <option value="urgente">Urgente</option><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
                      </select>
                    </label>
                    <label className="text-xs text-[#4B5563]">Fecha de vencimiento (si consta)
                      <input type="date" value={taskDueDate} onChange={(e) => { setTaskDueDate(e.target.value); setTaskDateVerified(false); }} className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                    </label>
                    <label className="text-xs text-[#4B5563]">Fuente de la fecha
                      <input value={taskDateSource} onChange={(e) => { setTaskDateSource(e.target.value); if (!e.target.value.trim()) setTaskDateVerified(false); }} placeholder="Notificación, providencia, cédula, resolución..." className="mt-1 w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm text-[#111827]" />
                    </label>
                    <label className="md:col-span-2 flex items-center gap-2 text-xs text-[#374151]">
                      <input type="checkbox" checked={taskDateVerified} disabled={!taskDueDate || !taskDateSource.trim()} onChange={(e) => setTaskDateVerified(e.target.checked)} />
                      Fecha y cómputo revisados por el profesional
                    </label>
                  </div>
                  <button type="button" disabled={!taskTitle.trim()} onClick={handleAddCaseTask} className="px-3 py-2 text-xs font-medium text-[#162B4D] border border-[#C7D2E0] hover:bg-[#F3F6FA] disabled:opacity-50 rounded-md cursor-pointer">Agregar actuación</button>
                  <div className="space-y-2">
                    {caseDraft.tasks.length === 0 ? <p className="text-xs text-[#6B7280]">No hay actuaciones registradas.</p> : caseDraft.tasks.map((task) => {
                      const today = new Date().toLocaleDateString("en-CA");
                      const overdue = Boolean(task.dueDate && task.dueDateVerified && task.dueDate < today && task.status !== "cumplida" && task.status !== "cancelada");
                      return (
                        <div key={task.id} className="border border-[#E5E7EB] p-3 flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-medium text-[#111827]">{task.title}</p>
                            {task.description && <p className="text-xs text-[#4B5563]">{task.description}</p>}
                            <p className="text-[11px] text-[#6B7280]">
                              Prioridad: {task.priority} · {task.dueDate ? `Vence: ${task.dueDate}` : "Sin fecha registrada"}
                              {task.dueDate && !task.dueDateVerified ? " · Fecha pendiente de confirmación" : ""}
                              {task.dateSource ? ` · Fuente: ${task.dateSource}` : ""}
                            </p>
                            {overdue && <p className="text-xs font-semibold text-[#9E1B32]">Vencimiento confirmado superado</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            <select value={task.status} onChange={(e) => handleUpdateCaseTask(task.id, { status: e.target.value as ExpedienteTask["status"] })} className="border border-[#D1D5DB] rounded px-2 py-1 text-xs">
                              <option value="pendiente">Pendiente</option><option value="en_curso">En curso</option><option value="cumplida">Cumplida</option><option value="cancelada">Cancelada</option>
                            </select>
                            <button type="button" onClick={() => setCaseDraft((p) => ({ ...p, tasks: p.tasks.filter((item) => item.id !== task.id) }))} className="text-xs text-[#9E1B32] underline">Eliminar</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              <CaseWorkspacePanel
                caseId={caseDraft.caseId || `legacy-${activeDoc.id}`}
                documents={docs.filter((item) => item.caseMetadata?.caseId === (caseDraft.caseId || `legacy-${activeDoc.id}`))}
                activeDocument={activeDoc}
              />

              {/* Grounded follow-up Q&A (now persisted to Firestore subcollection!) */}
              <div className="border-t border-[#E5E7EB] pt-5 space-y-4">
                <h3 className="text-sm font-semibold text-[#111827]">
                  Preguntas sobre este expediente ({qaHistory.length})
                </h3>
                {qaHistory.length > 0 && (
                  <div className="space-y-3">
                    {qaHistory.map((item) => (
                      <div key={item.id} className="bg-[#F9FAFB] border border-[#E5E7EB] p-4 space-y-2">
                        <p className="text-xs font-semibold text-[#162B4D]">{item.q}</p>
                        <MarkdownContent content={item.a} />
                      </div>
                    ))}
                  </div>
                )}
                <form onSubmit={(e) => void handleAsk(e)} className="flex gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ej. ¿Cuál es el plazo de preaviso para rescindir este contrato?"
                    className="flex-1 border border-[#D1D5DB] rounded-md px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {asking ? "Buscando..." : "Preguntar"}
                  </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar este expediente?"
        description={`Se eliminará «${deleteTarget?.analysis.titulo ?? ""}», su historial de preguntas y el archivo asociado (si Storage está habilitado).`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
