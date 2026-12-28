import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  Building2,
  Download,
  RefreshCw,
  Shield,
  Trash2,
  UploadCloud,
  Wifi,
  WifiOff,
} from "lucide-react";
import type {
  AuditLogEntry,
  MigrationReport,
  OfficialSourceCatalogItem,
  Organization,
  OrgMember,
  OrgRole,
  PendingSyncOp,
  UsageSummary,
} from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import {
  addOrganizationMember,
  createLawFirmOrganization,
  deleteAllUserDataAndAccount,
  exportAllUserCloudData,
  loadAuditLogs,
  loadOrgMembers,
  loadUsageSummary,
  logAuditEvent,
  removeOrganizationMember,
  updateOrganizationMemberRole,
  updateUserDisplayName,
} from "../utils/firestoreSync.ts";
import { exportJsonData } from "../utils/export.ts";
import { getLocalMigrationSummary, runResumableMigration } from "../utils/migration.ts";
import {
  clearAllGuestLocalData,
  formatShortDate,
  loadMigrationCheckpoint,
} from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

interface AccountViewProps {
  user: User | null;
  online: boolean;
  firestoreStatus: string;
  organizations: Organization[];
  activeOrgId: string;
  onSelectOrg: (orgId: string) => void;
  onOrgCreated: (org: Organization) => void;
  pendingOps: PendingSyncOp[];
  onRetryPendingOps: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AccountView({
  user,
  online,
  firestoreStatus,
  organizations,
  activeOrgId,
  onSelectOrg,
  onOrgCreated,
  pendingOps,
  onRetryPendingOps,
  onSignIn,
  onSignOut,
}: AccountViewProps) {
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [profileMsg, setProfileMsg] = useState("");
  const [newOrgName, setNewOrgName] = useState("");
  const [orgBusy, setOrgBusy] = useState(false);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [memberUidInput, setMemberUidInput] = useState("");
  const [memberEmailInput, setMemberEmailInput] = useState("");
  const [memberNameInput, setMemberNameInput] = useState("");
  const [memberRoleInput, setMemberRoleInput] = useState<Exclude<OrgRole, "owner">>("abogado");
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberActionUid, setMemberActionUid] = useState("");
  const [memberDeleteTarget, setMemberDeleteTarget] = useState<OrgMember | null>(null);
  const [memberDeleteBusy, setMemberDeleteBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [migrationReport, setMigrationReport] = useState<MigrationReport | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [error, setError] = useState("");
  const [clearLocalOpen, setClearLocalOpen] = useState(false);
  const [legalSources, setLegalSources] = useState<OfficialSourceCatalogItem[]>([]);
  const [legalStats, setLegalStats] = useState<{
    metadataCount: number;
    cacheEntryCount: number;
    staleCacheCount: number;
    changedCacheCount: number;
    traceCount: number;
    autoVerifiedTraceCount: number;
    conflictsDetectedTotal: number;
  } | null>(null);
  const [probingSources, setProbingSources] = useState(false);

  const localSummary = getLocalMigrationSummary();
  const activeOrganization = organizations.find((org) => org.id === activeOrgId);
  const currentMember = members.find((member) => member.uid === user?.uid);
  const canManageMembers =
    !activeOrgId.startsWith("personal_") &&
    (currentMember?.role === "owner" || currentMember?.role === "admin");

  useEffect(() => {
    setDisplayName(user?.displayName || "");
    if (!user) {
      setMembers([]);
      setAuditLogs([]);
      setUsage(null);
      setMigrationReport(null);
      return;
    }
    const cp = loadMigrationCheckpoint(user.uid);
    if (cp) setMigrationReport(cp.report);
  }, [user]);

  useEffect(() => {
    if (!user || !activeOrgId) return;
    let active = true;
    void (async () => {
      try {
        const [m, logs, u] = await Promise.all([
          loadOrgMembers(activeOrgId).catch(() => []),
          loadAuditLogs(activeOrgId).catch(() => []),
          loadUsageSummary(activeOrgId).catch(() => null),
        ]);
        if (!active) return;
        setMembers(m);
        setAuditLogs(logs);
        setUsage(u);
      } catch {
        // Ignore non-fatal metadata read errors
      }
    })();
    return () => {
      active = false;
    };
  }, [user, activeOrgId]);

  useEffect(() => {
    if (!user) {
      setLegalSources([]);
      setLegalStats(null);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await authenticatedFetch("/api/legal/trace/summary");
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.sources)) setLegalSources(data.sources);
        if (data.summary) setLegalStats(data.summary);
      } catch {
        // Non-blocking summary card
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const handleProbeSources = async () => {
    if (!user || probingSources) return;
    setProbingSources(true);
    try {
      const res = await authenticatedFetch("/api/legal/sources/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRefresh: true }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.catalog)) setLegalSources(data.catalog);
    } finally {
      setProbingSources(false);
    }
  };

  const handleSaveName = async () => {
    if (!user || !displayName.trim()) return;
    setError("");
    setProfileMsg("");
    try {
      await updateUserDisplayName(user.uid, displayName.trim());
      setProfileMsg("Nombre actualizado en tu perfil.");
    } catch {
      setError("No se pudo actualizar el nombre del perfil.");
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newOrgName.trim() || orgBusy) return;
    setOrgBusy(true);
    setError("");
    try {
      const org = await createLawFirmOrganization(user, newOrgName.trim());
      onOrgCreated(org);
      setNewOrgName("");
      setProfileMsg(`Estudio «${org.name}» creado correctamente.`);
    } catch {
      setError("No se pudo crear la organización.");
    } finally {
      setOrgBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canManageMembers || memberBusy) return;
    setMemberBusy(true);
    setError("");
    try {
      await addOrganizationMember(activeOrgId, {
        uid: memberUidInput.trim(),
        email: memberEmailInput.trim(),
        displayName: memberNameInput.trim(),
        role: memberRoleInput,
      });
      await loadOrgMembers(activeOrgId).then(setMembers);
      void logAuditEvent(activeOrgId, user, "MEMBER_ADD", "member", memberUidInput.trim(), `Rol: ${memberRoleInput}`);
      setMemberUidInput("");
      setMemberEmailInput("");
      setMemberNameInput("");
      setProfileMsg("Miembro agregado. Debe iniciar sesión con la cuenta Google correspondiente.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo agregar el miembro.");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleChangeMemberRole = async (
    member: OrgMember,
    role: Exclude<OrgRole, "owner">
  ) => {
    if (!user || !canManageMembers || member.role === "owner" || memberActionUid) return;
    setMemberActionUid(member.uid);
    setError("");
    try {
      await updateOrganizationMemberRole(activeOrgId, activeOrganization?.ownerId || "", member.uid, role);
      await loadOrgMembers(activeOrgId).then(setMembers);
      void logAuditEvent(activeOrgId, user, "MEMBER_ROLE_UPDATE", "member", member.uid, `Nuevo rol: ${role}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar el rol del miembro.");
    } finally {
      setMemberActionUid("");
    }
  };

  const handleRemoveMember = async () => {
    if (!user || !canManageMembers || !memberDeleteTarget || memberDeleteBusy) return;
    setMemberDeleteBusy(true);
    setError("");
    try {
      await removeOrganizationMember(activeOrgId, activeOrganization?.ownerId || "", memberDeleteTarget.uid);
      await loadOrgMembers(activeOrgId).then(setMembers);
      void logAuditEvent(activeOrgId, user, "MEMBER_REMOVE", "member", memberDeleteTarget.uid);
      setProfileMsg("Acceso del miembro revocado.");
      setMemberDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo revocar el acceso.");
    } finally {
      setMemberDeleteBusy(false);
    }
  };

  const handleRunMigration = async (retryFailuresOnly = false) => {
    if (!user || migrating) return;
    setMigrating(true);
    setError("");
    try {
      const report = await runResumableMigration(user.uid, activeOrgId || `personal_${user.uid}`, {
        onlyFailures: retryFailuresOnly ? migrationReport?.failed : undefined,
        onProgress: (r) => setMigrationReport(r),
      });
      setMigrationReport(report);
    } catch {
      setError("No se pudo completar la migración local hacia Firestore.");
    } finally {
      setMigrating(false);
    }
  };

  const handleExportAll = async () => {
    if (!user || exportBusy) return;
    setExportBusy(true);
    setError("");
    try {
      const data = await exportAllUserCloudData(user.uid);
      exportJsonData(`lex_ia_py_datos_${user.uid.slice(0, 8)}`, data);
    } catch {
      setError("No se pudieron exportar tus datos personales.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || deleteBusy) return;
    setDeleteBusy(true);
    setError("");
    try {
      await deleteAllUserDataAndAccount(user);
      clearAllGuestLocalData();
      setDeleteOpen(false);
      onSignOut();
    } catch (err: any) {
      setError(err?.message || "No se pudo eliminar la cuenta. Vuelve a iniciar sesión e inténtalo.");
      setDeleteOpen(false);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-[#111827]">
          Cuenta, Organización y Privacidad
        </h1>
        <p className="text-sm text-[#4B5563]">
          Administra tu sesión, espacio de trabajo / estudio jurídico, migración de datos locales,
          consumo mensual y derechos de portabilidad y supresión (Ley N° 6534/20).
        </p>
      </div>

      {/* Connectivity Status */}
      <section className="bg-white border border-[#E5E7EB] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {online ? (
            <Wifi className="w-5 h-5 text-[#166534]" />
          ) : (
            <WifiOff className="w-5 h-5 text-[#9E1B32]" />
          )}
          <div>
            <p className="text-sm font-medium text-[#111827]">
              {online ? "Conectado" : "Modo sin conexión (caché offline activa)"}
            </p>
            <p className="text-xs text-[#6B7280]">{firestoreStatus}</p>
          </div>
        </div>
        {pendingOps.length > 0 && (
          <button
            type="button"
            onClick={onRetryPendingOps}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar {pendingOps.length} pendientes
          </button>
        )}
      </section>

      {error && (
        <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-4 py-2.5 rounded-md">
          {error}
        </p>
      )}
      {profileMsg && (
        <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2.5 rounded-md">
          {profileMsg}
        </p>
      )}

      {!user ? (
        <section className="bg-white border border-[#E5E7EB] p-8 space-y-4">
          <Shield className="w-6 h-6 text-[#162B4D]" />
          <h2 className="text-lg font-semibold text-[#111827]">Inicia sesión con Google</h2>
          <p className="text-sm text-[#4B5563] max-w-xl">
            Las funciones de IA, el almacenamiento en Cloud Firestore y los espacios de estudio
            jurídico requieren una cuenta Google verificada.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md cursor-pointer"
          >
            Iniciar sesión con Google
          </button>
          {localSummary.total > 0 && (
            <div role="note" className="border border-[#F3D19C] bg-[#FFFBEB] p-4 space-y-2 rounded-md">
              <p className="text-sm font-semibold text-[#92400E]">Datos guardados en este dispositivo</p>
              <p className="text-xs leading-relaxed text-[#78350F]">
                Estás usando LexIA en modo invitado. Hay {localSummary.total} registros locales
                ({localSummary.chats} chats, {localSummary.docs} expedientes, {localSummary.drafts} borradores y {localSummary.corpus} notas).
                Estos datos no están sincronizados con la nube. Exporta o migra lo que necesites antes de eliminarlos.
              </p>
              <p className="text-[11px] text-[#78350F]">
                La cola de sincronización pendiente se conserva por separado y no se elimina con esta acción.
              </p>
              <button
                type="button"
                onClick={() => setClearLocalOpen(true)}
                className="px-3 py-2 text-xs font-medium text-[#92400E] border border-[#D97706] hover:bg-[#FEF3C7] rounded-md cursor-pointer"
              >
                Eliminar datos locales de este dispositivo
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Profile */}
          <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827]">Perfil profesional</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#374151]">Nombre visible</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#374151]">Correo verificado</label>
                <input
                  value={user.email || ""}
                  disabled
                  className="w-full border border-[#E5E7EB] bg-[#F9FAFB] rounded-md px-3 py-2 text-sm text-[#6B7280]"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveName()}
                className="px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] rounded-md cursor-pointer"
              >
                Guardar perfil
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 text-xs font-medium text-[#374151] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </section>

          {/* SaaS Organizations & Usage */}
          <section className="bg-white border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#162B4D]" />
              <h2 className="text-base font-semibold text-[#111827]">
                Organización / Estudio jurídico
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-medium text-[#374151]">Espacio activo</label>
                <select
                  value={activeOrgId}
                  onChange={(e) => onSelectOrg(e.target.value)}
                  className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                >
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.plan})
                    </option>
                  ))}
                </select>
              </div>
              <form onSubmit={(e) => void handleCreateOrg(e)} className="space-y-2">
                <label className="text-xs font-medium text-[#374151]">
                  Crear nuevo estudio jurídico
                </label>
                <div className="flex gap-2">
                  <input
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="Ej. Estudio Legal Asunción"
                    className="flex-1 border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={orgBusy || !newOrgName.trim()}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md cursor-pointer"
                  >
                    Crear
                  </button>
                </div>
              </form>
            </div>

            {usage && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E5E7EB]">
                <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB]">
                  <p className="text-[11px] text-[#6B7280]">Consultas chat ({usage.monthKey})</p>
                  <p className="text-lg font-semibold font-mono text-[#111827]">
                    {usage.chatRequests}
                  </p>
                </div>
                <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB]">
                  <p className="text-[11px] text-[#6B7280]">Expedientes</p>
                  <p className="text-lg font-semibold font-mono text-[#111827]">
                    {usage.documentAnalyses}
                  </p>
                </div>
                <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB]">
                  <p className="text-[11px] text-[#6B7280]">Borradores</p>
                  <p className="text-lg font-semibold font-mono text-[#111827]">
                    {usage.draftGenerations}
                  </p>
                </div>
                <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB]">
                  <p className="text-[11px] text-[#6B7280]">Investigaciones</p>
                  <p className="text-lg font-semibold font-mono text-[#111827]">
                    {usage.researchQueries}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-[#E5E7EB]">
              <div>
                <h3 className="text-xs font-semibold text-[#374151]">Miembros y roles (RBAC)</h3>
                <p className="text-[11px] text-[#6B7280]">
                  {members.length} miembro(s) registrados. Solo owner/admin puede gestionar accesos.
                </p>
              </div>
              {members.length > 0 && (
                <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                  {members.map((m) => (
                    <div key={m.uid} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#111827]">{m.displayName || m.email}</p>
                        <p className="text-[#6B7280]">{m.email}</p>
                        <p className="text-[10px] text-[#9CA3AF] font-mono break-all">{m.uid}</p>
                      </div>
                      {canManageMembers && m.role !== "owner" ? (
                        <div className="flex items-center gap-2">
                          <select
                            value={m.role}
                            disabled={Boolean(memberActionUid)}
                            onChange={(e) =>
                              void handleChangeMemberRole(m, e.target.value as Exclude<OrgRole, "owner">)
                            }
                            className="border border-[#D1D5DB] bg-white rounded-md px-2 py-1.5 text-xs"
                            aria-label={`Rol de ${m.displayName || m.email}`}
                          >
                            <option value="admin">Administrador</option>
                            <option value="abogado">Abogado</option>
                            <option value="asistente">Asistente</option>
                            <option value="lectura">Solo lectura</option>
                          </select>
                          {m.uid !== user?.uid && (
                            <button
                              type="button"
                              disabled={Boolean(memberActionUid)}
                              onClick={() => setMemberDeleteTarget(m)}
                              className="px-2 py-1.5 border border-[#E5B7BF] text-[#9E1B32] rounded-md disabled:opacity-50"
                              aria-label={`Revocar acceso de ${m.email}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono uppercase text-[11px] text-[#162B4D]">
                          {m.role}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {activeOrgId.startsWith("personal_") && (
                <p className="text-[11px] text-[#6B7280]">
                  El espacio personal es privado. Para administrar colaboradores, selecciona o crea un estudio jurídico.
                </p>
              )}
              {canManageMembers && (
                <form onSubmit={(e) => void handleAddMember(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-[#E5E7EB] p-3">
                  <label className="text-[11px] text-[#374151]">
                    UID de Firebase
                    <input
                      required
                      value={memberUidInput}
                      onChange={(e) => setMemberUidInput(e.target.value)}
                      placeholder="UID del usuario"
                      className="mt-1 w-full border border-[#D1D5DB] rounded-md px-2.5 py-2 text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-[#374151]">
                    Correo de la cuenta
                    <input
                      required
                      type="email"
                      value={memberEmailInput}
                      onChange={(e) => setMemberEmailInput(e.target.value)}
                      placeholder="abogado@estudio.com"
                      className="mt-1 w-full border border-[#D1D5DB] rounded-md px-2.5 py-2 text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-[#374151]">
                    Nombre visible
                    <input
                      value={memberNameInput}
                      onChange={(e) => setMemberNameInput(e.target.value)}
                      placeholder="Nombre y apellido"
                      className="mt-1 w-full border border-[#D1D5DB] rounded-md px-2.5 py-2 text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-[#374151]">
                    Rol
                    <select
                      value={memberRoleInput}
                      onChange={(e) => setMemberRoleInput(e.target.value as Exclude<OrgRole, "owner">)}
                      className="mt-1 w-full border border-[#D1D5DB] bg-white rounded-md px-2.5 py-2 text-xs"
                    >
                      <option value="abogado">Abogado</option>
                      <option value="asistente">Asistente</option>
                      <option value="lectura">Solo lectura</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </label>
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] text-[#6B7280]">
                      No se envía invitación por correo. El usuario debe facilitar su UID y acceder con esa cuenta Google.
                    </p>
                    <button
                      type="submit"
                      disabled={memberBusy || !memberUidInput.trim() || !memberEmailInput.trim()}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md"
                    >
                      {memberBusy ? "Agregando..." : "Agregar miembro"}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {auditLogs.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                <h3 className="text-xs font-semibold text-[#374151]">Auditoría de operaciones</h3>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="px-4 py-2 text-xs flex justify-between gap-4">
                      <span className="text-[#111827]">
                        <strong>{log.action}</strong> · {log.resourceType} ({log.actorEmail})
                      </span>
                      <span className="text-[#6B7280] shrink-0">
                        {formatShortDate(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Local → Cloud Migration Manager */}
          <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#111827]">
                  Migración y fusión local → nube
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Registros locales detectados: {localSummary.chats} chats, {localSummary.docs}{" "}
                  expedientes, {localSummary.drafts} borradores, {localSummary.corpus} notas (total:{" "}
                  {localSummary.total}). Nunca se borran tus datos locales automáticamente.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={migrating || localSummary.total === 0}
                  onClick={() => void handleRunMigration(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#162B4D] hover:bg-[#0F1F3A] disabled:opacity-50 rounded-md cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {migrating ? "Migrando..." : "Fusionar historial local"}
                </button>
                {localSummary.total > 0 && (
                  <button
                    type="button"
                    onClick={() => setClearLocalOpen(true)}
                    className="px-3 py-2 text-xs text-[#6B7280] border border-[#D1D5DB] hover:text-[#9E1B32] rounded-md cursor-pointer"
                  >
                    Limpiar copia local
                  </button>
                )}
              </div>
            </div>

            {migrationReport && (
              <div className="border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-2 text-xs">
                <p className="font-medium text-[#111827]">
                  Estado: {migrationReport.status} · Migrados: {migrationReport.migrated} ·
                  Duplicados omitidos: {migrationReport.skippedDuplicates} · Fallidos:{" "}
                  {migrationReport.failed.length}
                </p>
                {migrationReport.failed.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <ul className="list-disc list-inside text-[#9E1B32] space-y-1">
                      {migrationReport.failed.map((f) => (
                        <li key={`${f.kind}:${f.id}`}>
                          [{f.kind}] {f.title}: {f.error}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      disabled={migrating}
                      onClick={() => void handleRunMigration(true)}
                      className="px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6] rounded-md cursor-pointer"
                    >
                      Reintentar registros fallidos
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Privacy & Ley 6534/20 */}
          <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827]">
              Portabilidad y supresión de datos (Ley N° 6534/20)
            </h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              Descarga una copia completa de tus registros en formato JSON o elimina definitivamente
              tu cuenta y toda tu información almacenada en Cloud Firestore y Firebase Storage.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleExportAll()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {exportBusy ? "Exportando..." : "Exportar todos mis datos (JSON)"}
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#9E1B32] hover:bg-[#801528] rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar mi cuenta y datos
              </button>
            </div>
          </section>

          {/* Official Legal Sources & Verification Traceability */}
          <section className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#111827]">
                  Fuentes oficiales y trazabilidad jurídica
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Caché liviana de metadatos, detección de cambios y estado de los 8 portales oficiales de Paraguay.
                </p>
              </div>
              <button
                type="button"
                disabled={probingSources}
                onClick={() => void handleProbeSources()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] disabled:opacity-50 rounded-md cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${probingSources ? "animate-spin" : ""}`} />
                {probingSources ? "Comprobando..." : "Comprobar portales"}
              </button>
            </div>

            {legalStats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-[#6B7280]">Normas con metadatos</p>
                  <p className="mt-0.5 text-lg font-semibold font-mono text-[#111827]">{legalStats.metadataCount}</p>
                </div>
                <div className="border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-[#6B7280]">Consultas trazadas</p>
                  <p className="mt-0.5 text-lg font-semibold font-mono text-[#111827]">{legalStats.traceCount}</p>
                </div>
                <div className="border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-[#6B7280]">Documentos en caché</p>
                  <p className="mt-0.5 text-lg font-semibold font-mono text-[#111827]">{legalStats.cacheEntryCount}</p>
                </div>
                <div className="border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-[#6B7280]">Alertas de cambio/conflicto</p>
                  <p className="mt-0.5 text-lg font-semibold font-mono text-[#111827]">
                    {legalStats.changedCacheCount + legalStats.conflictsDetectedTotal}
                  </p>
                </div>
              </div>
            )}

            {legalSources.length > 0 && (
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB]">
                {legalSources.map((src) => (
                  <div key={src.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#111827] truncate">{src.label}</p>
                      <p className="text-[11px] text-[#6B7280] truncate">{src.url}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#4B5563]">
                      {src.health
                        ? src.health.reachable
                          ? `Accesible (HTTP ${src.health.httpStatus ?? "OK"} · ${src.health.responseMs ?? "—"} ms)`
                          : "No disponible en último intento"
                        : "Sin comprobación reciente"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(memberDeleteTarget)}
        title="¿Revocar el acceso de este miembro?"
        description={`Se quitará a ${memberDeleteTarget?.displayName || memberDeleteTarget?.email || "este usuario"} de la organización activa. Sus datos personales no se eliminarán.`}
        confirmLabel={memberDeleteBusy ? "Revocando..." : "Revocar acceso"}
        onConfirm={() => void handleRemoveMember()}
        onCancel={() => setMemberDeleteTarget(null)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="¿Eliminar definitivamente tu cuenta?"
        description="Se eliminarán todas tus conversaciones, expedientes, archivos en Storage, borradores, investigaciones, notas semánticas, transcripciones, cálculos y tu cuenta de acceso. Esta acción no se puede deshacer."
        confirmLabel={deleteBusy ? "Eliminando..." : "Sí, eliminar todo"}
        onConfirm={() => void handleDeleteAccount()}
        onCancel={() => setDeleteOpen(false)}
      />

      <ConfirmDialog
        open={clearLocalOpen}
        title="¿Eliminar copia local de este navegador?"
        description="Se eliminarán los chats, expedientes, borradores, notas semánticas y el estado de migración guardados localmente en este navegador. Exporta o migra antes los datos que quieras conservar. La cola de sincronización pendiente no se elimina con esta acción."
        confirmLabel="Limpiar copia local"
        onConfirm={() => {
          clearAllGuestLocalData();
          setClearLocalOpen(false);
          setProfileMsg("Copia local eliminada.");
        }}
        onCancel={() => setClearLocalOpen(false)}
      />
    </div>
  );
}
