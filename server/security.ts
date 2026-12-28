import type { Request, Response, NextFunction } from "express";
import type http from "node:http";
import path from "node:path";
import JSZip from "jszip";
import { z } from "zod";

// ---------------------------------------------------------------------------
// 1. Sliding-Window Rate Limiter (per user UID + per IP)
// ---------------------------------------------------------------------------
interface BucketEntry {
  timestamps: number[];
}

export interface RateLimitConfig {
  bucket: string;
  maxPerUser: number;
  maxPerIp: number;
  windowMs: number;
}

export interface RateLimitStore {
  check(key: string, max: number, windowMs: number, now?: number): {
    allowed: boolean;
    retryAfterSec: number;
  };
  cleanup(now?: number): void;
  reset(): void;
}

class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, BucketEntry>();

  check(key: string, max: number, windowMs: number, now = Date.now()): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const entry = this.buckets.get(key) ?? { timestamps: [] };
    const cutoff = now - windowMs;
    entry.timestamps = entry.timestamps.filter((timestamp) => timestamp > cutoff);

    if (entry.timestamps.length >= max) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, entry);
      return { allowed: false, retryAfterSec };
    }

    entry.timestamps.push(now);
    this.buckets.set(key, entry);
    return { allowed: true, retryAfterSec: 0 };
  }

  cleanup(now = Date.now()): void {
    for (const [key, entry] of this.buckets.entries()) {
      entry.timestamps = entry.timestamps.filter((timestamp) => now - timestamp < 60 * 60 * 1000);
      if (entry.timestamps.length === 0) this.buckets.delete(key);
    }
  }

  reset(): void {
    this.buckets.clear();
  }
}

export const defaultRateLimitStore: RateLimitStore = new InMemoryRateLimitStore();

// Periodic cleanup every 5 minutes to avoid unbounded memory growth.
setInterval(() => defaultRateLimitStore.cleanup(), 5 * 60 * 1000).unref();

export function getClientIp(req: Request | http.IncomingMessage): string {
  const expressReq = req as Request;
  if (typeof expressReq.ip === "string" && expressReq.ip) {
    return expressReq.ip;
  }
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string" && raw.trim()) {
    return raw.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function checkSlidingLimit(key: string, max: number, windowMs: number, now = Date.now()): {
  allowed: boolean;
  retryAfterSec: number;
} {
  return defaultRateLimitStore.check(key, max, windowMs, now);
}

export function createRateLimiter(cfg: RateLimitConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const uid = req.authUser?.uid || "anon";

    const ipCheck = checkSlidingLimit(`${cfg.bucket}:ip:${ip}`, cfg.maxPerIp, cfg.windowMs);
    if (!ipCheck.allowed) {
      res.setHeader("Retry-After", String(ipCheck.retryAfterSec));
      res.status(429).json({
        error: `Demasiadas solicitudes desde tu dirección IP. Intenta nuevamente en ${ipCheck.retryAfterSec}s.`,
        code: "RATE_LIMITED_IP",
      });
      return;
    }

    const userCheck = checkSlidingLimit(`${cfg.bucket}:uid:${uid}`, cfg.maxPerUser, cfg.windowMs);
    if (!userCheck.allowed) {
      res.setHeader("Retry-After", String(userCheck.retryAfterSec));
      res.status(429).json({
        error: `Alcanzaste el límite temporal de uso para esta función. Intenta nuevamente en ${userCheck.retryAfterSec}s.`,
        code: "RATE_LIMITED_USER",
      });
      return;
    }

    next();
  };
}

export function resetRateLimitsForTest(): void {
  defaultRateLimitStore.reset();
}

// ---------------------------------------------------------------------------
// 2. Strict Origin Validation (HTTP & WebSocket)
// ---------------------------------------------------------------------------
export function isAllowedOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  // Non-browser / server-to-server requests without Origin header: allow for HTTP APIs
  // (still require Bearer token), reject in WS upgrade via separate requireOrigin flag
  if (!origin || typeof origin !== "string") {
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
    return false;
  }

  const originHost = parsedOrigin.host.toLowerCase();
  const allowedHosts = new Set<string>();

  const hostHeader = req.headers.host;
  if (typeof hostHeader === "string" && hostHeader.trim()) {
    allowedHosts.add(hostHeader.trim().toLowerCase());
  }
  const forwardedHost = req.headers["x-forwarded-host"];
  const rawFwd = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  if (typeof rawFwd === "string" && rawFwd.trim()) {
    allowedHosts.add(rawFwd.split(",")[0].trim().toLowerCase());
  }

  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
    } catch {
      // Ignore malformed APP_URL
    }
  }

  // Allow localhost variants in non-production development
  if (process.env.NODE_ENV !== "production") {
    if (
      parsedOrigin.hostname === "localhost" ||
      parsedOrigin.hostname === "127.0.0.1"
    ) {
      return true;
    }
  }

  return allowedHosts.has(originHost);
}

