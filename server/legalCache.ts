import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NormativeStatus } from "./legalSafety.ts";
import type { SourceHierarchy } from "./legalSources.ts";

export interface NormRelation {
  type: "modifies" | "repeals" | "regulates" | "amends_entry_into_force" | "related_to";
  targetId: string;
  targetCitation: string;
  articles?: string[];
  note?: string;
}

export interface NormMetadataRecord {
  id: string;
  citation: string;
  title: string;
  kind: "ley" | "decreto" | "acordada" | "resolucion" | "jurisprudencia" | "codigo";
  status: NormativeStatus;
  sanctionDate?: string;
  promulgationDate?: string;
  publicationDate?: string;
  entryIntoForceDate?: string;
  repealDate?: string;
  gradualImplementation?: boolean;
  gradualEndYear?: number;
  officialSourceUrl: string;
  sourceHierarchy: SourceHierarchy;
  relations: NormRelation[];
  verificationNote: string;
  ocrWarning?: boolean;
  lastUpdatedAt: string;
}

export interface SourceHealthRecord {
  id: string;
  label: string;
  url: string;
  reachable: boolean;
  httpStatus: number | null;
  responseMs: number | null;
  lastCheckedAt: string;
  error?: string;
}

export interface CachedDocumentEntry {
  url: string;
  sourceId?: string;
  title?: string;
  excerpt: string;
  httpStatus: number;
  contentType: string;
  contentHash: string;
  previousContentHash?: string;
  etag?: string;
  lastModified?: string;
  fetchedAt: string;
  expiresAt: string;
  changedSinceCache: boolean;
  invalidatedReason?: string;
  verificationStatus: NormativeStatus;
  evidenceLevel: "full_html_text" | "pdf_metadata_only" | "snippet_only";
}

export interface LegalQueryTraceEntry {
  id: string;
  module: string;
  queryHash: string;
  topicPreview: string;
  consultedAt: string;
  autoSearchActivated: boolean;
  statuses: NormativeStatus[];
  sourceUrls: string[];
  unreachableSources: string[];
  conflictCount: number;
  cacheHits: number;
  cacheInvalidations: number;
  uidHash?: string;
}

export interface LegalMetadataStoreData {
  schemaVersion: 1;
  updatedAt: string;
  sources: Record<string, SourceHealthRecord>;
  metadata: Record<string, NormMetadataRecord>;
  cache: Record<string, CachedDocumentEntry>;
  traces: LegalQueryTraceEntry[];
}

export interface LegalMetadataPersistence {
  read(storePath: string): Partial<LegalMetadataStoreData> | null;
  write(storePath: string, data: LegalMetadataStoreData): void;
}

export class JsonFileLegalMetadataPersistence implements LegalMetadataPersistence {
  read(storePath: string): Partial<LegalMetadataStoreData> | null {
    if (!fs.existsSync(storePath)) return null;
    return JSON.parse(fs.readFileSync(storePath, "utf8")) as Partial<LegalMetadataStoreData>;
  }

