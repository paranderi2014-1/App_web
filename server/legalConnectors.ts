import {
  classifySourceHierarchy,
  isOfficialParaguayLegalSource,
  OFFICIAL_PARAGUAY_SOURCE_CATALOG,
  type OfficialParaguaySourceInfo,
  type SourceHierarchy,
} from "./legalSources.ts";
import {
  defaultLegalStore,
  hashContent,
  type LegalMetadataStore,
  type SourceHealthRecord,
} from "./legalCache.ts";
import type { NormativeStatus } from "./legalSafety.ts";

export interface OfficialFetchResult {
  fullText?: string;
  url: string;
  finalUrl: string;
  sourceId?: string;
  hierarchy: SourceHierarchy;
  reachable: boolean;
  httpStatus: number | null;
  responseMs: number | null;
  title?: string;
  excerpt?: string;
  contentType?: string;
  contentHash?: string;
  fromCache: boolean;
  stale: boolean;
  changedSinceCache: boolean;
  previousContentHash?: string;
  evidenceLevel: "full_html_text" | "pdf_metadata_only" | "unavailable";
  verificationStatus: NormativeStatus;
  consultedAt: string;
  error?: string;
}

export interface FallbackProbeResult {
  results: OfficialFetchResult[];
  reachableSources: OfficialFetchResult[];
  unreachableSources: Array<{ url: string; label?: string; reason: string }>;
  cacheInvalidations: Array<{ url: string; previousHash?: string; newHash?: string }>;
}

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 512 * 1024;
const HEALTH_CACHE_TTL_MS = 10 * 60 * 1000;
const DOC_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

export function extractSafeTextFromHtml(html: string, maxChars = 20000): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 240)
    : "";

  const withoutDangerous = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const plain = decodeHtmlEntities(
    withoutDangerous
      .replace(/<\/(p|div|section|article|li|h[1-6]|tr|br)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { title, text: plain.slice(0, maxChars) };
}

async function readBodyCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let total = 0;
  let result = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        result += decoder.decode(value.subarray(0, value.byteLength - (total - maxBytes)), { stream: false });
        break;
      }
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
  return result;
}