// ---------------------------------------------------------------------------
// 3. Deep Research Ownership Registry (prevents IDOR across users)
// ---------------------------------------------------------------------------
interface ResearchOwnerRecord {
  uid: string;
  orgId: string;
  createdAt: number;
}

const RESEARCH_TTL_MS = 24 * 60 * 60 * 1000;

export interface ResearchOwnerStore {
  register(interactionId: string, uid: string, orgId: string, now?: number): void;
  verify(interactionId: string, uid: string, orgId: string, now?: number): boolean;
  cleanup(now?: number): void;
}

class InMemoryResearchOwnerStore implements ResearchOwnerStore {
  private readonly owners = new Map<string, ResearchOwnerRecord>();

  register(interactionId: string, uid: string, orgId: string, now = Date.now()): void {
    this.cleanup(now);
    this.owners.set(interactionId, { uid, orgId, createdAt: now });
  }

  verify(interactionId: string, uid: string, orgId: string, now = Date.now()): boolean {
    const record = this.owners.get(interactionId);
    if (!record) return false;
    if (now - record.createdAt > RESEARCH_TTL_MS) {
      this.owners.delete(interactionId);
      return false;
    }
    return record.uid === uid && record.orgId === orgId;
  }

  cleanup(now = Date.now()): void {
    for (const [id, record] of this.owners.entries()) {
      if (now - record.createdAt > RESEARCH_TTL_MS) this.owners.delete(id);
    }
  }
}

export const defaultResearchOwnerStore: ResearchOwnerStore = new InMemoryResearchOwnerStore();

export function registerResearchOwner(interactionId: string, uid: string, orgId: string): void {
  defaultResearchOwnerStore.register(interactionId, uid, orgId);
}

export function verifyResearchOwner(interactionId: string, uid: string, orgId: string): boolean {
  return defaultResearchOwnerStore.verify(interactionId, uid, orgId);
}

// ---------------------------------------------------------------------------
// 4. Strict File Validation (Extension + MIME + Magic Bytes + ZIP Guard)
// ---------------------------------------------------------------------------
export const ALLOWED_DOCUMENT_EXTS = new Set([".pdf", ".docx", ".xlsx", ".pptx", ".txt", ".csv"]);

export const DOCUMENT_MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".csv": "text/csv",
};

const ACCEPTED_UPLOAD_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/octet-stream",
  "application/zip",
  "text/plain",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
]);

export function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || "documento").replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "documento";
}

export function isPdfMagic(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

export function isZipMagic(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07) &&
    (buf[3] === 0x04 || buf[3] === 0x06 || buf[3] === 0x08)
  );
}

export function looksLikeText(buf: Buffer): boolean {
  // Reject binary NUL bytes in first 4 KB
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0x00) return false;
  }
  return true;
}

