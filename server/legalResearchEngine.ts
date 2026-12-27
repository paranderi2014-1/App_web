import { PARAGUAY_LEGAL_CORPUS } from "./legalCorpus.ts";
import { searchLegalLibrary } from "./legalLibrary.ts";
import {
  defaultLegalStore,
  type LegalMetadataStore,
  type NormMetadataRecord,
} from "./legalCache.ts";
import {
  fetchOfficialSource,
  probeOfficialSourcesWithFallback,
} from "./legalConnectors.ts";
import {
  analyzeLegalQueryIntent,
  buildCitationVerificationReport,
  classifyTemporalStatus,
  detectVersionConflicts,
  LEGAL_SAFETY_POLICY_VERSION,
  NORMATIVE_STATUS_LABELS,
  type ComparableNormRecord,
  type LegalIntentAnalysis,
  type NormativeStatus,
  type VersionConflict,
} from "./legalSafety.ts";
import {
  classifySourceHierarchy,
  OFFICIAL_PARAGUAY_SOURCE_CATALOG,
  selectPrioritySources,
  type SourceHierarchy,
} from "./legalSources.ts";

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

export interface LegalTrace {
  policyVersion: string;
  module: string;
  consultedAt: string;
  autoSearchActivated: boolean;
  intent: LegalIntentAnalysis;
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
  conflicts: VersionConflict[];
  officialChecks: LegalTraceSourceCheck[];
  unreachableSources: Array<{ url: string; label?: string; reason: string }>;
  cacheInvalidations: Array<{ url: string; previousHash?: string; newHash?: string }>;
  limitations: string[];
  primarySourceCount: number;
  secondarySourceCount: number;
  excludedSourceCount: number;
}

function mapLegacyStatusToNormative(
  legacyStatus: string,
  extra?: { citationWarning?: string; versionStatus?: string }
): NormativeStatus {
  const s = legacyStatus.toLowerCase();
  const v = (extra?.versionStatus ?? "").toUpperCase();
  if (v.includes("GRADUAL")) return "implementacion_gradual";
  if (v.includes("REPEALED") || s === "derogada" || s === "repeal") return "derogada";
  if (v.includes("MODIFICATION") || s === "modificada" || s === "amendment") return "modificada";
  if (s === "proyecto") return "proyecto_legislativo";
  if (extra?.citationWarning && /ocr/i.test(extra.citationWarning)) return "no_comprobada";
  if (v.includes("ORIGINAL_TEXT_NOT_CONSOLIDATED")) return "antecedente_legislativo";
  if (s === "vigente") return "no_comprobada"; // Local curated item is auxiliary until live-verified
  return "no_comprobada";
}