export async function fetchOfficialSource(
  rawUrl: string,
  options: {
    store?: LegalMetadataStore;
    fetchImpl?: typeof fetch;
    sourceId?: string;
    forceRefresh?: boolean;
    timeoutMs?: number;
    ttlMs?: number;
    nowMs?: number;
  } = {}
): Promise<OfficialFetchResult> {
  const store = options.store ?? defaultLegalStore;
  const fetchFn = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now();
  const consultedAt = new Date(nowMs).toISOString();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ttlMs = options.ttlMs ?? DOC_CACHE_TTL_MS;

  if (!isOfficialParaguayLegalSource(rawUrl)) {
    return {
      url: rawUrl,
      finalUrl: rawUrl,
      sourceId: options.sourceId,
      hierarchy: "no_autorizada",
      reachable: false,
      httpStatus: null,
      responseMs: null,
      fromCache: false,
      stale: false,
      changedSinceCache: false,
      evidenceLevel: "unavailable",
      verificationStatus: "no_comprobada",
      consultedAt,
      error: "URL bloqueada: solo se permiten dominios oficiales HTTPS (.gov.py) autorizados.",
    };
  }

  const hierarchy = classifySourceHierarchy(rawUrl);
  const cached = store.getCacheEntry(rawUrl, nowMs);

  // Return fresh cache hit without network round-trip unless forceRefresh is set
  if (cached && !cached.stale && !options.forceRefresh) {
    return {
      url: rawUrl,
      finalUrl: rawUrl,
      sourceId: options.sourceId ?? cached.entry.sourceId,
      hierarchy,
      reachable: true,
      httpStatus: cached.entry.httpStatus,
      responseMs: 0,
      title: cached.entry.title,
      excerpt: cached.entry.excerpt,
      contentType: cached.entry.contentType,
      contentHash: cached.entry.contentHash,
      fromCache: true,
      stale: false,
      changedSinceCache: cached.entry.changedSinceCache,
      previousContentHash: cached.entry.previousContentHash,
      evidenceLevel:
        cached.entry.evidenceLevel === "full_html_text" ? "full_html_text" : "pdf_metadata_only",
      verificationStatus: cached.entry.changedSinceCache ? "no_comprobada" : cached.entry.verificationStatus,
      consultedAt,
    };
  }

  const startedAt = Date.now();
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isOfficialParaguayLegalSource(currentUrl)) {
      return {
        url: rawUrl,
        finalUrl: currentUrl,
        sourceId: options.sourceId,
        hierarchy: "no_autorizada",
        reachable: false,
        httpStatus: null,
        responseMs: Date.now() - startedAt,
        fromCache: false,
        stale: Boolean(cached?.stale),
        changedSinceCache: false,
        evidenceLevel: "unavailable",
        verificationStatus: "no_comprobada",
        consultedAt,
        error: "Redirección bloqueada hacia un dominio externo o no HTTPS.",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        "User-Agent": "LexIAParaguay/1.0 (+verificacion-fuentes-oficiales)",
        Accept: "text/html,application/xhtml+xml,text/plain,application/pdf;q=0.5",
      };
      if (cached && !options.forceRefresh) {
        if (cached.entry.etag) headers["If-None-Match"] = cached.entry.etag;
        if (cached.entry.lastModified) headers["If-Modified-Since"] = cached.entry.lastModified;
      }

      const response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers,
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            url: rawUrl,
            finalUrl: currentUrl,
            sourceId: options.sourceId,
            hierarchy,
            reachable: false,
            httpStatus: response.status,
            responseMs: Date.now() - startedAt,
            fromCache: false,
            stale: Boolean(cached?.stale),
            changedSinceCache: false,
            evidenceLevel: "unavailable",
            verificationStatus: "no_comprobada",
            consultedAt,
            error: `Redirección HTTP ${response.status} sin encabezado Location.`,
          };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const elapsedMs = Date.now() - startedAt;

      // Conditional 304 Not Modified -> refresh TTL safely
      if (response.status === 304 && cached) {
        const saved = store.recordCachedFetch({
          url: rawUrl,
          sourceId: options.sourceId ?? cached.entry.sourceId,
          title: cached.entry.title,
          excerpt: cached.entry.excerpt,
          httpStatus: 304,
          contentType: cached.entry.contentType,
          contentHash: cached.entry.contentHash,
          etag: response.headers.get("etag") ?? cached.entry.etag,
          lastModified: response.headers.get("last-modified") ?? cached.entry.lastModified,
          ttlMs,
          evidenceLevel: cached.entry.evidenceLevel,
          initialStatus: hierarchy === "primaria" ? "vigente_verificada" : "no_comprobada",
          nowMs,
        });
        return {
          url: rawUrl,
          finalUrl: currentUrl,
          sourceId: options.sourceId,
          hierarchy,
          reachable: true,
          httpStatus: 304,
          responseMs: elapsedMs,
          title: saved.entry.title,
          excerpt: saved.entry.excerpt,
          contentType: saved.entry.contentType,
          contentHash: saved.entry.contentHash,
          fromCache: true,
          stale: false,
          changedSinceCache: false,
          evidenceLevel:
            saved.entry.evidenceLevel === "full_html_text" ? "full_html_text" : "pdf_metadata_only",
          verificationStatus: saved.entry.verificationStatus,
          consultedAt,
        };
      }

      if (!response.ok) {
        return {
          url: rawUrl,
          finalUrl: currentUrl,
          sourceId: options.sourceId,
          hierarchy,
          reachable: false,
          httpStatus: response.status,
          responseMs: elapsedMs,
          fromCache: Boolean(cached),
          stale: Boolean(cached?.stale),
          changedSinceCache: false,
          excerpt: cached?.entry.excerpt,
          title: cached?.entry.title,
          evidenceLevel: "unavailable",
          verificationStatus: "no_comprobada",
          consultedAt,
          error: `La fuente oficial respondió HTTP ${response.status}.`,
        };
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("application/pdf")) {
        const metaMarker = `PDF_HEADER:${response.headers.get("content-length") || ""}:${response.headers.get("etag") || ""}:${response.headers.get("last-modified") || ""}`;
        const contentHash = hashContent(metaMarker);
        const saved = store.recordCachedFetch({
          url: rawUrl,
          sourceId: options.sourceId,
          title: "Documento PDF oficial (requiere extracción explícita/cotejo)",
          excerpt:
            "Archivo PDF oficial accesible. No se asume lectura de texto escaneado sin extracción documental u OCR verificado.",
          httpStatus: response.status,
          contentType,
          contentHash,
          etag: response.headers.get("etag") ?? undefined,
          lastModified: response.headers.get("last-modified") ?? undefined,
          ttlMs,
          evidenceLevel: "pdf_metadata_only",
          initialStatus: "no_comprobada",
          nowMs,
        });
        return {
          url: rawUrl,
          finalUrl: currentUrl,
          sourceId: options.sourceId,
          hierarchy,
          reachable: true,
          httpStatus: response.status,
          responseMs: elapsedMs,
          title: saved.entry.title,
          excerpt: saved.entry.excerpt,
          contentType,
          contentHash,
          fromCache: false,
          stale: false,
          changedSinceCache: saved.changedSinceCache,
          previousContentHash: saved.previousHash,
          evidenceLevel: "pdf_metadata_only",
          verificationStatus: "no_comprobada",
          consultedAt,
        };
      }

      const rawBody = await readBodyCapped(response, MAX_BODY_BYTES);
      const isHtml = contentType.includes("html") || /^\s*</.test(rawBody);
      const extracted = isHtml ? extractSafeTextFromHtml(rawBody) : { title: "", text: rawBody.trim().slice(0, 20000) };
      const completeHtml = contentType.includes("html") && Buffer.byteLength(rawBody) < MAX_BODY_BYTES;
      const contentHash = hashContent(extracted.text || rawBody);

      const saved = store.recordCachedFetch({
        url: rawUrl,
        sourceId: options.sourceId,
        title: extracted.title || undefined,
        excerpt: extracted.text.slice(0, 4000),
        httpStatus: response.status,
        contentType: contentType || "text/plain",
        contentHash,
        etag: response.headers.get("etag") ?? undefined,
        lastModified: response.headers.get("last-modified") ?? undefined,
        ttlMs,
        evidenceLevel: "full_html_text",
        initialStatus: hierarchy === "primaria" ? "no_comprobada" : "no_comprobada",
        nowMs,
      });

      return {
        url: rawUrl,
        finalUrl: currentUrl,
        sourceId: options.sourceId,
        hierarchy,
        reachable: true,
        httpStatus: response.status,
        responseMs: elapsedMs,
        fullText: completeHtml ? extractSafeTextFromHtml(rawBody, MAX_BODY_BYTES).text : undefined,
        title: saved.entry.title,
        excerpt: saved.entry.excerpt,
        contentType: saved.entry.contentType,
        contentHash,
        fromCache: false,
        stale: false,
        changedSinceCache: saved.changedSinceCache,
        previousContentHash: saved.previousHash,
        evidenceLevel: "full_html_text",
        // Raw HTML fetch confirms reachability & text snapshot; substantive validity requires normative analysis
        verificationStatus: saved.changedSinceCache ? "no_comprobada" : "no_comprobada",
        consultedAt,
      };
    } catch (err: any) {
      const elapsedMs = Date.now() - startedAt;
      const reason =
        err?.name === "AbortError"
          ? `Tiempo de espera agotado (${timeoutMs} ms).`
          : `No se pudo conectar con la fuente oficial (${err?.code || err?.name || "error de red"}).`;
      return {
        url: rawUrl,
        finalUrl: currentUrl,
        sourceId: options.sourceId,
        hierarchy,
        reachable: false,
        httpStatus: null,
        responseMs: elapsedMs,
        fromCache: false,
        stale: Boolean(cached?.stale),
        changedSinceCache: false,
        evidenceLevel: "unavailable",
        verificationStatus: "no_comprobada",
        consultedAt,
        error: reason,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    url: rawUrl,
    finalUrl: currentUrl,
    sourceId: options.sourceId,
    hierarchy,
    reachable: false,
    httpStatus: null,
    responseMs: Date.now() - startedAt,
    fromCache: false,
    stale: Boolean(cached?.stale),
    changedSinceCache: false,
    evidenceLevel: "unavailable",
    verificationStatus: "no_comprobada",
    consultedAt,
    error: `Demasiadas redirecciones (>${MAX_REDIRECTS}).`,
  };
}