  write(storePath: string, data: LegalMetadataStoreData): void {
    const dir = path.dirname(storePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${storePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmpPath, storePath);
  }
}

const MAX_CACHE_ENTRIES = 200;
const MAX_METADATA_RECORDS = 200;
const MAX_TRACE_ENTRIES = 300;
const DEFAULT_STORE_PATH = path.resolve(
  process.env.LEGAL_METADATA_STORE_PATH || path.join(process.cwd(), "data/legal/runtime/legal-metadata-store.json")
);

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashContent(text: string): string {
  return sha256(text.replace(/\s+/g, " ").trim());
}

export function redactSensitivePreview(raw: string, maxLen = 120): string {
  const cleaned = raw
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email]")
    .replace(/\b\d{6,10}-\d\b/g, "[ruc]")
    .replace(/\b(?:\+?595|09)\d[\d\s-]{6,12}\b/g, "[tel]")
    .replace(/\b\d{6,9}\b/g, "[num]")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function buildSeedMetadata(): Record<string, NormMetadataRecord> {
  const now = "2026-12-26T00:00:00.000Z";
  const seed: NormMetadataRecord[] = [
    {
      id: "py-law-1337-1988",
      citation: "Ley N.º 1.337/1988",
      title: "Código Procesal Civil",
      kind: "codigo",
      status: "modificada",
      publicationDate: "1988-11-04",
      officialSourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3038/ley-n-1337-codigo-procesal-civil",
      sourceHierarchy: "primaria",
      relations: [
        { type: "related_to", targetId: "py-law-4419-2011", targetCitation: "Ley N.º 4419/2011", articles: ["409"] },
        { type: "related_to", targetId: "py-law-4867-2013", targetCitation: "Ley N.º 4867/2013", articles: ["173"] },
        { type: "related_to", targetId: "py-law-5330-2014", targetCitation: "Ley N.º 5330/2014", articles: ["701"] },
        { type: "related_to", targetId: "py-law-7424-2025", targetCitation: "Ley N.º 7424/2025", articles: ["701"], note: "Derogación expresa del art. 701 por art. 200 inc. c) con régimen gradual según Ley 7758/2026." },
      ],
      verificationNote: "Texto base piloto no consolidado; contrastar cada artículo con reformas y derogaciones en CSJ/Gaceta Oficial.",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-4867-2013",
      citation: "Ley N.º 4867/2013",
      title: "Modifica el artículo 173 del Código Procesal Civil",
      kind: "ley",
      status: "modificada",
      officialSourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3177/modifica-el-articulo-173-de-la-ley-n-133788-codigo-procesal-civil",
      sourceHierarchy: "primaria",
      relations: [
        { type: "modifies", targetId: "py-law-1337-1988", targetCitation: "Ley N.º 1.337/1988", articles: ["173"] },
      ],
      verificationNote: "Extracto recuperado desde BACN; cotejar texto vigente consolidado.",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-5330-2014",
      citation: "Ley N.º 5330/2014",
      title: "Modifica el artículo 701 del Código Procesal Civil",
      kind: "ley",
      status: "derogada",
      officialSourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3037/ley-n-5330-modifica-el-articulo-701-de-la-ley-n-1337-88-codigo-procesal-civil",
      sourceHierarchy: "primaria",
      relations: [
        { type: "modifies", targetId: "py-law-1337-1988", targetCitation: "Ley N.º 1.337/1988", articles: ["701"] },
        { type: "related_to", targetId: "py-law-7424-2025", targetCitation: "Ley N.º 7424/2025", articles: ["200 inc. c)"], note: "Alcance derogatorio sujeto a implementación gradual por Ley 7758/2026." },
      ],
      verificationNote: "Derogación prevista por Ley N.º 7424/2025 art. 200 inc. c), sujeta a implementación gradual (Ley N.º 7758/2026).",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-7424-2025",
      citation: "Ley N.º 7424/2025",
      title: "Derogación del artículo 701 CPC (art. 200 inc. c)) y régimen de entrada en vigor (art. 187)",
      kind: "ley",
      status: "implementacion_gradual",
      publicationDate: "2025-01-14",
      entryIntoForceDate: "2026-01-14",
      gradualImplementation: true,
      gradualEndYear: 2030,
      officialSourceUrl: "https://www.bacn.gov.py/archivos/12672/2025_7424.pdf",
      sourceHierarchy: "primaria",
      relations: [
        { type: "repeals", targetId: "py-law-1337-1988", targetCitation: "Ley N.º 1.337/1988", articles: ["701"] },
        { type: "repeals", targetId: "py-law-5330-2014", targetCitation: "Ley N.º 5330/2014", articles: ["701"] },
      ],
      verificationNote: "Publicada en Gaceta Oficial N.º 10 (14-01-2025). Entrada en vigor formal calculada al 14-01-2026. Operatividad plena gradual hasta 2030 según Ley N.º 7758/2026.",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-7758-2026",
      citation: "Ley N.º 7758/2026",
      title: "Modifica y amplía el artículo 187 de la Ley N.º 7424/2025 — Implementación gradual hasta 2030",
      kind: "ley",
      status: "implementacion_gradual",
      publicationDate: "2026-12-22",
      gradualImplementation: true,
      gradualEndYear: 2030,
      officialSourceUrl: "https://www.gacetaoficial.gov.py/index/getDocumento/98035",
      sourceHierarchy: "primaria",
      relations: [
        { type: "amends_entry_into_force", targetId: "py-law-7424-2025", targetCitation: "Ley N.º 7424/2025", articles: ["187", "200 inc. c)"] },
      ],
      verificationNote: "Publicada en Gaceta Oficial N.º 342 (22-12-2026). Establece aplicación plena gradual hasta 2030; cotejar Plan Maestro específico.",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-4017-2010",
      citation: "Ley N.º 4017/2010",
      title: "Validez jurídica de la Firma Electrónica y Firma Digital (derogada)",
      kind: "ley",
      status: "derogada",
      officialSourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/3550/ley-n-4017-de-validez-juridica-de-la-firma-electronica-la-firma-digital-los-mensajes-de-datos-y-el-expediente-electronico",
      sourceHierarchy: "primaria",
      relations: [
        { type: "related_to", targetId: "py-law-6822-2021", targetCitation: "Ley N.º 6822/2021", note: "Sustituida por Ley N.º 6822/2021." },
      ],
      verificationNote: "Derogada por la Ley N.º 6822/2021 de Servicios de Confianza.",
      lastUpdatedAt: now,
    },
    {
      id: "py-law-6822-2021",
      citation: "Ley N.º 6822/2021",
      title: "Servicios de Confianza para Transacciones Electrónicas, Documento Electrónico y Documentos Transmisibles Electrónicos",
      kind: "ley",
      status: "vigente_verificada",
      officialSourceUrl: "https://www.bacn.gov.py/leyes-paraguayas/",
      sourceHierarchy: "primaria",
      relations: [
        { type: "repeals", targetId: "py-law-4017-2010", targetCitation: "Ley N.º 4017/2010" },
      ],
      verificationNote: "Marco vigente sobre firma electrónica cualificada y servicios de confianza; verificar reglamentaciones recientes en MIC/Gaceta.",
      lastUpdatedAt: now,
    },
    {
      id: "py-csj-58859",
      citation: "CSJ — Sala Constitucional (codigo=58859, 2017-10-04)",
      title: "Andrés Rafael Díaz Arza c/ Ganadera Douglas S.A.",
      kind: "jurisprudencia",
      status: "no_comprobada",
      publicationDate: "2017-10-04",
      officialSourceUrl: "https://www.csj.gov.py/jurisprudencia/home/DocumentoJurisprudencia?codigo=58859",
      sourceHierarchy: "primaria",
      relations: [],
      ocrWarning: true,
      verificationNote: "Extracción con errores de OCR y formato. Cotejar nombres, número de Acuerdo y Sentencia y citas literales contra el original antes de citar.",
      lastUpdatedAt: now,
    },
  ];
  const map: Record<string, NormMetadataRecord> = {};
  for (const item of seed) {
    map[item.id] = item;
  }
  return map;
}

export class LegalMetadataStore {
  private readonly storePath: string;
  private readonly persistence: LegalMetadataPersistence;
  private data: LegalMetadataStoreData | null = null;

