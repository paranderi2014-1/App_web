export type AppView =
  | "overview"
  | "chat"
  | "documents"
  | "drafts"
  | "research"
  | "search"
  | "voice"
  | "visuals"
  | "calculators"
  | "account";

export type OrgRole = "owner" | "admin" | "abogado" | "asistente" | "lectura";
export type SubscriptionPlan = "gratuito" | "profesional" | "estudio";

export interface Organization {
  id: string;
  name: string;
  ownerId: string;
  plan: SubscriptionPlan;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrgMember {
  uid: string;
  email: string;
  displayName: string;
  role: OrgRole;
  joinedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: string;
  createdAt: string;
}

export interface UsageSummary {
  monthKey: string;
  chatRequests: number;
  documentAnalyses: number;
  draftGenerations: number;
  researchQueries: number;
  semanticSearches: number;
  voiceMinutes: number;
  imageGenerations: number;
  updatedAt: string;
}

export interface ServerCapabilities {
  paidModelsEnabled: boolean;
  models: {
    chat: string[];
    deepResearch: boolean;
    imageGeneration: boolean;
    liveVoice: boolean;
    semanticSearch: boolean;
  };
}

export type NormativeStatus =
  | "vigente_verificada"
  | "modificada"
  | "derogada"
  | "pendiente_entrada_en_vigor"
  | "implementacion_gradual"
  | "proyecto_legislativo"
  | "antecedente_legislativo"
  | "no_comprobada";

export type SourceHierarchy = "primaria" | "secundaria" | "no_autorizada";

export interface LegalTraceAuxiliaryHit {
  id: string;
  citation: string;
  title: string;
  status: NormativeStatus;
  sourceUrl: string;
  sourceRole: "auxiliar_biblioteca_piloto" | "auxiliar_corpus_curado" | "metadata_liviana";
  warning?: string;
}

export interface LegalTraceSourceCheck {
  url: string;
  sourceId?: string;
  hierarchy: SourceHierarchy;
  reachable: boolean;
  httpStatus: number | null;
  fromCache: boolean;
  stale: boolean;
  changedSinceCache: boolean;
  title?: string;
  evidenceLevel: "full_html_text" | "pdf_metadata_only" | "unavailable";
  verificationStatus: NormativeStatus;
  error?: string;
}

export interface LegalTraceConflict {
  normKey: string;
  kind: "status_contradiction" | "content_hash_mismatch" | "effective_date_mismatch";
  description: string;
  sources: string[];
  possibleInterpretations: string[];
  missingInformation: string;
}

export interface LegalTrace {
  policyVersion: string;
  module: string;
  consultedAt: string;
  autoSearchActivated: boolean;
  intent: {
    needsLiveVerification: boolean;
    domains: string[];
    citedNumbers: string[];
    temporalRisk: boolean;
    jurisprudenceRisk: boolean;
    recommendedSourceIds: string[];
    reason: string;
  };
  overallStatus: NormativeStatus;
  overallStatusLabel: string;
  auxiliaryHits: LegalTraceAuxiliaryHit[];
  temporalNotes: Array<{
    citation: string;
    status: NormativeStatus;
    formalValidityNote: string;
    effectiveApplicationNote: string;
    datesSummary: string[];
  }>;
  conflicts: LegalTraceConflict[];
  officialChecks: LegalTraceSourceCheck[];
  unreachableSources: Array<{ url: string; label?: string; reason: string }>;
  cacheInvalidations: Array<{ url: string; previousHash?: string; newHash?: string }>;
  limitations: string[];
  primarySourceCount: number;
  secondarySourceCount: number;
  excludedSourceCount: number;
}

export interface OfficialSourceHealthRecord {
  id: string;
  label: string;
  url: string;
  reachable: boolean;
  httpStatus: number | null;
  responseMs: number | null;
  lastCheckedAt: string;
  error?: string;
}

export interface OfficialSourceCatalogItem {
  id: string;
  label: string;
  url: string;
  host: string;
  category: string;
  hierarchy: "primaria" | "secundaria";
  fallbackOrder: number;
  capabilities: string[];
  description: string;
  health: OfficialSourceHealthRecord | null;
}

export interface VerifiedJurisprudenceRecord {
  chamber: string;
  agreementAndSentence: string;
  decisionDate: string;
  caseNumber?: string;
  ratio: string;
  officialUrl: string;
  verificationStatus: "verified_official" | "no_comprobada";
  evidenceLevel: "full_html_text" | "unavailable";
  checkedAt: string;
  matchedIdentifiers: string[];
}

export interface CitationSource {
  url: string;
  title?: string;
  hierarchy?: SourceHierarchy;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  model?: string;
  sources?: CitationSource[];
  thought?: string;
  legalTrace?: LegalTrace;
}

export interface ChatThread {
  id: string;
  title: string;
  role: string;
  updatedAt: string;
  messageCount?: number;
  orgId?: string;
  ownerId?: string;
  messages: ChatMessage[];
  messagesLoaded?: boolean;
}

export interface DocumentRisk {
  nivel: string;
  clausula: string;
  detalle: string;
}

export interface DocumentDate {
  fecha: string;
  descripcion: string;
}

export interface DocumentAnalysis {
  titulo: string;
  tipoDocumento: string;
  resumenEjecutivo: string;
  partes: string[];
  fechasClave: DocumentDate[];
  montosYPlazos: string[];
  riesgosDetectados: DocumentRisk[];
  normasAplicables: string[];
  recomendaciones: string[];
}

export interface DocumentQaEntry {
  id: string;
  q: string;
  a: string;
  createdAt: string;
}

export type ExpedienteStatus = "activo" | "suspendido" | "finalizado" | "archivado";
export type ExpedienteTaskStatus = "pendiente" | "en_curso" | "cumplida" | "cancelada";
export type ExpedienteTaskPriority = "urgente" | "alta" | "media" | "baja";

export interface ExpedienteTask {
  id: string;
  title: string;
  description?: string;
  dueDate?: string;
  dueDateVerified: boolean;
  dateSource?: string;
  status: ExpedienteTaskStatus;
  priority: ExpedienteTaskPriority;
  createdAt: string;
  completedAt?: string;
}

export interface CaseTimelineEntry { id: string; eventDate: string; recordedAt: string; title: string; description: string; sourceLabel?: string; sourcePage?: string; verificationStatus: "verified" | "unverified" | "corrected"; }
export type CaseFactStatus = "alleged" | "admitted" | "denied" | "controversial" | "unverified";
export interface CaseFact { id: string; statement: string; status: CaseFactStatus; sourceLabel: string; sourcePage?: string; notes: string; }
export interface CaseEvidence { id: string; title: string; evidenceType: string; sourceLabel: string; sourcePage?: string; authenticityStatus: "not_assessed" | "verified" | "challenged"; admissibilityStatus: "not_assessed" | "admitted" | "challenged" | "excluded"; notes: string; }
export interface ExpedienteMetadata {
  caseId?: string;
  caseNumber: string;
  jurisdiction: string;
  court: string;
  district: string;
  clientName: string;
  opposingParty: string;
  clientRole: string;
  proceduralStage: string;
  status: ExpedienteStatus;
  openedAt: string;
  assignedTo: string;
  notes: string;
  tasks: ExpedienteTask[];
  timeline?: CaseTimelineEntry[];
  facts?: CaseFact[];
  evidence?: CaseEvidence[];
}

export interface SavedDocumentRecord {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  analyzedAt: string;
  analysis: DocumentAnalysis;
  extractedTextPreview?: string;
  storagePath?: string;
  downloadURL?: string;
  ownerId?: string;
  orgId?: string;
  qaHistory?: DocumentQaEntry[];
  chunkCount?: number;
  indexedAt?: string;
  extractionStatus?: "complete" | "partial" | "unavailable";
  caseMetadata?: ExpedienteMetadata;
}

export interface DocumentChunkRecord {
  id: string;
  chunkIndex: number;
  text: string;
  location: string;
  embedding: number[];
  ownerId?: string;
  orgId?: string;
}

export type DraftReviewStatus = "draft" | "pending_approval" | "approved" | "changes_requested";

export interface DraftVersion {
  id: string;
  versionNumber: number;
  title: string;
  docType: string;
  city: string;
  content: string;
  createdAt: string;
  createdByUid: string;
  createdByEmail: string;
  changeSummary: string;
}

export interface DraftAuditEvent {
  id: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  details: string;
  createdAt: string;
}

export interface DraftApproval {
  approvedAt: string;
  approvedByUid: string;
  approvedByEmail: string;
  approvedByName: string;
  professionalRegistration: string;
  declaration: string;
  versionNumber: number;
  contentHash?: string;
}

export interface SavedDraft {
  id: string;
  title: string;
  docType: string;
  city: string;
  content: string;
  updatedAt: string;
  model?: string;
  ownerId?: string;
  orgId?: string;
  versionNumber?: number;
  versions?: DraftVersion[];
  reviewStatus?: DraftReviewStatus;
  approval?: DraftApproval;
  auditTrail?: DraftAuditEvent[];
  legalTrace?: LegalTrace;
  sources?: CitationSource[];
  sourceWarning?: string;
}

export interface CustomSemanticDoc {
  id: string;
  title: string;
  citation: string;
  area: string;
  summary: string;
  updatedAt?: string;
  ownerId?: string;
  orgId?: string;
}

export type LegalStatus =
  | "vigente"
  | "modificada"
  | "derogada"
  | "jurisprudencia"
  | "proyecto";

export interface LegalCorpusItem {
  verificationStatus?: NormativeStatus;
  checkedAt?: string | null;
  evidenceLevel?: "curated_index_only" | "official_document_checked";
  verificationNote?: string;
  id: string;
  citation: string;
  title: string;
  area: string;
  year: string;
  status: LegalStatus;
  organ: string;
  statusNote?: string;
  summary: string;
  sourceLabel: string;
  sourceUrl: string;
}

export interface SemanticResultItem {
  id: string;
  citation: string;
  title: string;
  area: string;
  year: string;
  status?: LegalStatus;
  organ?: string;
  statusNote?: string;
  summary: string;
  sourceLabel: string;
  sourceUrl: string;
  isCustom: boolean;
  score: number;
}

export interface SavedResearch {
  id: string;
  mode: "web" | "deep";
  title: string;
  query: string;
  focus: string;
  status: string;
  report: string;
  sources: CitationSource[];
  thoughts?: string[];
  interactionId?: string;
  createdAt: string;
  updatedAt: string;
  ownerId?: string;
  orgId?: string;
}

export interface SavedVisual {
  id: string;
  prompt: string;
  imageSize: string;
  aspectRatio: string;
  model: string;
  storagePath?: string;
  downloadURL?: string;
  createdAt: string;
  ownerId?: string;
  orgId?: string;
}

export interface VoiceTranscriptLine {
  id: string;
  speaker: "user" | "model";
  text: string;
}

export interface SavedVoiceSession {
  id: string;
  title: string;
  mode: "live" | "translate";
  targetLanguage?: string;
  voiceName?: string;
  lines: VoiceTranscriptLine[];
  createdAt: string;
  updatedAt: string;
  ownerId?: string;
  orgId?: string;
}

export interface SavedCalculation {
  id: string;
  type: "laboral" | "plazos";
  title: string;
  inputsSummary: string;
  resultSummary: string;
  totalAmountPyg?: number;
  dueDate?: string;
  explanation?: string;
  createdAt: string;
  ownerId?: string;
  orgId?: string;
}

export interface PendingSyncOp {
  id: string;
  kind:
    | "chat"
    | "chat_delete"
    | "doc"
    | "doc_delete"
    | "doc_qa"
    | "draft"
    | "draft_delete"
    | "corpus"
    | "corpus_delete"
    | "research"
    | "research_delete"
    | "visual"
    | "visual_delete"
    | "voice"
    | "voice_delete"
    | "calc"
    | "calc_delete";
  entityId: string;
  uid: string;
  orgId: string;
  payload?: unknown;
  attempts: number;
  lastError?: string;
  createdAt: string;
}

export interface MigrationItemFailure {
  kind: "chat" | "doc" | "draft" | "corpus";
  id: string;
  title: string;
  error: string;
}

export interface MigrationReport {
  startedAt: string;
  completedAt?: string;
  totalLocal: number;
  migrated: number;
  skippedDuplicates: number;
  failed: MigrationItemFailure[];
  status: "idle" | "running" | "partial" | "completed";
}