export async function probeOfficialSourcesWithFallback(
  sources: OfficialParaguaySourceInfo[],
  options: {
    store?: LegalMetadataStore;
    fetchImpl?: typeof fetch;
    maxReachable?: number;
    timeoutMs?: number;
    forceRefresh?: boolean;
    nowMs?: number;
  } = {}
): Promise<FallbackProbeResult> {
  const store = options.store ?? defaultLegalStore;
  const maxReachable = options.maxReachable ?? 2;
  const results: OfficialFetchResult[] = [];
  const reachableSources: OfficialFetchResult[] = [];
  const unreachableSources: Array<{ url: string; label?: string; reason: string }> = [];
  const cacheInvalidations: Array<{ url: string; previousHash?: string; newHash?: string }> = [];

  for (const src of sources) {
    if (reachableSources.length >= maxReachable) break;
    const res = await fetchOfficialSource(src.url, {
      store,
      fetchImpl: options.fetchImpl,
      sourceId: src.id,
      timeoutMs: options.timeoutMs ?? 3500,
      forceRefresh: options.forceRefresh,
      nowMs: options.nowMs,
    });
    results.push(res);

    const health: SourceHealthRecord = {
      id: src.id,
      label: src.label,
      url: src.url,
      reachable: res.reachable,
      httpStatus: res.httpStatus,
      responseMs: res.responseMs,
      lastCheckedAt: res.consultedAt,
      error: res.error,
    };
    store.setSourceHealth(health);

    if (res.changedSinceCache) {
      cacheInvalidations.push({
        url: src.url,
        previousHash: res.previousContentHash,
        newHash: res.contentHash,
      });
    }
    if (res.reachable) {
      reachableSources.push(res);
    } else {
      unreachableSources.push({
        url: src.url,
        label: src.label,
        reason: res.error || "Fuente no disponible",
      });
    }
  }

  return {
    results,
    reachableSources,
    unreachableSources,
    cacheInvalidations,
  };
}