  constructor(
    storePath: string = DEFAULT_STORE_PATH,
    persistence: LegalMetadataPersistence = new JsonFileLegalMetadataPersistence()
  ) {
    this.storePath = path.resolve(storePath);
    this.persistence = persistence;
  }

  private createEmpty(): LegalMetadataStoreData {
    return {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      sources: {},
      metadata: buildSeedMetadata(),
      cache: {},
      traces: [],
    };
  }

  private load(): LegalMetadataStoreData {
    if (this.data) return this.data;
    try {
      const parsed = this.persistence.read(this.storePath);
      if (parsed) {
        this.data = {
          schemaVersion: 1,
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
          sources: parsed.sources && typeof parsed.sources === "object" ? parsed.sources : {},
          metadata: {
            ...buildSeedMetadata(),
            ...(parsed.metadata && typeof parsed.metadata === "object" ? parsed.metadata : {}),
          },
          cache: parsed.cache && typeof parsed.cache === "object" ? parsed.cache : {},
          traces: Array.isArray(parsed.traces) ? parsed.traces.slice(-MAX_TRACE_ENTRIES) : [],
        };
        return this.data;
      }
    } catch {
      // Fallback to fresh lightweight store if file is unreadable
    }
    this.data = this.createEmpty();
    return this.data;
  }

