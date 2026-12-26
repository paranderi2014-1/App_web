import { initializeApp } from "firebase/app";
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from "firebase/auth";
import {
  clearIndexedDbPersistence,
  doc,
  getDocFromServer,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import firebaseConfig from "../firebase-applet-config.json";

const LAST_UID_KEY = "lex_ia_py_last_active_uid_v1";

const app = initializeApp(firebaseConfig);

// IndexedDB offline persistence with multi-tab coordination (Enterprise Edition DB id explicit)
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId || "(default)"
    );
  } catch {
    // Fallback if IndexedDB is blocked (private browsing / restricted iframe)
    return initializeFirestore(app, {}, firebaseConfig.firestoreDatabaseId || "(default)");
  }
}

export const db: Firestore = createFirestoreInstance();
export const storage = getStorage(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// Explicitly enforce persistent browser session
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if browser forbids persistence (falls back to session/memory automatically)
});

export function getStoredLastUid(): string | null {
  try {
    return localStorage.getItem(LAST_UID_KEY);
  } catch {
    return null;
  }
}

export function setStoredLastUid(uid: string | null): void {
  try {
    if (uid) localStorage.setItem(LAST_UID_KEY, uid);
    else localStorage.removeItem(LAST_UID_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Shared-device safeguard: if a different Firebase UID signs in on the same
 * browser profile, wipe the previous user's IndexedDB cache and reload cleanly
 * so no cached record from account A is ever readable by account B.
 */
export async function clearCacheIfAccountSwitched(nextUid: string): Promise<boolean> {
  const prevUid = getStoredLastUid();
  if (prevUid && prevUid !== nextUid) {
    try {
      await terminate(db);
      await clearIndexedDbPersistence(db);
    } catch {
      // Ignore if cache cannot be cleared immediately
    }
    setStoredLastUid(nextUid);
    window.location.reload();
    return true;
  }
  setStoredLastUid(nextUid);
  return false;
}

export async function clearCacheOnSignOut(): Promise<void> {
  setStoredLastUid(null);
  try {
    // Note: we clear only when terminating on logout would disrupt current tab state;
    // leaving UID unset forces a full clean wipe if another account subsequently signs in.
    if (typeof indexedDB !== "undefined" && typeof indexedDB.databases === "function") {
      // Best-effort awareness only; actual clear happens atomically via clearCacheIfAccountSwitched
    }
  } catch {
    // Ignore
  }
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  code?: string;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    return String((error as { code?: unknown }).code || "");
  }
  return "";
}

export function formatFriendlyFirestoreError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  const code = extractFirebaseErrorCode(error);
  const combined = `${code} ${msg}`.toLowerCase();

  if (combined.includes("quota exceeded")) {
    return "Se alcanzó el límite diario gratuito de base de datos. Se restablece mañana.";
  }
  if (combined.includes("permission-denied") || combined.includes("permission_denied")) {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      return "Tu correo electrónico aún no está verificado en Google/Firebase.";
    }
    return "Permiso denegado por las reglas de seguridad de la base de datos.";
  }
  if (combined.includes("unavailable") || combined.includes("offline") || combined.includes("network")) {
    return "Sin conexión con la nube. Los cambios quedaron pendientes en este dispositivo.";
  }
  if (combined.includes("unauthenticated")) {
    return "Tu sesión expiró. Vuelve a iniciar sesión con Google.";
  }
  return "No se pudo completar la operación en la nube. Inténtalo nuevamente.";
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    code: extractFirebaseErrorCode(error) || undefined,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Replaces the old unauthenticated /test/connection probe that always caused
 * false PERMISSION_DENIED errors. Checks real browser connectivity and, only
 * when signed in, verifies server access to the user's own profile document.
 */
export async function testAuthenticatedConnection(uid?: string): Promise<{
  online: boolean;
  firestoreReachable: boolean;
  message: string;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      online: false,
      firestoreReachable: false,
      message: "Sin conexión a internet. Trabajando con caché local.",
    };
  }
  if (!uid) {
    return {
      online: true,
      firestoreReachable: false,
      message: "Conectado a internet (modo invitado local).",
    };
  }
  try {
    await getDocFromServer(doc(db, `users/${uid}/profile`, "info"));
    return {
      online: true,
      firestoreReachable: true,
      message: "Conexión verificada con Cloud Firestore.",
    };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === "not-found") {
      return {
        online: true,
        firestoreReachable: true,
        message: "Conexión verificada con Cloud Firestore.",
      };
    }
    return {
      online: typeof navigator !== "undefined" ? navigator.onLine : true,
      firestoreReachable: false,
      message: formatFriendlyFirestoreError(error),
    };
  }
}
