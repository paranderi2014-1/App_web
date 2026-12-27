/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import type { DocumentData, QueryDocumentSnapshot, Unsubscribe } from "firebase/firestore";
import {
  BookOpen,
  Calculator,
  FileText,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Search,
  Settings,
  Sun,
  UploadCloud,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type {
  AppView,
  ChatMessage,
  ChatThread,
  CustomSemanticDoc,
  Organization,
  PendingSyncOp,
  SavedCalculation,
  SavedDocumentRecord,
  SavedDraft,
  SavedResearch,
  SavedVisual,
  SavedVoiceSession,
  ServerCapabilities,
} from "./types.ts";
import {
  enqueuePendingOp,
  loadChats,
  loadCustomCorpus,
  loadDocuments,
  loadDrafts,
  loadPendingOps,
  removePendingOp,
  saveChats,
  saveCustomCorpus,
  saveDocuments,
  saveDrafts,
} from "./utils/storage.ts";
import {
  auth,
  clearCacheIfAccountSwitched,
  clearCacheOnSignOut,
  formatFriendlyFirestoreError,
  googleProvider,
  setStoredLastUid,
  testAuthenticatedConnection,
} from "./firebase.ts";
import { authenticatedFetch, fetchServerCapabilities, setApiActiveOrgId } from "./utils/api.ts";
import { getLocalMigrationSummary } from "./utils/migration.ts";
import {
  deleteUserCalculation,
  deleteUserChat,
  deleteUserCorpusItem,
  deleteUserDocument,
  deleteUserResearch,
  deleteUserVisual,
  deleteUserVoiceSession,
  ensurePersonalOrganization,
  ensureUserProfile,
  getDefaultOrgId,
  incrementUsageMetric,
  loadChatMessages,
  loadMoreChats,
  loadMoreDocuments,
  loadMoreDrafts,
  loadUserOrganizations,
  logAuditEvent,
  renameUserChat,
  renameUserDocument,
  saveChatThreadWithMessages,
  saveDocumentQaEntry,
  saveUserCalculation,
  saveUserCorpusItem,
  saveUserDocument,
  saveUserResearch,
  saveUserVisual,
  saveUserVoiceSession,
  subscribeToCalculations,
  subscribeToChats,
  subscribeToCorpus,
  subscribeToDocuments,
  subscribeToDrafts,
  subscribeToResearches,
  subscribeToVisuals,
  subscribeToVoiceSessions,
} from "./utils/firestoreSync.ts";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { OverviewView } from "./components/OverviewView.tsx";
import { ChatView } from "./components/ChatView.tsx";
import { DocumentsView } from "./components/DocumentsView.tsx";
import { DraftsView } from "./components/DraftsView.tsx";
import { ResearchView } from "./components/ResearchView.tsx";
import { SemanticSearchView } from "./components/SemanticSearchView.tsx";
import { VoiceLiveView } from "./components/VoiceLiveView.tsx";
import { VisualsView } from "./components/VisualsView.tsx";
import { CalculatorsView } from "./components/CalculatorsView.tsx";
import { AccountView } from "./components/AccountView.tsx";

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Panel principal", icon: LayoutGrid },
  { id: "chat", label: "Consultor jurídico", icon: MessageSquare },
  { id: "documents", label: "Expedientes", icon: FileText },
  { id: "drafts", label: "Redactor legal", icon: BookOpen },
  { id: "research", label: "Investigación", icon: Globe },
  { id: "search", label: "Búsqueda semántica", icon: Search },
  { id: "voice", label: "Voz y traducción", icon: Mic },
  { id: "visuals", label: "Estudio visual", icon: ImageIcon },
  { id: "calculators", label: "Calculadoras", icon: Calculator },
  { id: "account", label: "Cuenta y estudio", icon: Settings },
];

const VALID_VIEWS = new Set<AppView>(NAV_ITEMS.map((n) => n.id));

const INITIAL_CHATS_PAGE = 20;
const INITIAL_DOCS_PAGE = 20;
const INITIAL_DRAFTS_PAGE = 25;
const INITIAL_CORPUS_PAGE = 50;

function readInitialViewFromUrl(): AppView {
  if (typeof window === "undefined") return "overview";
  const params = new URLSearchParams(window.location.search);
  const v = params.get("view") as AppView | null;
  if (v && VALID_VIEWS.has(v)) return v;
  return "overview";
}

function mergeById<T extends { id: string }>(
  snapshotItems: T[],
  existingItems: T[],
  keepExtra: boolean
): T[] {
  if (!keepExtra) return snapshotItems;
  const incomingIds = new Set(snapshotItems.map((i) => i.id));
  const extras = existingItems.filter((i) => !incomingIds.has(i.id));
  return [...snapshotItems, ...extras];
}