  private persist(): void {
    const data = this.load();
    data.updatedAt = new Date().toISOString();
    try {
      this.persistence.write(this.storePath, data);
    } catch {
      // Non-fatal in read-only runtimes: store remains valid in memory
    }
  }

  getSourceHealth(id: string): SourceHealthRecord | null {
    return this.load().sources[id] ?? null;
  }

  getAllSourceHealth(): SourceHealthRecord[] {
    return Object.values(this.load().sources);
  }

  setSourceHealth(record: SourceHealthRecord): void {
    const data = this.load();
    data.sources[record.id] = record;
    this.persist();
  }

  getMetadata(id: string): NormMetadataRecord | null {
    return this.load().metadata[id] ?? null;
  }

  listMetadata(): NormMetadataRecord[] {
    return Object.values(this.load().metadata);
  }

  findMetadataMatches(query: string, limit = 6): NormMetadataRecord[] {
    const q = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const terms = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    if (terms.length === 0) return [];
    return this.listMetadata()
      .map((rec) => {
        const hay = `${rec.id} ${rec.citation} ${rec.title} ${rec.verificationNote} ${rec.relations.map((r) => r.targetCitation).join(" ")}`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();
        const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
        return { rec, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.rec);
  }

  upsertMetadata(record: NormMetadataRecord): void {
    const data = this.load();
    data.metadata[record.id] = { ...record, lastUpdatedAt: new Date().toISOString() };
    const keys = Object.keys(data.metadata);
    if (keys.length > MAX_METADATA_RECORDS) {
      keys
        .sort((a, b) => (data.metadata[a].lastUpdatedAt || "").localeCompare(data.metadata[b].lastUpdatedAt || ""))
        .slice(0, keys.length - MAX_METADATA_RECORDS)
        .forEach((k) => delete data.metadata[k]);
    }
    this.persist();
  }

  getCacheEntry(url: string, nowMs: number = Date.now()): { entry: CachedDocumentEntry; stale: boolean } | null {
    const entry = this.load().cache[url];
    if (!entry) return null;
    const expiresMs = Date.parse(entry.expiresAt);
    const stale = Number.isNaN(expiresMs) || expiresMs <= nowMs;
    return { entry, stale };
  }

  recordCachedFetch(input: {
    url: string;
    sourceId?: string;
    title?: string;
    excerpt: string;
    httpStatus: number;
    contentType: string;
    contentHash: string;
    etag?: string;
    lastModified?: string;
    ttlMs?: number;
    evidenceLevel: CachedDocumentEntry["evidenceLevel"];
    initialStatus?: NormativeStatus;
    nowMs?: number;
  }): { entry: CachedDocumentEntry; changedSinceCache: boolean; previousHash?: string } {
    const data = this.load();
    const nowMs = input.nowMs ?? Date.now();
    const ttlMs = input.ttlMs ?? 6 * 60 * 60 * 1000; // 6h default TTL
    const existing = data.cache[input.url];

    const changedSinceCache = Boolean(existing && existing.contentHash !== input.contentHash);
    const verificationStatus: NormativeStatus = changedSinceCache
      ? "no_comprobada"
      : input.evidenceLevel === "full_html_text"
        ? (input.initialStatus ?? "no_comprobada")
        : "no_comprobada";

    const entry: CachedDocumentEntry = {
      url: input.url,
      sourceId: input.sourceId,
      title: input.title,
      excerpt: input.excerpt.slice(0, 4000),
      httpStatus: input.httpStatus,
      contentType: input.contentType,
      contentHash: input.contentHash,
      previousContentHash: changedSinceCache ? existing?.contentHash : existing?.previousContentHash,
      etag: input.etag,
      lastModified: input.lastModified,
      fetchedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ttlMs).toISOString(),
      changedSinceCache,
      invalidatedReason: changedSinceCache
        ? "CONTENT_HASH_CHANGED_REQUIRES_REVERIFICATION"
        : undefined,
      verificationStatus,
      evidenceLevel: input.evidenceLevel,
    };

    data.cache[input.url] = entry;
    const keys = Object.keys(data.cache);
    if (keys.length > MAX_CACHE_ENTRIES) {
      keys
        .sort((a, b) => (data.cache[a].fetchedAt || "").localeCompare(data.cache[b].fetchedAt || ""))
        .slice(0, keys.length - MAX_CACHE_ENTRIES)
        .forEach((k) => delete data.cache[k]);
    }
    this.persist();
    return {
      entry,
      changedSinceCache,
      previousHash: existing?.contentHash,
    };
  }

  recordTrace(input: {
    module: string;
    query: string;
    autoSearchActivated: boolean;
    statuses: NormativeStatus[];
    sourceUrls: string[];
    unreachableSources: string[];
    conflictCount: number;
    cacheHits: number;
    cacheInvalidations: number;
    uid?: string;
  }): LegalQueryTraceEntry {
    const data = this.load();
    const trace: LegalQueryTraceEntry = {
      id: `tr_${crypto.randomBytes(6).toString("hex")}`,
      module: input.module,
      queryHash: sha256(input.query.trim().toLowerCase()).slice(0, 16),
      topicPreview: redactSensitivePreview(input.query, 90),
      consultedAt: new Date().toISOString(),
      autoSearchActivated: input.autoSearchActivated,
      statuses: [...new Set(input.statuses)].slice(0, 8),
      sourceUrls: [...new Set(input.sourceUrls)].slice(0, 12),
      unreachableSources: [...new Set(input.unreachableSources)].slice(0, 8),
      conflictCount: input.conflictCount,
      cacheHits: input.cacheHits,
      cacheInvalidations: input.cacheInvalidations,
      uidHash: input.uid ? sha256(input.uid).slice(0, 12) : undefined,
    };

    data.traces.push(trace);
    if (data.traces.length > MAX_TRACE_ENTRIES) {
      data.traces = data.traces.slice(-MAX_TRACE_ENTRIES);
    }
    this.persist();
    return trace;
  }

  getSummary(): {
    updatedAt: string;
    metadataCount: number;
    cacheEntryCount: number;
    staleCacheCount: number;
    changedCacheCount: number;
    traceCount: number;
    autoVerifiedTraceCount: number;
    conflictsDetectedTotal: number;
    sourcesTracked: SourceHealthRecord[];
    recentTraces: Array<Omit<LegalQueryTraceEntry, "uidHash">>;
  } {
    const data = this.load();
    const nowMs = Date.now();
    const cacheEntries = Object.values(data.cache);
    const staleCacheCount = cacheEntries.filter((e) => {
      const exp = Date.parse(e.expiresAt);
      return Number.isNaN(exp) || exp <= nowMs;
    }).length;
    const changedCacheCount = cacheEntries.filter((e) => e.changedSinceCache).length;
    const autoVerifiedTraceCount = data.traces.filter((t) => t.autoSearchActivated).length;
    const conflictsDetectedTotal = data.traces.reduce((acc, t) => acc + t.conflictCount, 0);

    return {
      updatedAt: data.updatedAt,
      metadataCount: Object.keys(data.metadata).length,
      cacheEntryCount: cacheEntries.length,
      staleCacheCount,
      changedCacheCount,
      traceCount: data.traces.length,
      autoVerifiedTraceCount,
      conflictsDetectedTotal,
      sourcesTracked: Object.values(data.sources),
      recentTraces: data.traces
        .slice(-15)
        .reverse()
        .map(({ uidHash: _uidHash, ...rest }) => rest),
    };
  }
}

export const defaultLegalStore = new LegalMetadataStore();