function findCorpusKeywordHits(query: string, limit = 4) {
  const q = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const terms = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  if (terms.length === 0) return [];
  return PARAGUAY_LEGAL_CORPUS.map((item) => {
    const hay = `${item.citation} ${item.title} ${item.area} ${item.summary}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
    return { item, score };
  })
    .filter((x) => x.score >= (terms.length === 1 ? 1 : 2) || q.includes(x.item.citation.toLowerCase().slice(0, 12)))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}

export async function prepareDynamicLegalContext(
  query: string,
  options: {
    module: string;
    uid?: string;
    store?: LegalMetadataStore;
    fetchImpl?: typeof fetch;
    enableLiveProbe?: boolean;
    webSearchSupported?: boolean;
    forceRefresh?: boolean;
    referenceDateIso?: string;
    maxProbeSources?: number;
  }
): Promise<{
  intent: LegalIntentAnalysis;
  promptContext: string;
  legalTrace: LegalTrace;
}> {
  const store = options.store ?? defaultLegalStore;
  const consultedAt = new Date().toISOString();
  const referenceDateIso = options.referenceDateIso ?? consultedAt.slice(0, 10);
  const intent = analyzeLegalQueryIntent(query);
  const webSearchSupported = options.webSearchSupported ?? true;
  const autoSearchActivated = intent.needsLiveVerification && webSearchSupported;

  const limitations: string[] = [];
  if (intent.needsLiveVerification && !webSearchSupported) {
    limitations.push(
      "El modelo seleccionado no admite búsqueda web en tiempo real; la vigencia actual debe verificarse en fuentes oficiales."
    );
  }

  // 1. Auxiliary local search: Pilot Library (CPC 1337/1988 + amendments + repeals + CSJ 58859)
  const auxiliaryHits: LegalTraceAuxiliaryHit[] = [];
  const temporalNotes: LegalTrace["temporalNotes"] = [];
  const comparableRecords: ComparableNormRecord[] = [];
  const seenAux = new Set<string>();

  try {
    const libRes = searchLegalLibrary(query, 6);
    for (const rawHit of libRes.hits) {
      const hit = rawHit as Record<string, unknown>;
      const id = String(hit.id ?? "");
      if (!id || seenAux.has(id)) continue;
      seenAux.add(id);
      const citation = String(hit.citation ?? hit.title ?? id);
      const title = String(hit.title ?? citation);
      const status = mapLegacyStatusToNormative(String(hit.kind ?? hit.versionStatus ?? ""), {
        citationWarning: typeof hit.citationWarning === "string" ? hit.citationWarning : undefined,
        versionStatus: typeof hit.versionStatus === "string" ? hit.versionStatus : undefined,
      });
      const sourceUrl = String(hit.sourceUrl ?? "");
      const warning =
        typeof hit.citationWarning === "string"
          ? hit.citationWarning
          : status === "antecedente_legislativo"
            ? "Texto base piloto no consolidado; no sustituye verificación oficial de reformas."
            : status === "implementacion_gradual"
              ? "Disposición con implementación gradual; cotejar cronograma oficial antes de asumir operatividad plena."
              : undefined;

      auxiliaryHits.push({
        id,
        citation,
        title,
        status,
        sourceUrl,
        sourceRole: "auxiliar_biblioteca_piloto",
        warning,
      });

      if (status !== "no_comprobada" || warning) {
        comparableRecords.push({
          normKey: id.startsWith("py-law-1337-1988-art-") ? id : citation.split("—")[0].trim(),
          sourceUrl,
          sourceLabel: "Biblioteca piloto local",
          status,
          versionLabel: typeof hit.versionStatus === "string" ? hit.versionStatus : undefined,
          consultedAt,
        });
      }
    }
  } catch {
    limitations.push("Biblioteca documental local piloto no disponible temporalmente.");
  }

  // 2. Auxiliary lightweight metadata & relations store
  const metaMatches: NormMetadataRecord[] = store.findMetadataMatches(query, 5);
  for (const meta of metaMatches) {
    if (!seenAux.has(meta.id)) {
      seenAux.add(meta.id);
      auxiliaryHits.push({
        id: meta.id,
        citation: meta.citation,
        title: meta.title,
        status: meta.status,
        sourceUrl: meta.officialSourceUrl,
        sourceRole: "metadata_liviana",
        warning: meta.ocrWarning ? meta.verificationNote : undefined,
      });
    }
    const assessed = classifyTemporalStatus(
      {
        sanctionDate: meta.sanctionDate,
        promulgationDate: meta.promulgationDate,
        publicationDate: meta.publicationDate,
        entryIntoForceDate: meta.entryIntoForceDate,
        repealDate: meta.repealDate,
        gradualImplementation: meta.gradualImplementation,
        gradualEndYear: meta.gradualEndYear,
        verifiedOfficial: false, // Local metadata alone never upgrades to live-verified
        sourceHierarchy: meta.sourceHierarchy,
        modifiedBy: meta.relations.filter((r) => r.type === "modifies").map((r) => r.targetCitation),
        repealedBy: meta.relations.filter((r) => r.type === "repeals").map((r) => r.targetCitation),
        ocrWarning: meta.ocrWarning,
      },
      referenceDateIso
    );
    temporalNotes.push({
      citation: meta.citation,
      status: meta.status === "derogada" || meta.status === "implementacion_gradual" ? meta.status : assessed.status,
      formalValidityNote: assessed.formalValidityNote,
      effectiveApplicationNote: assessed.effectiveApplicationNote,
      datesSummary: assessed.datesSummary,
    });
    comparableRecords.push({
      normKey: meta.citation,
      sourceUrl: meta.officialSourceUrl,
      sourceLabel: "Metadatos jurídicos livianos",
      status: meta.status,
      effectiveDate: meta.entryIntoForceDate,
      consultedAt,
    });
  }

  // 3. Auxiliary curated corpus (keyword match, zero embedding latency/cost)
  for (const item of findCorpusKeywordHits(query, 4)) {
    if (seenAux.has(item.id)) continue;
    seenAux.add(item.id);
    const status = mapLegacyStatusToNormative(item.status);
    auxiliaryHits.push({
      id: item.id,
      citation: item.citation,
      title: item.title,
      status,
      sourceUrl: item.sourceUrl,
      sourceRole: "auxiliar_corpus_curado",
      warning:
        item.status === "derogada"
          ? item.statusNote || "Norma marcada como derogada en el índice auxiliar."
          : item.statusNote || "Ficha curada auxiliar; verificar vigencia actual en fuente oficial.",
    });
  }

  // 4. Optional live official portal probe with fallback chain
  let officialChecks: LegalTraceSourceCheck[] = [];
  let unreachableSources: Array<{ url: string; label?: string; reason: string }> = [];
  let cacheInvalidations: Array<{ url: string; previousHash?: string; newHash?: string }> = [];
  let cacheHits = 0;

  if (options.enableLiveProbe && intent.needsLiveVerification) {
    const preferred = selectPrioritySources(
      intent.recommendedSourceIds,
      Math.max(1, Math.min(options.maxProbeSources ?? 3, OFFICIAL_PARAGUAY_SOURCE_CATALOG.length))
    );
    const probe = await probeOfficialSourcesWithFallback(preferred, {
      store,
      fetchImpl: options.fetchImpl,
      maxReachable: 2,
      timeoutMs: 3200,
      forceRefresh: options.forceRefresh,
    });
    officialChecks = probe.results.map((r) => {
      if (r.fromCache) cacheHits++;
      return {
        url: r.url,
        sourceId: r.sourceId,
        hierarchy: r.hierarchy,
        reachable: r.reachable,
        httpStatus: r.httpStatus,
        fromCache: r.fromCache,
        stale: r.stale,
        changedSinceCache: r.changedSinceCache,
        title: r.title,
        evidenceLevel: r.evidenceLevel,
        verificationStatus: r.verificationStatus,
        error: r.error,
      };
    });
    unreachableSources = probe.unreachableSources;
    cacheInvalidations = probe.cacheInvalidations;

    if (unreachableSources.length > 0) {
      limitations.push(
        `Fuente(s) oficial(es) inaccesibles durante la consulta: ${unreachableSources.map((u) => u.label || u.url).join(", ")}.`
      );
    }
    if (cacheInvalidations.length > 0) {
      limitations.push(
        `Se detectó cambio de contenido en caché (${cacheInvalidations.length} documento(s)); la copia previa fue invalidada y no se considera vigente sin nueva verificación.`
      );
    }
  }

  // 5. Conflict detection across auxiliary + metadata records
  const conflicts = detectVersionConflicts(comparableRecords);
  if (conflicts.length > 0) {
    limitations.push(
      `Se detectaron ${conflicts.length} divergencia(s) o contradicción(es) entre fuentes/versiones; revisar detalle antes de concluir.`
    );
  }

  // 6. Report & privacy-safe trace persistence
  const report = buildCitationVerificationReport({
    sources: [
      ...officialChecks
        .filter((c) => c.reachable)
        .map((c) => ({
          url: c.url,
          title: c.title,
          fromCacheOnly: c.fromCache,
          changedSinceCache: c.changedSinceCache,
          verifiedLive: false,
        })),
      ...auxiliaryHits
        .filter((h) => h.sourceUrl)
        .slice(0, 6)
        .map((h) => ({
          url: h.sourceUrl,
          title: h.citation,
          fromCacheOnly: false,
          changedSinceCache: false,
          verifiedLive: false,
        })),
    ],
    excludedSourceCount: 0,
    unreachableSources,
    conflicts,
    consultedAt,
  });

  if (auxiliaryHits.length === 0 && officialChecks.filter((c) => c.reachable).length === 0) {
    limitations.push(
      "No se recuperaron coincidencias documentales directas en los recursos auxiliares ni en las fuentes consultadas."
    );
  }

  const legalTrace: LegalTrace = {
    policyVersion: LEGAL_SAFETY_POLICY_VERSION,
    module: options.module,
    consultedAt,
    autoSearchActivated,
    intent,
    overallStatus: report.overallStatus,
    overallStatusLabel: NORMATIVE_STATUS_LABELS[report.overallStatus],
    auxiliaryHits: auxiliaryHits.slice(0, 8),
    temporalNotes: temporalNotes.slice(0, 5),
    conflicts,
    officialChecks,
    unreachableSources,
    cacheInvalidations,
    limitations: [...new Set(limitations)],
    primarySourceCount: report.primarySourceCount,
    secondarySourceCount: report.secondarySourceCount,
    excludedSourceCount: report.excludedSourceCount,
  };

  store.recordTrace({
    module: options.module,
    query,
    autoSearchActivated,
    statuses: [
      report.overallStatus,
      ...auxiliaryHits.map((h) => h.status),
      ...temporalNotes.map((t) => t.status),
    ],
    sourceUrls: [
      ...officialChecks.filter((c) => c.reachable).map((c) => c.url),
      ...auxiliaryHits.map((h) => h.sourceUrl).filter(Boolean),
    ],
    unreachableSources: unreachableSources.map((u) => u.url),
    conflictCount: conflicts.length,
    cacheHits,
    cacheInvalidations: cacheInvalidations.length,
    uid: options.uid,
  });

  // 7. Build concise, structured prompt context for AI
  const sections: string[] = [];
  sections.push(
    `CONTEXTO DE VERIFICACIÓN DINÁMICA (${consultedAt}):\n` +
      `- Requerimiento de verificación normativa/jurisprudencial: ${intent.needsLiveVerification ? "SÍ" : "NO"} (${intent.reason}).\n` +
      `- Búsqueda web automática activada: ${autoSearchActivated ? "SÍ" : "NO"}.\n` +
      `- Portales oficiales prioritarios: ${selectPrioritySources(intent.recommendedSourceIds, 4).map((s) => `${s.label} (${s.url})`).join(" | ")}.`
  );

  if (auxiliaryHits.length > 0) {
    sections.push(
      "RECURSOS AUXILIARES LOCALES (NO sustituyen la verificación oficial actual):\n" +
        auxiliaryHits
          .slice(0, 6)
          .map(
            (h) =>
              `- [${h.status}] ${h.citation} — ${h.title} (${h.sourceRole}). Fuente: ${h.sourceUrl || "sin enlace"}${h.warning ? `. Advertencia: ${h.warning}` : ""}`
          )
          .join("\n")
    );
  }

  if (temporalNotes.length > 0) {
    sections.push(
      "CONTROL TEMPORAL Y DE VIGENCIA (metadatos livianos):\n" +
        temporalNotes
          .slice(0, 4)
          .map(
            (t) =>
              `- ${t.citation} [${t.status}]: ${t.formalValidityNote} ${t.effectiveApplicationNote}${t.datesSummary.length > 0 ? ` (${t.datesSummary.join("; ")})` : ""}`
          )
          .join("\n")
    );
  }

  if (conflicts.length > 0) {
    sections.push(
      "CONFLICTOS/DIVERGENCIAS DETECTADOS:\n" +
        conflicts
          .map((c) => `- ${c.description} Información faltante: ${c.missingInformation}`)
          .join("\n")
    );
  }

  if (unreachableSources.length > 0) {
    sections.push(
      "FUENTES OFICIALES INACCESIBLES EN ESTE INTENTO:\n" +
        unreachableSources.map((u) => `- ${u.label || u.url}: ${u.reason}`).join("\n")
    );
  }

  if (cacheInvalidations.length > 0) {
    sections.push(
      "ALERTA DE CACHÉ INVALIDADA:\n" +
        cacheInvalidations
          .map((ci) => `- ${ci.url}: cambió su hash SHA-256 respecto a la copia previa; requiere nueva verificación.`)
          .join("\n")
    );
  }

  return {
    intent,
    promptContext: sections.join("\n\n"),
    legalTrace,
  };
}

export async function verifySingleOfficialUrl(
  url: string,
  options: {
    store?: LegalMetadataStore;
    fetchImpl?: typeof fetch;
    forceRefresh?: boolean;
    uid?: string;
  } = {}
) {
  const store = options.store ?? defaultLegalStore;
  const result = await fetchOfficialSource(url, {
    store,
    fetchImpl: options.fetchImpl,
    forceRefresh: options.forceRefresh,
  });
  const hierarchy = classifySourceHierarchy(url);
  const consultedAt = result.consultedAt;

  store.recordTrace({
    module: "verify_url",
    query: url,
    autoSearchActivated: true,
    statuses: [result.verificationStatus],
    sourceUrls: result.reachable ? [result.url] : [],
    unreachableSources: result.reachable ? [] : [result.url],
    conflictCount: result.changedSinceCache ? 1 : 0,
    cacheHits: result.fromCache ? 1 : 0,
    cacheInvalidations: result.changedSinceCache ? 1 : 0,
    uid: options.uid,
  });

  return {
    ...result,
    hierarchy,
    consultedAt,
    note: result.changedSinceCache
      ? "La página oficial cambió respecto a la versión en caché; se invalidó la validez previa y se recomienda cotejo manual."
      : result.evidenceLevel === "pdf_metadata_only"
        ? "Archivo PDF oficial accesible; el texto escaneado no se asume leído sin extracción u OCR verificado."
        : !result.reachable
          ? result.error || "No se pudo acceder a la fuente oficial."
          : "Instantánea oficial consultada. El acceso HTTP por sí solo no sustituye el análisis de reformas ni derogaciones.",
  };
}