export default function App() {
  const [view, setView] = useState<AppView>(readInitialViewFromUrl);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("lex_ia_py_theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [corpusCount, setCorpusCount] = useState<number | undefined>(undefined);

  const [authReady, setAuthReady] = useState(false);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string>("");
  const [syncError, setSyncError] = useState<string>("");
  const [hasLocalToMigrate, setHasLocalToMigrate] = useState(false);

  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [firestoreStatus, setFirestoreStatus] = useState<string>(
    "Verificando conectividad..."
  );
  const [capabilities, setCapabilities] = useState<ServerCapabilities | undefined>(
    undefined
  );

  // Organizations (SaaS multi-tenant)
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string>("");

  // Cloud / Local synced entities
  const [chats, setChats] = useState<ChatThread[]>(() => loadChats());
  const [docs, setDocs] = useState<SavedDocumentRecord[]>(() => loadDocuments());
  const [drafts, setDrafts] = useState<SavedDraft[]>(() => loadDrafts());
  const [customCorpus, setCustomCorpus] = useState<CustomSemanticDoc[]>(() =>
    loadCustomCorpus()
  );
  const [researches, setResearches] = useState<SavedResearch[]>([]);
  const [visuals, setVisuals] = useState<SavedVisual[]>([]);
  const [voiceSessions, setVoiceSessions] = useState<SavedVoiceSession[]>([]);
  const [calculations, setCalculations] = useState<SavedCalculation[]>([]);
  const [pendingOps, setPendingOps] = useState<PendingSyncOp[]>([]);
  const [pendingDraft, setPendingDraft] = useState<{
    title: string;
    content: string;
  } | null>(null);

  // Cursor pagination state
  const [chatsHasMore, setChatsHasMore] = useState(false);
  const [docsHasMore, setDocsHasMore] = useState(false);
  const [draftsHasMore, setDraftsHasMore] = useState(false);
  const chatsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const docsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const draftsCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const chatsPagedRef = useRef(false);
  const docsPagedRef = useRef(false);
  const draftsPagedRef = useRef(false);
  const activeUnsubsRef = useRef<Unsubscribe[]>([]);
  const retryingRef = useRef(false);

  const cleanupSubscriptions = useCallback(() => {
    for (const unsub of activeUnsubsRef.current) {
      try {
        unsub();
      } catch {
        // ignore unsubscribe errors on teardown
      }
    }
    activeUnsubsRef.current = [];
  }, []);

  // Load server capabilities and official corpus count on mount
  useEffect(() => {
    let active = true;
    void fetchServerCapabilities().then((caps) => {
      if (active) setCapabilities(caps);
    });
    fetch("/api/corpus")
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data?.items)) {
          setCorpusCount(data.items.length);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist and apply light/dark theme class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("lex_ia_py_theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // URL history synchronization (Back / Forward + deep links)
  useEffect(() => {
    const onPopState = () => {
      setView(readInitialViewFromUrl());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleNavigate = useCallback((next: AppView) => {
    setView(next);
    setMobileMenuOpen(false);
    try {
      const url = new URL(window.location.href);
      if (next === "overview") {
        url.searchParams.delete("view");
      } else {
        url.searchParams.set("view", next);
      }
      if (url.toString() !== window.location.href) {
        window.history.pushState({ view: next }, "", url.toString());
      }
    } catch {
      // ignore pushState errors in restricted frames
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Browser online/offline connectivity tracking
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void testAuthenticatedConnection(auth.currentUser?.uid).then((res) =>
        setFirestoreStatus(res.message)
      );
    };
    const handleOffline = () => {
      setOnline(false);
      setFirestoreStatus("Sin conexión a internet. Trabajando con caché local.");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Mirror guest state to localStorage ONLY when signed out
  useEffect(() => {
    if (!user && authReady) saveChats(chats);
  }, [chats, user, authReady]);
  useEffect(() => {
    if (!user && authReady) saveDocuments(docs);
  }, [docs, user, authReady]);
  useEffect(() => {
    if (!user && authReady) saveDrafts(drafts);
  }, [drafts, user, authReady]);
  useEffect(() => {
    if (!user && authReady) saveCustomCorpus(customCorpus);
  }, [customCorpus, user, authReady]);

  // Execute a single pending sync operation
  const executePendingOp = useCallback(async (op: PendingSyncOp): Promise<void> => {
    switch (op.kind) {
      case "chat":
        await saveChatThreadWithMessages(op.uid, op.payload as ChatThread, op.orgId);
        return;
      case "chat_delete":
        await deleteUserChat(op.uid, op.entityId);
        return;
      case "doc":
        await saveUserDocument(op.uid, op.payload as SavedDocumentRecord, op.orgId);
        return;
      case "doc_delete":
        await deleteUserDocument(
          op.uid,
          op.entityId,
          (op.payload as { storagePath?: string } | undefined)?.storagePath
        );
        return;
      case "doc_qa": {
        const qa = op.payload as {
          docId: string;
          entry: Parameters<typeof saveDocumentQaEntry>[2];
        };
        await saveDocumentQaEntry(op.uid, qa.docId, qa.entry);
        return;
      }
      case "draft": {
        const draft = op.payload as SavedDraft;
        const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(draft.id) + "/workflow/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...draft, versions: (draft.versions || []).filter((version) => version.id.startsWith("dv-") || version.provenance === "legacy_client_unverified").slice(-20), sources: (draft.sources || []).slice(0, 10), changeSummary: "Sincronización de borrador pendiente." }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "No se pudo sincronizar el flujo del escrito.");
        setDrafts((prev) => prev.map((item) => item.id === draft.id ? { ...item, contentHash: result.contentHash, integrityStatus: "intact", versionNumber: result.versionNumber } : item));
        return;
      }
      case "draft_delete": {
        const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(op.entityId) + "/workflow", { method: "DELETE" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "No se pudo eliminar el escrito y su historial.");
        return;
      }
      case "corpus":
        await saveUserCorpusItem(op.uid, op.payload as CustomSemanticDoc, op.orgId);
        return;
      case "corpus_delete":
        await deleteUserCorpusItem(op.uid, op.entityId);
        return;
      case "research":
        await saveUserResearch(op.uid, op.payload as SavedResearch, op.orgId);
        return;
      case "research_delete":
        await deleteUserResearch(op.uid, op.entityId);
        return;
      case "visual":
        await saveUserVisual(op.uid, op.payload as SavedVisual, op.orgId);
        return;
      case "visual_delete":
        await deleteUserVisual(
          op.uid,
          op.entityId,
          (op.payload as { storagePath?: string } | undefined)?.storagePath
        );
        return;
      case "voice":
        await saveUserVoiceSession(op.uid, op.payload as SavedVoiceSession, op.orgId);
        return;
      case "voice_delete":
        await deleteUserVoiceSession(op.uid, op.entityId);
        return;
      case "calc":
        await saveUserCalculation(op.uid, op.payload as SavedCalculation, op.orgId);
        return;
      case "calc_delete":
        await deleteUserCalculation(op.uid, op.entityId);
        return;
      default:
        return;
    }
  }, []);

  const flushPendingOps = useCallback(
    async (uid: string) => {
      if (retryingRef.current) return;
      const queued = loadPendingOps(uid);
      if (queued.length === 0) return;

      retryingRef.current = true;
      let recovered = 0;
      let remaining = 0;
      try {
        for (const op of queued) {
          try {
            await executePendingOp(op);
            removePendingOp(op.id);
            recovered += 1;
          } catch (err) {
            remaining += 1;
            enqueuePendingOp({
              ...op,
              attempts: op.attempts + 1,
              lastError: formatFriendlyFirestoreError(err),
            });
          }
        }
        setPendingOps(loadPendingOps(uid));
        if (recovered > 0) {
          setSyncNotice(
            remaining === 0
              ? `Se sincronizaron ${recovered} operaciones pendientes con la nube.`
              : `Se recuperaron ${recovered} operaciones (${remaining} aún pendientes).`
          );
          setTimeout(() => setSyncNotice(""), 4000);
        }
      } finally {
        retryingRef.current = false;
      }
    },
    [executePendingOp]
  );

  // Flush queued operations when connectivity returns
  useEffect(() => {
    if (online && user) {
      void flushPendingOps(user.uid);
    }
  }, [online, user, flushPendingOps]);

  // Auth Readiness Gate + Account-Switch Cache Isolation + Real-Time Subscriptions
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      cleanupSubscriptions();
      chatsCursorRef.current = null;
      docsCursorRef.current = null;
      draftsCursorRef.current = null;
      chatsPagedRef.current = false;
      docsPagedRef.current = false;
      draftsPagedRef.current = false;
      setChatsHasMore(false);
      setDocsHasMore(false);
      setDraftsHasMore(false);
      setSyncError("");
      setPendingDraft(null);

      if (!nextUser) {
        setUser(null);
        setApiActiveOrgId(null);
        setOrganizations([]);
        setActiveOrgId("");
        setChats(loadChats());
        setDocs(loadDocuments());
        setDrafts(loadDrafts());
        setCustomCorpus(loadCustomCorpus());
        setResearches([]);
        setVisuals([]);
        setVoiceSessions([]);
        setCalculations([]);
        setPendingOps([]);
        setHasLocalToMigrate(false);
        setCloudLoading(false);
        const conn = await testAuthenticatedConnection(undefined);
        setFirestoreStatus(conn.message);
        setAuthReady(true);
        return;
      }

      // Shared-device guard: wipe IndexedDB cache & reload if a different account logs in
      const switched = await clearCacheIfAccountSwitched(nextUser.uid);
      if (switched) {
        return;
      }
      setStoredLastUid(nextUser.uid);

      // Clear previous account's in-memory state immediately before subscribing
      setChats([]);
      setDocs([]);
      setDrafts([]);
      setCustomCorpus([]);
      setResearches([]);
      setVisuals([]);
      setVoiceSessions([]);
      setCalculations([]);
      setUser(nextUser);
      setCloudLoading(true);
      setPendingOps(loadPendingOps(nextUser.uid));

      try {
        const defaultOrgId = getDefaultOrgId(nextUser.uid);
        setActiveOrgId(defaultOrgId);
        setApiActiveOrgId(defaultOrgId);

        const [, personalOrg] = await Promise.all([
          ensureUserProfile(nextUser),
          ensurePersonalOrganization(nextUser),
        ]);

        const loadedOrgs = await loadUserOrganizations(nextUser.uid);
        const orgList =
          loadedOrgs.length > 0 ? loadedOrgs : [personalOrg];
        setOrganizations(orgList);
        const resolvedOrgId = orgList.some((o) => o.id === defaultOrgId)
          ? defaultOrgId
          : orgList[0].id;
        setActiveOrgId(resolvedOrgId);
        setApiActiveOrgId(resolvedOrgId);

        const onSubError = (err: unknown) => {
          const msg = formatFriendlyFirestoreError(err);
          setSyncError(msg);
          setFirestoreStatus(msg);
        };

        const unsubs: Unsubscribe[] = [
          subscribeToChats(
            nextUser.uid,
            INITIAL_CHATS_PAGE,
            (items, lastDoc, hasMore) => {
              if (!chatsPagedRef.current) {
                chatsCursorRef.current = lastDoc;
                setChatsHasMore(hasMore);
              }
              setChats((prev) => {
                const prevById = new Map(prev.map((t) => [t.id, t]));
                const hydrated = items.map((t) => {
                  const existing = prevById.get(t.id);
                  if (existing?.messagesLoaded) {
                    return {
                      ...t,
                      messages: existing.messages,
                      messagesLoaded: true,
                    };
                  }
                  return t;
                });
                return mergeById(hydrated, prev, chatsPagedRef.current);
              });
              setCloudLoading(false);
            },
            onSubError
          ),
          subscribeToDocuments(
            nextUser.uid,
            INITIAL_DOCS_PAGE,
            (items, lastDoc, hasMore) => {
              if (!docsPagedRef.current) {
                docsCursorRef.current = lastDoc;
                setDocsHasMore(hasMore);
              }
              setDocs((prev) => mergeById(items, prev, docsPagedRef.current));
            },
            onSubError
          ),
          subscribeToDrafts(
            nextUser.uid,
            INITIAL_DRAFTS_PAGE,
            (items, lastDoc, hasMore) => {
              if (!draftsPagedRef.current) {
                draftsCursorRef.current = lastDoc;
                setDraftsHasMore(hasMore);
              }
              setDrafts((prev) => mergeById(items, prev, draftsPagedRef.current));
            },
            onSubError
          ),
          subscribeToCorpus(
            nextUser.uid,
            INITIAL_CORPUS_PAGE,
            (items) => {
              setCustomCorpus(items);
            },
            onSubError
          ),
          subscribeToResearches(nextUser.uid, setResearches, onSubError),
          subscribeToVisuals(nextUser.uid, setVisuals, onSubError),
          subscribeToVoiceSessions(nextUser.uid, setVoiceSessions, onSubError),
          subscribeToCalculations(nextUser.uid, setCalculations, onSubError),
        ];

        activeUnsubsRef.current = unsubs;

        const localSummary = getLocalMigrationSummary();
        setHasLocalToMigrate(localSummary.total > 0);

        const conn = await testAuthenticatedConnection(nextUser.uid);
        setFirestoreStatus(conn.message);
        if (conn.online && conn.firestoreReachable) {
          void flushPendingOps(nextUser.uid);
        }
      } catch (err) {
        const msg = formatFriendlyFirestoreError(err);
        setSyncError(msg);
        setFirestoreStatus(msg);
      } finally {
        setCloudLoading(false);
        setAuthReady(true);
      }
    });

    return () => {
      cleanupSubscriptions();
      unsubscribe();
    };
  }, [cleanupSubscriptions, flushPendingOps]);

  const handleSelectOrg = useCallback((orgId: string) => {
    setActiveOrgId(orgId);
    setApiActiveOrgId(orgId);
  }, []);

  const handleOrgCreated = useCallback((org: Organization) => {
    setOrganizations((prev) => [org, ...prev]);
    setActiveOrgId(org.id);
    setApiActiveOrgId(org.id);
    setSyncNotice(`Espacio "${org.name}" creado correctamente.`);
    setTimeout(() => setSyncNotice(""), 3000);
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setSyncError("");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? "";
      if (code !== "auth/popup-closed-by-user") {
        setSyncError(
          code === "auth/popup-blocked"
            ? "El navegador bloqueó la ventana de inicio de sesión. Habilita ventanas emergentes e inténtalo de nuevo."
            : code === "auth/unauthorized-domain"
              ? "Este dominio no está autorizado en Firebase Authentication."
              : "No se pudo iniciar sesión con Google. Inténtalo nuevamente."
        );
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    setSyncError("");
    setSyncNotice("");
    cleanupSubscriptions();
    try {
      await signOut(auth);
      await clearCacheOnSignOut();
    } catch {
      setSyncError("No se pudo cerrar la sesión. Inténtalo nuevamente.");
    } finally {
      setAuthBusy(false);
    }
  }, [cleanupSubscriptions]);

  const runCloudOp = useCallback(
    (
      op: Omit<PendingSyncOp, "id" | "attempts" | "createdAt">,
      task: () => Promise<void>,
      auditMeta?: { action: string; resourceType: string; summary: string },
      usageMetric?:
        | "chatRequests"
        | "documentAnalyses"
        | "draftGenerations"
        | "researchQueries"
        | "semanticSearches"
        | "voiceMinutes"
        | "imageGenerations"
    ) => {
      return task()
        .then(() => {
          if (auditMeta && op.orgId && auth.currentUser) {
            void logAuditEvent(
              op.orgId,
              auth.currentUser,
              auditMeta.action,
              auditMeta.resourceType,
              op.entityId,
              auditMeta.summary
            );
          }
          if (usageMetric && op.orgId) {
            void incrementUsageMetric(op.orgId, usageMetric);
          }
        })
        .catch((err) => {
          const msg = formatFriendlyFirestoreError(err);
          const pending: PendingSyncOp = {
            ...op,
            id: `${op.kind}:${op.entityId}`,
            attempts: 1,
            lastError: msg,
            createdAt: new Date().toISOString(),
          };
          enqueuePendingOp(pending);
          setPendingOps(loadPendingOps(op.uid));
          setSyncError(
            `${msg} La operación quedó guardada en la cola de reintentos (Cuenta y estudio).`
          );
        });
    },
    []
  );

  const handleLoadDraftVersions = useCallback(
    async (draftId: string) => {
      if (!user) return [];
      const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(draftId) + "/workflow/history");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo recuperar el historial del escrito.");
      setDrafts((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (item.id !== draftId || item.integrityStatus === data.integrityStatus) return item;
          changed = true;
          return { ...item, integrityStatus: data.integrityStatus as SavedDraft["integrityStatus"] };
        });
        return changed ? next : prev;
      });
      return Array.isArray(data.versions) ? data.versions as NonNullable<SavedDraft["versions"]> : [];
    },
    [user?.uid]
  );

  const handleLoadDraftAuditTrail = useCallback(
    async (draftId: string) => {
      if (!user) return [];
      const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(draftId) + "/workflow/history");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo recuperar la auditoría del escrito.");
      return Array.isArray(data.auditTrail) ? data.auditTrail as NonNullable<SavedDraft["auditTrail"]> : [];
    },
    [user?.uid]
  );
  const handleLoadDraftLegalAudits = useCallback(
    async (draftId: string) => {
      if (!user) return [];
      const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(draftId) + "/workflow/history");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo recuperar el historial de auditorías jurídicas.");
      return Array.isArray(data.legalAudits) ? data.legalAudits as NonNullable<SavedDraft["latestAudit"]>[] : [];
    },
    [user?.uid]
  );

  // Lazy message loader for ChatView (eliminates N+1 initial reads)
  const handleLoadChatMessages = useCallback(
    async (threadId: string): Promise<ChatMessage[]> => {
      if (!user) {
        return chats.find((t) => t.id === threadId)?.messages ?? [];
      }
      const msgs = await loadChatMessages(user.uid, threadId);
      setChats((prev) =>
        prev.map((t) =>
          t.id === threadId ? { ...t, messages: msgs, messagesLoaded: true } : t
        )
      );
      return msgs;
    },
    [user, chats]
  );

  // Cursor pagination loaders
  const handleLoadMoreChats = useCallback(async () => {
    if (!user || !chatsCursorRef.current) return;
    try {
      const page = await loadMoreChats(user.uid, chatsCursorRef.current, 20);
      chatsPagedRef.current = true;
      chatsCursorRef.current = page.lastDoc;
      setChatsHasMore(page.hasMore);
      setChats((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...page.items.filter((t) => !seen.has(t.id))];
      });
    } catch (err) {
      setSyncError(formatFriendlyFirestoreError(err));
    }
  }, [user]);

  const handleLoadMoreDocs = useCallback(async () => {
    if (!user || !docsCursorRef.current) return;
    try {
      const page = await loadMoreDocuments(user.uid, docsCursorRef.current, 20);
      docsPagedRef.current = true;
      docsCursorRef.current = page.lastDoc;
      setDocsHasMore(page.hasMore);
      setDocs((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...page.items.filter((d) => !seen.has(d.id))];
      });
    } catch (err) {
      setSyncError(formatFriendlyFirestoreError(err));
    }
  }, [user]);

  const handleLoadMoreDrafts = useCallback(async () => {
    if (!user || !draftsCursorRef.current) return;
    try {
      const page = await loadMoreDrafts(user.uid, draftsCursorRef.current, 25);
      draftsPagedRef.current = true;
      draftsCursorRef.current = page.lastDoc;
      setDraftsHasMore(page.hasMore);
      setDrafts((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...page.items.filter((d) => !seen.has(d.id))];
      });
    } catch (err) {
      setSyncError(formatFriendlyFirestoreError(err));
    }
  }, [user]);

  const currentNav = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];
  const resolvedOrg = user ? activeOrgId || getDefaultOrgId(user.uid) : "";

  const handleSendToDraft = useCallback(
    (content: string, title: string) => {
      setPendingDraft({ title, content });
      handleNavigate("drafts");
    },
    [handleNavigate]
  );

  const handleIndexDocument = useCallback(
    (item: CustomSemanticDoc) => {
      setCustomCorpus((prev) => {
        if (prev.some((x) => x.id === item.id)) return prev;
        return [item, ...prev];
      });
      if (user) {
        runCloudOp(
          {
            kind: "corpus",
            entityId: item.id,
            uid: user.uid,
            orgId: resolvedOrg,
            payload: item,
          },
          () => saveUserCorpusItem(user.uid, item, resolvedOrg),
          {
            action: "corpus.index",
            resourceType: "corpus",
            summary: item.title,
          }
        );
      }
    },
    [user, resolvedOrg, runCloudOp]
  );

  const userKey = user?.uid ?? "guest";

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 bg-black/30 z-30 lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Sidebar Navigation */}
        <aside
          className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-[252px] shrink-0 bg-white border-r border-[#E5E7EB] flex flex-col transition-transform duration-200 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="h-16 px-6 border-b border-[#E5E7EB] flex items-center justify-between">
            <button
              type="button"
              onClick={() => handleNavigate("overview")}
              className="font-editorial text-lg font-semibold tracking-tight text-[#162B4D] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lex IA Paraguay
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-[#4B5563] hover:text-[#111827]"
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#EEF2F7] text-[#162B4D] font-semibold"
                      : "text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] font-medium"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === "account" && pendingOps.length > 0 && (
                    <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FDF2F4] text-[#9E1B32] border border-[#F5C2CB]">
                      {pendingOps.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Account & Cloud Sync Footer */}
          <div className="px-4 py-3.5 border-t border-[#E5E7EB] space-y-3">
            {!authReady ? (
              <p className="text-xs text-[#6B7280]">Verificando sesión...</p>
            ) : user ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleNavigate("account")}
                    className="min-w-0 text-left cursor-pointer hover:opacity-80"
                  >
                    <p className="text-xs font-semibold text-[#111827] truncate">
                      {user.displayName || "Usuario"}
                    </p>
                    <p className="text-[11px] text-[#6B7280] truncate">
                      {user.email}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    disabled={authBusy}
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                    className="p-1.5 text-[#4B5563] hover:text-[#9E1B32] rounded-md shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
                {hasLocalToMigrate && (
                  <button
                    type="button"
                    onClick={() => handleNavigate("account")}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    Revisar migración local
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authBusy ? "Ingresando..." : "Iniciar sesión con Google"}
              </button>
            )}

            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              {user
                ? online
                  ? "Sincronización en tiempo real con Cloud Firestore."
                  : "Sin conexión. Usando caché local segura."
                : "Modo local. Inicia sesión con Google para activar IA y nube."}
            </p>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="no-print sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 text-[#4B5563] hover:text-[#111827] shrink-0"
                aria-label="Abrir menú"
              >
                <Menu className="w-5 h-5" />
              </button>
              <p className="text-sm text-[#6B7280] truncate">
                <span className="hidden sm:inline">Lex IA Paraguay / </span>
                <span className="font-medium text-[#111827]">{currentNav.label}</span>
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                className="inline-flex items-center justify-center p-1.5 border border-[#E5E7EB] rounded-md text-[#374151] hover:bg-[#F3F4F6] cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="w-3.5 h-3.5" />
                ) : (
                  <Moon className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Mobile & Desktop Connectivity + Account Status */}
              <button
                type="button"
                onClick={() => handleNavigate("account")}
                title={user ? `${user.email} · ${online ? "En línea" : "Sin conexión"}` : "Cuenta"}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-[#E5E7EB] rounded-md text-[#374151] hover:bg-[#F3F4F6] cursor-pointer"
              >
                {online ? (
                  <Wifi className="w-3.5 h-3.5 text-[#166534]" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-[#9E1B32]" />
                )}
                <span className="hidden sm:inline max-w-[120px] truncate">
                  {user ? user.displayName || "Cuenta" : "Invitado"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleNavigate("chat")}
                className="px-3 sm:px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Nueva consulta
              </button>
            </div>
          </header>

          {(syncError || syncNotice || cloudLoading) && (
            <div className="no-print px-4 sm:px-6 lg:px-8 pt-4 space-y-2">
              {cloudLoading && !syncError && (
                <div className="mx-auto max-w-6xl px-4 py-2 text-xs text-[#162B4D] bg-[#EEF2F7] border border-[#D1D5DB] rounded-md">
                  Sincronizando tus registros con Cloud Firestore...
                </div>
              )}
              {syncError && (
                <div className="mx-auto max-w-6xl px-4 py-2.5 text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] rounded-md flex items-center justify-between gap-4">
                  <span>{syncError}</span>
                  <button
                    type="button"
                    onClick={() => setSyncError("")}
                    className="underline shrink-0 cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              )}
              {syncNotice && !syncError && (
                <div className="mx-auto max-w-6xl px-4 py-2.5 text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md flex items-center justify-between gap-4">
                  <span>{syncNotice}</span>
                  <button
                    type="button"
                    onClick={() => setSyncNotice("")}
                    className="underline shrink-0 cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          )}

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6">
            {view === "overview" && (
              <OverviewView
                onNavigate={handleNavigate}
                chats={chats}
                docs={docs}
                drafts={drafts}
                corpusCount={corpusCount}
                isAuthenticated={Boolean(user)}
              />
            )}

            {view === "chat" && (
              <ChatView
                key={`chat-${userKey}`}
                threads={chats}
                onChangeThreads={setChats}
                onSendToDraft={handleSendToDraft}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                capabilities={capabilities}
                hasMore={chatsHasMore}
                onLoadMore={() => void handleLoadMoreChats()}
                onLoadMessages={handleLoadChatMessages}
                onPersistThread={
                  user
                    ? (thread) =>
                        runCloudOp(
                          {
                            kind: "chat",
                            entityId: thread.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: thread,
                          },
                          () => saveChatThreadWithMessages(user.uid, thread, resolvedOrg),
                          {
                            action: "chat.save",
                            resourceType: "chat",
                            summary: thread.title,
                          },
                          "chatRequests"
                        )
                    : undefined
                }
                onRenameThread={
                  user
                    ? (id, title) =>
                        runCloudOp(
                          {
                            kind: "chat",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: chats.find((t) => t.id === id),
                          },
                          () => renameUserChat(user.uid, id, title),
                          {
                            action: "chat.rename",
                            resourceType: "chat",
                            summary: title,
                          }
                        )
                    : undefined
                }
                onDeleteThread={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "chat_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          () => deleteUserChat(user.uid, id),
                          {
                            action: "chat.delete",
                            resourceType: "chat",
                            summary: `Eliminación de consulta ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "documents" && (
              <DocumentsView
                key={`docs-${userKey}`}
                docs={docs}
                onChangeDocs={setDocs}
                onIndexDocument={handleIndexDocument}
                onSendToDraft={handleSendToDraft}
                uid={user?.uid}
                orgId={resolvedOrg}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                hasMore={docsHasMore}
                onLoadMore={() => void handleLoadMoreDocs()}
                onPersistDoc={
                  user
                    ? (d) =>
                        runCloudOp(
                          {
                            kind: "doc",
                            entityId: d.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: d,
                          },
                          () => saveUserDocument(user.uid, d, resolvedOrg),
                          {
                            action: "document.save",
                            resourceType: "document",
                            summary: d.analysis.titulo,
                          },
                          "documentAnalyses"
                        )
                    : undefined
                }
                onRenameDoc={
                  user
                    ? (id, titulo) =>
                        runCloudOp(
                          {
                            kind: "doc",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: docs.find((x) => x.id === id),
                          },
                          () => renameUserDocument(user.uid, id, titulo),
                          {
                            action: "document.rename",
                            resourceType: "document",
                            summary: titulo,
                          }
                        )
                    : undefined
                }
                onDeleteDoc={
                  user
                    ? (id, storagePath) =>
                        runCloudOp(
                          {
                            kind: "doc_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: { storagePath },
                          },
                          () => deleteUserDocument(user.uid, id, storagePath),
                          {
                            action: "document.delete",
                            resourceType: "document",
                            summary: `Eliminación de expediente ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "drafts" && (
              <DraftsView
                key={`drafts-${userKey}`}
                drafts={drafts}
                onChangeDrafts={setDrafts}
                initialContent={pendingDraft}
                onClearInitial={() => setPendingDraft(null)}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                actor={user ? { uid: user.uid, email: user.email || "", emailVerified: user.emailVerified, displayName: user.displayName || "" } : undefined}
                onLoadVersions={handleLoadDraftVersions}
                onLoadAuditTrail={handleLoadDraftAuditTrail}
                onLoadLegalAudits={handleLoadDraftLegalAudits}
                onAuditEvent={user ? (action, details, draftId) => { void logAuditEvent(resolvedOrg, user, action, "draft", draftId, details); } : undefined}
                hasMore={draftsHasMore}
                onLoadMore={() => void handleLoadMoreDrafts()}
                onPersistDraft={
                  user
                    ? (dr) =>
                        runCloudOp(
                          {
                            kind: "draft",
                            entityId: dr.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: { ...dr, versions: (dr.versions || []).filter((version) => version.id.startsWith("dv-") || version.provenance === "legacy_client_unverified").slice(-20), sources: (dr.sources || []).slice(0, 10) },
                          },
                          async () => {
                            const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(dr.id) + "/workflow/save", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ ...dr, versions: (dr.versions || []).filter((version) => version.id.startsWith("dv-") || version.provenance === "legacy_client_unverified").slice(-20), sources: (dr.sources || []).slice(0, 10), changeSummary: "Guardado del escrito desde el editor." }),
                            });
                            const result = await response.json();
                            if (!response.ok) throw new Error(result.error || "No se pudo guardar el flujo del escrito.");
                            setDrafts((prev) => prev.map((item) => item.id === dr.id ? { ...item, contentHash: result.contentHash, versionNumber: result.versionNumber } : item));
                          },
                          {
                            action: "draft.save",
                            resourceType: "draft",
                            summary: dr.title,
                          },
                          "draftGenerations"
                        )
                    : undefined
                }
                onDeleteDraft={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "draft_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          async () => {
                            const response = await authenticatedFetch("/api/drafts/" + encodeURIComponent(id) + "/workflow", { method: "DELETE" });
                            const result = await response.json();
                            if (!response.ok) throw new Error(result.error || "No se pudo eliminar el escrito y su historial.");
                          },
                          {
                            action: "draft.delete",
                            resourceType: "draft",
                            summary: `Eliminación de borrador ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "research" && (
              <ResearchView
                key={`research-${userKey}`}
                researches={researches}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                capabilities={capabilities}
                orgId={resolvedOrg}
                onPersistResearch={
                  user
                    ? (item) =>
                        runCloudOp(
                          {
                            kind: "research",
                            entityId: item.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: item,
                          },
                          () => saveUserResearch(user.uid, item, resolvedOrg),
                          {
                            action: "research.save",
                            resourceType: "research",
                            summary: item.title,
                          },
                          "researchQueries"
                        )
                    : undefined
                }
                onDeleteResearch={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "research_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          () => deleteUserResearch(user.uid, id),
                          {
                            action: "research.delete",
                            resourceType: "research",
                            summary: `Eliminación de investigación ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "search" && (
              <SemanticSearchView
                key={`search-${userKey}`}
                customDocs={customCorpus}
                onChangeCustomDocs={setCustomCorpus}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                onPersistCorpusItem={
                  user
                    ? (item) =>
                        runCloudOp(
                          {
                            kind: "corpus",
                            entityId: item.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: item,
                          },
                          () => saveUserCorpusItem(user.uid, item, resolvedOrg),
                          {
                            action: "corpus.save",
                            resourceType: "corpus",
                            summary: item.title,
                          }
                        )
                    : undefined
                }
                onDeleteCorpusItem={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "corpus_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          () => deleteUserCorpusItem(user.uid, id),
                          {
                            action: "corpus.delete",
                            resourceType: "corpus",
                            summary: `Eliminación de nota ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "voice" && (
              <VoiceLiveView
                key={`voice-${userKey}`}
                sessions={voiceSessions}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                orgId={resolvedOrg}
                onPersistSession={
                  user
                    ? (session) =>
                        runCloudOp(
                          {
                            kind: "voice",
                            entityId: session.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: session,
                          },
                          () => saveUserVoiceSession(user.uid, session, resolvedOrg),
                          {
                            action: "voice.save",
                            resourceType: "voiceSession",
                            summary: session.title,
                          }
                        )
                    : undefined
                }
                onDeleteSession={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "voice_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          () => deleteUserVoiceSession(user.uid, id),
                          {
                            action: "voice.delete",
                            resourceType: "voiceSession",
                            summary: `Eliminación de transcripción ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "visuals" && (
              <VisualsView
                key={`visuals-${userKey}`}
                visuals={visuals}
                uid={user?.uid}
                orgId={resolvedOrg}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                capabilities={capabilities}
                onPersistVisual={
                  user
                    ? (item) =>
                        runCloudOp(
                          {
                            kind: "visual",
                            entityId: item.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: item,
                          },
                          () => saveUserVisual(user.uid, item, resolvedOrg),
                          {
                            action: "visual.save",
                            resourceType: "visual",
                            summary: item.prompt.slice(0, 120),
                          },
                          "imageGenerations"
                        )
                    : undefined
                }
                onDeleteVisual={
                  user
                    ? (id, storagePath) =>
                        runCloudOp(
                          {
                            kind: "visual_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: { storagePath },
                          },
                          () => deleteUserVisual(user.uid, id, storagePath),
                          {
                            action: "visual.delete",
                            resourceType: "visual",
                            summary: `Eliminación de lámina ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "calculators" && (
              <CalculatorsView
                key={`calc-${userKey}`}
                calculations={calculations}
                isAuthenticated={Boolean(user)}
                onRequireSignIn={() => void handleSignIn()}
                orgId={resolvedOrg}
                onPersistCalculation={
                  user
                    ? (item) =>
                        runCloudOp(
                          {
                            kind: "calc",
                            entityId: item.id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                            payload: item,
                          },
                          () => saveUserCalculation(user.uid, item, resolvedOrg),
                          {
                            action: "calculation.save",
                            resourceType: "calculation",
                            summary: item.title,
                          }
                        )
                    : undefined
                }
                onDeleteCalculation={
                  user
                    ? (id) =>
                        runCloudOp(
                          {
                            kind: "calc_delete",
                            entityId: id,
                            uid: user.uid,
                            orgId: resolvedOrg,
                          },
                          () => deleteUserCalculation(user.uid, id),
                          {
                            action: "calculation.delete",
                            resourceType: "calculation",
                            summary: `Eliminación de cálculo ${id}`,
                          }
                        )
                    : undefined
                }
              />
            )}

            {view === "account" && (
              <AccountView
                key={`account-${userKey}`}
                user={user}
                online={online}
                firestoreStatus={firestoreStatus}
                organizations={organizations}
                activeOrgId={resolvedOrg}
                onSelectOrg={handleSelectOrg}
                onOrgCreated={handleOrgCreated}
                pendingOps={pendingOps}
                onRetryPendingOps={() => {
                  if (user) void flushPendingOps(user.uid);
                }}
                onSignIn={() => void handleSignIn()}
                onSignOut={() => void handleSignOut()}
              />
            )}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}
