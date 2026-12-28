import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import type { Request, Response, NextFunction } from "express";
import fs from "node:fs";
import path from "node:path";

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function loadFirebaseProjectConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
  try {
    const raw = fs.readFileSync(cfgPath, "utf-8");
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (parsed && typeof parsed.projectId === "string" && parsed.projectId.trim()) {
      return parsed;
    }
  } catch {
    // Fall through to env fallback
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || "",
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || "(default)",
  };
}

const firebaseConfig = loadFirebaseProjectConfig();

// Note: verifyIdToken(token) without checkRevoked requires NO IAM permissions
// and works safely on both Starter Tier and user-owned Firebase projects.
const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig.projectId ? { projectId: firebaseConfig.projectId } : undefined);

const adminAuth = getAuth(adminApp);

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  orgId: string;
  orgRole: string;
  claims: DecodedIdToken;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

const ORG_ID_PATTERN = /^[a-zA-Z0-9_-]{3,128}$/;
const VALID_ORG_ROLES = new Set(["owner", "admin", "abogado", "asistente", "lectura"]);

export interface OrgAuthResult {
  ok: true;
  orgId: string;
  orgRole: string;
}

export interface OrgAuthFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
}

function buildFirestoreMemberRestUrl(orgId: string, uid: string): string {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const baseUrl = emulatorHost
    ? `http://${emulatorHost.replace(/^https?:\/\//, "")}`
    : "https://firestore.googleapis.com";
  return `${baseUrl}/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(uid)}`;
}

/**
 * Verifies organization membership directly against live Firestore data using the
 * caller's own verified Firebase ID token — never trusting stale JWT org claims.
 *
 * Why REST with the caller's Bearer token?
 * 1. Needs ZERO IAM / service account permissions (works on Starter Tier & user-owned projects).
 * 2. Enforces `firestore.rules` (`isOrgMember(orgId)`) in real time.
 * 3. Immediately blocks removed/revoked members and immediately allows newly created studies.
 */
export async function verifyLiveOrgMembership(
  token: string,
  uid: string,
  requestedOrgId?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<OrgAuthResult | OrgAuthFailure> {
  const personalOrgId = `personal_${uid}`;
  const cleanOrg = requestedOrgId ? requestedOrgId.trim() : "";

  // Personal workspace is strictly scoped to the verified caller UID
  if (!cleanOrg || cleanOrg === personalOrgId) {
    return { ok: true, orgId: personalOrgId, orgRole: "owner" };
  }

  if (!ORG_ID_PATTERN.test(cleanOrg)) {
    return {
      ok: false,
      status: 400,
      code: "ORG_ID_INVALID",
      error: "El identificador de organización no es válido.",
    };
  }

  if (!firebaseConfig.projectId) {
    return {
      ok: false,
      status: 503,
      code: "ORG_CONFIG_MISSING",
      error: "Configuración de Firebase incompleta en el servidor.",
    };
  }

  const url = buildFirestoreMemberRestUrl(cleanOrg, uid);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        code: "AUTH_TOKEN_INVALID",
        error: "Tu sesión expiró. Vuelve a iniciar sesión.",
      };
    }

    if (res.status === 403 || res.status === 404) {
      return {
        ok: false,
        status: 403,
        code: "ORG_FORBIDDEN",
        error: "Tu cuenta no posee una membresía vigente en la organización solicitada.",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: 503,
        code: "ORG_VERIFY_UNAVAILABLE",
        error: "No se pudo verificar la membresía activa de la organización.",
      };
    }

    const doc = (await res.json()) as {
      fields?: {
        uid?: { stringValue?: string };
        role?: { stringValue?: string };
      };
    };

    const memberUid = doc.fields?.uid?.stringValue ?? "";
    const role = doc.fields?.role?.stringValue ?? "";

    if (memberUid !== uid || !VALID_ORG_ROLES.has(role)) {
      return {
        ok: false,
        status: 403,
        code: "ORG_MEMBERSHIP_INVALID",
        error: "El registro de membresía de la organización no es válido.",
      };
    }

    return { ok: true, orgId: cleanOrg, orgRole: role };
  } catch {
    // Fail closed: NEVER fall back to stale JWT claims if Firestore is unreachable
    return {
      ok: false,
      status: 503,
      code: "ORG_VERIFY_UNAVAILABLE",
      error: "No se pudo confirmar la membresía vigente con Firestore. Intenta nuevamente.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyBearerToken(
  token: string,
  requestedOrgId?: string | null
): Promise<AuthenticatedUser> {
  if (!token || token.length < 20 || token.length > 8192) {
    const err = new Error("Token de autenticación ausente o inválido.") as Error & {
      status?: number;
      code?: string;
    };
    err.status = 401;
    err.code = "AUTH_TOKEN_INVALID";
    throw err;
  }

  if (!firebaseConfig.projectId) {
    const err = new Error("Configuración de Firebase incompleta en el servidor.") as Error & {
      status?: number;
      code?: string;
    };
    err.status = 503;
    err.code = "AUTH_CONFIG_MISSING";
    throw err;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token, process.env.FIREBASE_CHECK_REVOKED === "true");
  } catch (error) {
    throw classifyTokenError(error);
  }

  if (!decoded.uid) {
    const err = new Error("Identidad no válida en el token.") as Error & {
      status?: number;
      code?: string;
    };
    err.status = 401;
    err.code = "AUTH_UID_MISSING";
    throw err;
  }

  if (decoded.email_verified !== true) {
    const err = new Error(
      "Debes verificar tu correo electrónico para acceder a las herramientas de IA."
    ) as Error & { status?: number; code?: string };
    err.status = 403;
    err.code = "EMAIL_NOT_VERIFIED";
    throw err;
  }

  const orgCheck = await verifyLiveOrgMembership(token, decoded.uid, requestedOrgId);
  if (!orgCheck.ok) {
    const err = new Error(orgCheck.error) as Error & {
      status?: number;
      code?: string;
    };
    err.status = orgCheck.status;
    err.code = orgCheck.code;
    throw err;
  }

  return {
    uid: decoded.uid,
    email: typeof decoded.email === "string" ? decoded.email : "",
    emailVerified: true,
    name: typeof decoded.name === "string" ? decoded.name : undefined,
    orgId: orgCheck.orgId,
    orgRole: orgCheck.orgRole,
    claims: decoded,
  };
}

