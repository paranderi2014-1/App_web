import { auth } from "../firebase.ts";
import type { ServerCapabilities } from "../types.ts";

let activeOrgHeader: string | null = null;

export function setApiActiveOrgId(orgId: string | null): void {
  activeOrgHeader = orgId;
}

export function getApiActiveOrgId(): string | null {
  return activeOrgHeader;
}

export async function getFreshIdToken(forceRefresh = false): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Inicia sesión con Google para utilizar las herramientas de IA.");
  }
  return user.getIdToken(forceRefresh);
}

/**
 * Authenticated fetch wrapper that injects the verified Firebase ID token
 * (`Authorization: Bearer <token>`) and active organization header (`X-Org-Id`).
 * Retries once on 401 with a refreshed ID token.
 */
export async function authenticatedFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("Inicia sesión con Google para utilizar las herramientas de IA.");
  }

  const doRequest = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    const headers = new Headers(init.headers ?? {});
    headers.set("Authorization", `Bearer ${token}`);
    if (activeOrgHeader) {
      headers.set("X-Org-Id", activeOrgHeader);
    }
    return fetch(input, { ...init, headers });
  };

  let res = await doRequest(false);
  if (res.status === 401) {
    res = await doRequest(true);
  }
  return res;
}

export async function fetchServerCapabilities(): Promise<ServerCapabilities> {
  try {
    const res = await fetch("/api/capabilities");
    if (!res.ok) throw new Error("capabilities unavailable");
    return (await res.json()) as ServerCapabilities;
  } catch {
    return {
      paidModelsEnabled: false,
      models: {
        chat: ["gemini-helium", "gemini-3.5-flash-lite"],
        deepResearch: false,
        imageGeneration: false,
        liveVoice: true,
        semanticSearch: true,
      },
    };
  }
}

export function buildWsEndpoint(pathname: "/ws/live" | "/ws/translate", params: Record<string, string>): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const qs = new URLSearchParams(params).toString();
  return `${protocol}//${window.location.host}${pathname}${qs ? `?${qs}` : ""}`;
}