export function isAllowedMediaMagic(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  const m = mime.toLowerCase();
  if (m === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (m === "image/jpeg" || m === "image/jpg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (m === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (m === "image/gif") {
    return buf.subarray(0, 3).toString("ascii") === "GIF";
  }
  if (m.startsWith("audio/") || m.startsWith("video/")) {
    // Allow standard container headers: WAV/AVI (RIFF), MP3 (ID3 / 0xFFFB), OGG, FLAC, MP4/M4A (ftyp), WebM/MKV
    const ascii4 = buf.subarray(0, 4).toString("ascii");
    if (ascii4 === "RIFF" || ascii4 === "OggS" || ascii4 === "fLaC") return true;
    if (buf.subarray(0, 3).toString("ascii") === "ID3") return true;
    if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
    if (buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp") return true;
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
    return false;
  }
  return false;
}

export function validateDocumentFile(
  originalName: string,
  mimeType: string,
  buffer: Buffer
): { ok: true; ext: string; standardMime: string; safeName: string } | { ok: false; error: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "El archivo está vacío." };
  }
  if (buffer.length > 20 * 1024 * 1024) {
    return { ok: false, error: "El archivo supera el límite máximo permitido de 20 MB." };
  }

  const ext = path.extname(originalName || "").toLowerCase();
  if (!ALLOWED_DOCUMENT_EXTS.has(ext)) {
    return {
      ok: false,
      error: "Formato no compatible. Sube archivos .pdf, .docx, .xlsx, .pptx, .txt o .csv.",
    };
  }

  const normalizedMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (normalizedMime && !ACCEPTED_UPLOAD_MIMES.has(normalizedMime)) {
    return { ok: false, error: "Tipo MIME no permitido para la extensión del archivo." };
  }

  if (ext === ".pdf" && !isPdfMagic(buffer)) {
    return { ok: false, error: "El archivo no es un PDF válido (encabezado corrupto o falsificado)." };
  }

  if ((ext === ".docx" || ext === ".xlsx" || ext === ".pptx") && !isZipMagic(buffer)) {
    return {
      ok: false,
      error: `El archivo ${ext.toUpperCase()} no posee una estructura OOXML válida.`,
    };
  }

  if ((ext === ".txt" || ext === ".csv") && !looksLikeText(buffer)) {
    return { ok: false, error: "El archivo de texto contiene datos binarios no válidos." };
  }

  return {
    ok: true,
    ext,
    standardMime: DOCUMENT_MIME_BY_EXT[ext],
    safeName: sanitizeFileName(originalName),
  };
}

// Strict ZIP safety check against zip-bomb / excessive entry counts
const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB total uncompressed ceiling

export async function assertSafeZipArchive(buffer: Buffer): Promise<JSZip> {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  const entries = Object.values(zip.files);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error("El archivo comprimido contiene demasiadas entradas internas.");
  }

  let totalUncompressed = 0;
  for (const entry of entries) {
    const internal = entry as unknown as { _data?: { uncompressedSize?: number } };
    const declared = Number(internal._data?.uncompressedSize ?? 0);
    if (declared > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error("El archivo comprimido excede el límite seguro de expansión.");
    }
    totalUncompressed += Math.max(0, declared);
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error("El archivo comprimido excede el límite seguro de memoria.");
    }
  }
  return zip;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&");
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, "")).replace(/[\r\n]+/g, " ").trim();
}

export async function extractTextFromXlsxSafe(buffer: Buffer): Promise<string> {
  // Enforce zip-bomb entry count & uncompressed byte limits before reading XML
  const zip = await assertSafeZipArchive(buffer);

  // 1. Read shared strings table if present
  const sharedStrings: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    const ssXml = await ssFile.async("string");
    const siMatches = ssXml.match(/<si\b[\s\S]*?<\/si>/g) ?? [];
    for (const si of siMatches.slice(0, 20000)) {
      const tMatches = si.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) ?? [];
      const combined = tMatches.map(stripXmlTags).join("");
      sharedStrings.push(combined.slice(0, 400));
    }
  }

  // 2. Map sheet names from workbook.xml
  const sheetNames: string[] = [];
  const wbFile = zip.file("xl/workbook.xml");
  if (wbFile) {
    const wbXml = await wbFile.async("string");
    const sheetTags = wbXml.match(/<sheet\b[^>]*>/g) ?? [];
    for (const tag of sheetTags) {
      const nameMatch = tag.match(/\bname="([^"]*)"/);
      sheetNames.push(nameMatch ? decodeXmlEntities(nameMatch[1]) : `Hoja ${sheetNames.length + 1}`);
    }
  }

  // 3. Extract worksheet rows/cells safely
  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    })
    .slice(0, 10);

  const parts: string[] = [];
  let charCount = 0;
  const maxChars = 60000;

  for (let i = 0; i < sheetPaths.length; i++) {
    const wsFile = zip.file(sheetPaths[i]);
    if (!wsFile) continue;
    const wsXml = await wsFile.async("string");
    const rows = wsXml.match(/<row\b[\s\S]*?<\/row>/g) ?? [];
    const lines: string[] = [];

    for (const rowXml of rows.slice(0, 1000)) {
      const cells = rowXml.match(/<c\b[\s\S]*?<\/c>/g) ?? [];
      const vals: string[] = [];
      for (const cellXml of cells) {
        if (vals.length >= 40) break;
        const typeMatch = cellXml.match(/\bt="([^"]+)"/);
        const cellType = typeMatch ? typeMatch[1] : "";
        let text = "";

        if (cellType === "inlineStr") {
          const isMatch = cellXml.match(/<is\b[\s\S]*?<\/is>/);
          if (isMatch) text = stripXmlTags(isMatch[0]);
        } else {
          const vMatch = cellXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          if (vMatch) {
            const rawVal = decodeXmlEntities(vMatch[1]).trim();
            if (cellType === "s") {
              const idx = Number.parseInt(rawVal, 10);
              text = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : "";
            } else {
              text = rawVal;
            }
          }
        }
        if (text) vals.push(text.replace(/[\r\n]+/g, " ").slice(0, 300));
      }
      if (vals.length > 0) {
        lines.push(vals.join(", "));
      }
      if (charCount + lines.join("\n").length > maxChars) break;
    }

    const block = `--- Hoja: ${sheetNames[i] || `Hoja ${i + 1}`} ---\n${lines.join("\n")}`;
    parts.push(block);
    charCount += block.length;
    if (charCount >= maxChars) break;
  }

  return parts.join("\n\n").slice(0, maxChars);
}