export function extractBearerFromHeader(headerValue?: string | string[]): string | null {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw || typeof raw !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match ? match[1].trim() : null;
}

type HttpAuthError = Error & { status: number; code: string };

function authError(status: number, code: string, message: string): HttpAuthError {
  return Object.assign(new Error(message), { status, code });
}

export function classifyTokenError(error: unknown): HttpAuthError {
  const { code = "", message = "" } = (error ?? {}) as { code?: string; message?: string };
  const rejected = [
    "auth/argument-error",
    "auth/invalid-argument",
    "auth/invalid-id-token",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/user-disabled",
    "auth/user-not-found",
  ].includes(code);
  if (rejected && !/error fetching|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN/i.test(message)) {
    return authError(
      401,
      "AUTH_TOKEN_INVALID",
      "Tu sesión expiró o no es válida. Vuelve a iniciar sesión con Google."
    );
  }
  return authError(
    503,
    "AUTH_VERIFY_UNAVAILABLE",
    "No se pudo verificar tu sesión en este momento. Intenta nuevamente."
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerFromHeader(req.headers.authorization);
  if (!token) {
    res.status(401).json({
      error: "Debes iniciar sesión con Google para utilizar esta función.",
      code: "AUTH_REQUIRED",
    });
    return;
  }

  const rawOrgHeader = req.headers["x-org-id"];
  const requestedOrgId = Array.isArray(rawOrgHeader) ? rawOrgHeader[0] : rawOrgHeader;

  try {
    req.authUser = await verifyBearerToken(token, requestedOrgId || null);
    next();
  } catch (err: any) {
    res.status(err?.status || 503).json({
      error: err?.message || "Autenticación rechazada.",
      code: err?.code || "AUTH_FAILED",
    });
  }
}

export function paidModelsEnabled(): boolean {
  return process.env.ENABLE_PAID_MODELS === "true";
}

export function getFirebaseProjectId(): string {
  return firebaseConfig.projectId;
}

export function getFirestoreDatabaseId(): string {
  return firebaseConfig.firestoreDatabaseId || "(default)";
}