export async function checkCatalogHealth(
  options: {
    store?: LegalMetadataStore;
    fetchImpl?: typeof fetch;
    forceRefresh?: boolean;
    timeoutMs?: number;
    nowMs?: number;
  } = {}
): Promise<SourceHealthRecord[]> {
  const store = options.store ?? defaultLegalStore;
  const nowMs = options.nowMs ?? Date.now();
  const output: SourceHealthRecord[] = [];

  const toCheck: OfficialParaguaySourceInfo[] = [];
  for (const src of OFFICIAL_PARAGUAY_SOURCE_CATALOG) {
    const existing = store.getSourceHealth(src.id);
    const checkedMs = existing ? Date.parse(existing.lastCheckedAt) : 0;
    const fresh = existing && !Number.isNaN(checkedMs) && nowMs - checkedMs < HEALTH_CACHE_TTL_MS;
    if (fresh && !options.forceRefresh) {
      output.push(existing);
    } else {
      toCheck.push(src);
    }
  }

  if (toCheck.length > 0) {
    const probeResults = await Promise.all(
      toCheck.map(async (src) => {
        const res = await fetchOfficialSource(src.url, {
          store,
          fetchImpl: options.fetchImpl,
          sourceId: src.id,
          timeoutMs: options.timeoutMs ?? 4000,
          forceRefresh: options.forceRefresh,
          nowMs,
        });
        const health: SourceHealthRecord = {
          id: src.id,
          label: src.label,
          url: src.url,
          reachable: res.reachable,
          httpStatus: res.httpStatus,
          responseMs: res.responseMs,
          lastCheckedAt: res.consultedAt,
          error: res.error,
        };
        store.setSourceHealth(health);
        return health;
      })
    );
    output.push(...probeResults);
  }

  const orderMap = new Map(OFFICIAL_PARAGUAY_SOURCE_CATALOG.map((s) => [s.id, s.fallbackOrder]));
  return output.sort((a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99));
}