// ---------------------------------------------------------------------------
// 5. Zod Validation Schemas for API Endpoints
// ---------------------------------------------------------------------------
export const ChatMessageInputSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(40000),
});

export const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageInputSchema).min(1).max(40),
  role: z
    .enum([
      "general",
      "constitucional",
      "civil",
      "laboral",
      "penal",
      "tributario",
      "administrativo",
      "electoral",
      "procesal",
      "familia",
      "cooperativo",
      "consumidor",
      "digital",
      "educacion",
      "contencioso",
      "societario",
      "propiedad_intelectual"
    ])
    .optional()
    .default("general"),
  model: z.string().trim().min(1).max(80).optional().default("gemini-helium"),
  useSearch: z.boolean().optional().default(false),
});

export const QuickRequestSchema = z.object({
  prompt: z.string().trim().min(1, "Escribe una consulta rápida.").max(4000),
  context: z.string().max(12000).optional().default(""),
});

export const DraftRequestSchema = z
  .object({
    docType: z.string().trim().min(1).max(200).optional().default("contrato_alquiler"),
    title: z.string().trim().max(200).optional().default(""),
    city: z.string().trim().min(1).max(120).optional().default("Asunción"),
    parties: z.string().max(12000).optional().default(""),
    court: z.string().trim().max(300).optional().default(""),
    caseNumber: z.string().trim().max(200).optional().default(""),
    proceduralStage: z.string().trim().max(300).optional().default(""),
    facts: z.string().max(20000).optional().default(""),
    pretension: z.string().max(12000).optional().default(""),
    evidence: z.string().max(12000).optional().default(""),
    legalArguments: z.string().max(12000).optional().default(""),
    terms: z.string().max(20000).optional().default(""),
    specialInstructions: z.string().max(6000).optional().default(""),
    fastMode: z.boolean().optional().default(false),
  })
  .refine(
    (data) =>
      data.parties.trim().length > 0 ||
      data.facts.trim().length > 0 ||
      data.terms.trim().length > 0 ||
      data.pretension.trim().length > 0,
    { message: "Completa al menos los datos de las partes, hechos o cláusulas principales." }
  );

export const WebResearchRequestSchema = z.object({
  query: z.string().trim().min(1, "Escribe el tema o norma a investigar.").max(4000),
  focus: z
    .enum(["legislacion", "jurisprudencia", "tributario", "general"])
    .optional()
    .default("legislacion"),
});

export const DeepResearchRequestSchema = z.object({
  prompt: z.string().trim().min(1, "Escribe el tema de investigación profunda.").max(6000),
  collaborativePlanning: z.boolean().optional().default(false),
  previousInteractionId: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{4,160}$/)
    .optional(),
  approvePlan: z.boolean().optional().default(false),
});

export const ImageRequestSchema = z.object({
  prompt: z.string().trim().min(1, "Describe el diagrama o imagen legal que deseas generar.").max(4000),
  imageSize: z.enum(["1K", "2K", "4K"]).optional().default("1K"),
  aspectRatio: z
    .enum(["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"])
    .optional()
    .default("16:9"),
});

export const CustomDocSchema = z.object({
  id: z.string().max(128).optional(),
  title: z.string().trim().min(1).max(200),
  area: z.string().max(120).optional(),
  citation: z.string().max(200).optional(),
  summary: z.string().trim().min(1).max(10000),
});
