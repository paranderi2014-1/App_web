import { useMemo, useState } from "react";
import { Plus, Save, Trash2, X, Zap } from "lucide-react";
import type { LegalTrace, SavedCalculation } from "../types.ts";
import { authenticatedFetch } from "../utils/api.ts";
import {
  calculateParaguayDeadline,
  calculateParaguayLabor,
  getParaguayHolidaysForYear,
  IPS_RATES,
  MINIMUM_WAGE_PRESETS,
} from "../utils/paraguayLegal.ts";
import {
  formatGuaranies,
  formatShortDate,
  loadExtraDecreeHolidays,
  saveExtraDecreeHolidays,
} from "../utils/storage.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { LegalTracePanel } from "./LegalTracePanel.tsx";
import { MarkdownContent } from "./MarkdownContent.tsx";

interface CalculatorsViewProps {
  calculations: SavedCalculation[];
  onPersistCalculation?: (item: SavedCalculation) => void;
  onDeleteCalculation?: (id: string) => void;
  isAuthenticated: boolean;
  onRequireSignIn?: () => void;
  orgId?: string;
}

export function CalculatorsView({
  calculations,
  onPersistCalculation,
  onDeleteCalculation,
  isAuthenticated,
  onRequireSignIn,
  orgId,
}: CalculatorsViewProps) {
  const [tab, setTab] = useState<"laboral" | "plazos">("laboral");

  // Labor state
  const [salary, setSalary] = useState<number>(MINIMUM_WAGE_PRESETS[0].monthlyPyg);
  const [years, setYears] = useState<number>(3);
  const [months, setMonths] = useState<number>(4);
  const [dismissalType, setDismissalType] = useState<"injustificado" | "renuncia" | "justificado">(
    "injustificado"
  );
  const [daysWorkedMonth, setDaysWorkedMonth] = useState<number>(15);
  const [monthsWorkedYear, setMonthsWorkedYear] = useState<number>(6);
  const [includeNotice, setIncludeNotice] = useState<boolean>(true);
  const [deductIps, setDeductIps] = useState<boolean>(true);

  // Deadlines state
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [daysCount, setDaysCount] = useState<number>(18);
  const [dayType, setDayType] = useState<"habiles" | "corridos">("habiles");
  const [includeFeriaJudicial, setIncludeFeriaJudicial] = useState<boolean>(true);
  const [extraDecreeDates, setExtraDecreeDates] = useState<string[]>(() =>
    loadExtraDecreeHolidays()
  );
  const [newDecreeDate, setNewDecreeDate] = useState("");
  const [deadlineNormativeBasis, setDeadlineNormativeBasis] = useState("");
  const [deadlineSourceUrl, setDeadlineSourceUrl] = useState("");
  const [deadlineTrigger, setDeadlineTrigger] = useState("");
  const [deadlineHumanConfirmed, setDeadlineHumanConfirmed] = useState(false);

  // Quick explain & save state
  const [quickExplain, setQuickExplain] = useState("");
  const [quickTrace, setQuickTrace] = useState<LegalTrace | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SavedCalculation | null>(null);

  const labor = useMemo(
    () =>
      calculateParaguayLabor({
        salary,
        years,
        months,
        dismissalType,
        daysWorkedMonth,
        monthsWorkedYear,
        includeNotice,
        deductIps,
      }),
    [salary, years, months, dismissalType, daysWorkedMonth, monthsWorkedYear, includeNotice, deductIps]
  );

  const deadlineResult = useMemo(
    () =>
      calculateParaguayDeadline({
        startDate,
        daysCount,
        dayType,
        includeFeriaJudicial,
        extraDecreeDates,
        sourceCitation: deadlineNormativeBasis,
        sourceUrl: deadlineSourceUrl,
        triggerEvent: deadlineTrigger,
        humanConfirmed: deadlineHumanConfirmed,
      }),
    [startDate, daysCount, dayType, includeFeriaJudicial, extraDecreeDates, deadlineNormativeBasis, deadlineSourceUrl, deadlineTrigger, deadlineHumanConfirmed]
  );

  const activeYearHolidays = useMemo(() => {
    const year = Number(startDate.slice(0, 4)) || new Date().getFullYear();
    return getParaguayHolidaysForYear(year, extraDecreeDates);
  }, [startDate, extraDecreeDates]);

  const addDecreeDate = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDecreeDate)) return;
    const next = Array.from(new Set([...extraDecreeDates, newDecreeDate])).sort();
    setExtraDecreeDates(next);
    saveExtraDecreeHolidays(next);
    setNewDecreeDate("");
  };

  const removeDecreeDate = (date: string) => {
    const next = extraDecreeDates.filter((d) => d !== date);
    setExtraDecreeDates(next);
    saveExtraDecreeHolidays(next);
  };

  const buildSummaryText = () => {
    if (tab === "laboral") {
      return [
        `Salario mensual: ${formatGuaranies(salary)} (Jornal: ${formatGuaranies(labor.dailySalary)})`,
        `Antigüedad: ${years} años y ${months} meses | Causal: ${dismissalType}`,
        `Preaviso (${labor.preavisoDays} días · Art. 87 CT): ${formatGuaranies(labor.preaviso)}`,
        `Indemnización (${labor.seniorityYearsForIndemnity} años · Art. 91${labor.isStable ? "/97 doble" : ""}): ${formatGuaranies(labor.indemnizacion)}`,
        `Vacaciones proporcionales (${labor.vacPropDays.toFixed(1)} días · Art. 218): ${formatGuaranies(labor.vacaciones)}`,
        `Días trabajados (${daysWorkedMonth} días): ${formatGuaranies(labor.salarioDias)}`,
        `Aguinaldo proporcional (Art. 243): ${formatGuaranies(labor.aguinaldo)}`,
        `Total bruto: ${formatGuaranies(labor.grossTotal)}`,
        `Deducción IPS obrero (${(IPS_RATES.workerRate * 100).toFixed(0)}% s/ salario+vacaciones): -${formatGuaranies(labor.ipsWorkerDeduction)}`,
        `Aporte patronal referencial (${(IPS_RATES.employerRate * 100).toFixed(1)}%): ${formatGuaranies(labor.ipsEmployerContribution)}`,
        `Total neto estimado: ${formatGuaranies(labor.netTotal)}`,
        `Fuentes: ${MINIMUM_WAGE_PRESETS[0].source} | ${IPS_RATES.source}`,
      ].join("\n");
    }
    return [
      `Notificación: ${startDate}`,
      `Plazo: ${daysCount} días ${dayType} | Feria judicial enero: ${includeFeriaJudicial ? "Excluida" : "Incluida"}`,
      `Vencimiento estimado: ${deadlineResult?.dueDateLabel ?? ""}`,
      `Plazo de gracia (Art. 150 CPC, hasta 09:00 hs): ${deadlineResult?.graceDateLabel ?? ""}`,
      `Feriados omitidos: ${deadlineResult?.skippedHolidays.map((h) => `${h.date} (${h.name})`).join(", ") || "Ninguno"}`,
      `Días de feria judicial omitidos: ${deadlineResult?.skippedFeriaDays ?? 0}`,
      `Norma invocada: ${deadlineResult?.sourceCitation || "No indicada"}`,
      `Fuente oficial aportada: ${deadlineResult?.sourceUrl || "No indicada"}`,
      `Acto inicial: ${deadlineResult?.triggerEvent || "No indicado"}`,
      `Confirmación humana: ${deadlineResult?.humanConfirmed ? "Sí" : "No"}`,
      `Estado: ${deadlineResult?.verificationStatus || "no_comprobada"}`,
      `Advertencia: ${deadlineResult?.verificationNote || "Fuente y cómputo pendientes de cotejo."}`,
    ].join("\n");
  };

  const hasOfficialDeadlineSource = (() => {
    try { const url = new URL(deadlineSourceUrl); return url.protocol === "https:" && (url.hostname === "gov.py" || url.hostname.endsWith(".gov.py")); }
    catch { return false; }
  })();
  const canSaveDeadline = Boolean(deadlineHumanConfirmed && deadlineNormativeBasis.trim() && deadlineTrigger.trim() && hasOfficialDeadlineSource);

  const handleSave = () => {
    if (tab === "plazos" && !canSaveDeadline) {
      setQuickError("Para guardar el plazo, identifica norma, fuente oficial y acto inicial, y confirma manualmente los datos. La confirmación no sustituye el cotejo jurídico.");
      return;
    }
    if (!isAuthenticated || !onPersistCalculation) {
      onRequireSignIn?.();
      return;
    }
    const item: SavedCalculation = {
      id: `calc-${Date.now()}`,
      type: tab,
      title:
        tab === "laboral"
          ? `Liquidación ${dismissalType} (${years}a ${months}m)`
          : `Plazo CPC ${daysCount}d ${dayType} (${startDate})`,
      inputsSummary:
        tab === "laboral"
          ? `Salario ${formatGuaranies(salary)}, ${years}a ${months}m, ${dismissalType}, IPS ${deductIps ? "sí" : "no"}`
          : `Inicio ${startDate}, ${daysCount} días ${dayType}, feria ${includeFeriaJudicial ? "excluida" : "incluida"}`,
      resultSummary:
        tab === "laboral"
          ? `Neto estimado: ${formatGuaranies(labor.netTotal)}`
          : `Vence: ${deadlineResult?.dueDateLabel ?? ""}`,
      totalAmountPyg: tab === "laboral" ? Math.round(labor.netTotal) : undefined,
      dueDate: tab === "plazos" ? deadlineResult?.dueDateIso : undefined,
      explanation: tab === "plazos" ? buildSummaryText() : quickExplain || undefined,
      createdAt: new Date().toISOString(),
      orgId,
    };
    onPersistCalculation(item);
    setSavedMsg("Cálculo guardado en Cloud Firestore.");
    setTimeout(() => setSavedMsg(""), 3000);
  };

  const askQuickExplain = async () => {
    if (!isAuthenticated) {
      setQuickError("Inicia sesión con Google para obtener la explicación jurídica.");
      onRequireSignIn?.();
      return;
    }
    setQuickLoading(true);
    setQuickError("");
    setQuickExplain("");
    try {
      const res = await authenticatedFetch("/api/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: buildSummaryText(),
          prompt:
            "Explica brevemente el fundamento legal de este cálculo en Paraguay, posibles descuentos IPS y precauciones prácticas.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo obtener la explicación rápida.");
      setQuickExplain(data.text || "");
      setQuickTrace(data.legalTrace ?? null);
    } catch (err: any) {
      setQuickError(err?.message || "Error en la consulta rápida.");
    } finally {
      setQuickLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-[#111827]">Calculadoras Jurídicas Paraguay</h1>
          <p className="text-sm text-[#4B5563]">
            Valores oficiales actualizados (MTESS, IPS, Ley N° 7544/2025, CPC Ley N° 1337/88 y
            feria judicial CSJ de enero).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            onClick={() => {
              setTab("laboral");
              setQuickExplain("");
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "laboral" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Liquidación laboral + IPS
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("plazos");
              setQuickExplain("");
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
              tab === "plazos" ? "bg-white text-[#111827]" : "text-[#4B5563]"
            }`}
          >
            Plazos CPC + Feriados
          </button>
        </div>
      </div>

      {tab === "laboral" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-medium text-[#374151]">
                Referencia de salario mínimo legal vigente
              </label>
              <div className="flex flex-wrap gap-2">
                {MINIMUM_WAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSalary(preset.monthlyPyg)}
                    className="px-2.5 py-1 text-[11px] font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
                  >
                    {preset.id}: {formatGuaranies(preset.monthlyPyg)}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#6B7280]">
                {MINIMUM_WAGE_PRESETS[0].source} · Actualizado: {MINIMUM_WAGE_PRESETS[0].updatedAt}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">
                Salario mensual promedio (PYG)
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                value={salary}
                onChange={(e) => setSalary(Math.max(0, Number(e.target.value) || 0))}
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Años de antigüedad</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={years}
                  onChange={(e) => setYears(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Meses adicionales</label>
                <input
                  type="number"
                  min={0}
                  max={11}
                  value={months}
                  onChange={(e) => setMonths(Math.min(11, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Causal de terminación</label>
              <select
                value={dismissalType}
                onChange={(e) =>
                  setDismissalType(e.target.value as "injustificado" | "renuncia" | "justificado")
                }
                className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
              >
                <option value="injustificado">Despido injustificado</option>
                <option value="renuncia">Renuncia voluntaria</option>
                <option value="justificado">Despido justificado (Art. 81)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Días trabajados este mes</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={daysWorkedMonth}
                  onChange={(e) => setDaysWorkedMonth(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Meses del año en curso</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={monthsWorkedYear}
                  onChange={(e) => setMonthsWorkedYear(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {dismissalType === "injustificado" && (
                <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeNotice}
                    onChange={(e) => setIncludeNotice(e.target.checked)}
                  />
                  Incluir preaviso omitido (Art. 87 CT)
                </label>
              )}
              <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductIps}
                  onChange={(e) => setDeductIps(e.target.checked)}
                />
                Descontar aporte obrero IPS 9% (s/ salario y vacaciones; excluye aguinaldo e indemnización)
              </label>
              <p className="text-[11px] text-[#6B7280]">
                {IPS_RATES.source} · Actualizado: {IPS_RATES.updatedAt}
              </p>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex items-baseline justify-between border-b border-[#E5E7EB] pb-3">
              <h2 className="text-base font-semibold text-[#111827]">Resumen estimado</h2>
              <span className="text-xs text-[#6B7280] font-mono">
                Jornal (÷30): {formatGuaranies(labor.dailySalary)}
              </span>
            </div>

            <div className="divide-y divide-[#E5E7EB] text-sm">
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[#4B5563]">Preaviso ({labor.preavisoDays} días · Art. 87)</span>
                <span className="font-mono">{formatGuaranies(labor.preaviso)}</span>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[#4B5563]">
                  Indemnización ({labor.seniorityYearsForIndemnity} años · Art. 91{labor.isStable ? " doble" : ""})
                </span>
                <span className="font-mono">{formatGuaranies(labor.indemnizacion)}</span>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[#4B5563]">Vacaciones ({labor.vacPropDays.toFixed(1)} días · Art. 218)</span>
                <span className="font-mono">{formatGuaranies(labor.vacaciones)}</span>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[#4B5563]">Días trabajados</span>
                <span className="font-mono">{formatGuaranies(labor.salarioDias)}</span>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <span className="text-[#4B5563]">Aguinaldo proporcional (Art. 243)</span>
                <span className="font-mono">{formatGuaranies(labor.aguinaldo)}</span>
              </div>
              <div className="py-2 flex justify-between gap-4 font-medium">
                <span className="text-[#374151]">Total bruto</span>
                <span className="font-mono">{formatGuaranies(labor.grossTotal)}</span>
              </div>
              {deductIps && (
                <div className="py-2 flex justify-between gap-4 text-[#9E1B32]">
                  <span>Retención IPS obrero (9%)</span>
                  <span className="font-mono">-{formatGuaranies(labor.ipsWorkerDeduction)}</span>
                </div>
              )}
              <div className="pt-3 flex justify-between items-baseline gap-4">
                <span className="font-semibold text-[#162B4D]">Total neto estimado</span>
                <span className="text-xl font-semibold font-mono text-[#162B4D]">
                  {formatGuaranies(labor.netTotal)}
                </span>
              </div>
              <p className="pt-2 text-[11px] text-[#6B7280]">
                Aporte patronal referencial IPS (16,5%): {formatGuaranies(labor.ipsEmployerContribution)}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void askQuickExplain()}
                disabled={quickLoading}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                {quickLoading ? "Explicando..." : "Explicar fundamento"}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#162B4D] rounded-md cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar
              </button>
            </div>
            <ExportButtons title="Liquidación laboral Paraguay" content={buildSummaryText()} />
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">Fecha de notificación</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setDeadlineHumanConfirmed(false); }}
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Cantidad de días</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={daysCount}
                  onChange={(e) => { setDaysCount(Math.max(1, Number(e.target.value) || 1)); setDeadlineHumanConfirmed(false); }}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Tipo de cómputo</label>
                <select
                  value={dayType}
                  onChange={(e) => { setDayType(e.target.value as "habiles" | "corridos"); setDeadlineHumanConfirmed(false); }}
                  className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                >
                  <option value="habiles">Días hábiles (CPC)</option>
                  <option value="corridos">Días corridos</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#4B5563] cursor-pointer">
              <input
                type="checkbox"
                checked={includeFeriaJudicial}
                onChange={(e) => { setIncludeFeriaJudicial(e.target.checked); setDeadlineHumanConfirmed(false); }}
              />
              Excluir feria judicial CSJ (1 al 31 de enero)
            </label>

            <div className="border-t border-[#E5E7EB] pt-3 space-y-3">
              <p className="text-xs font-semibold text-[#374151]">Fundamento del plazo y verificación humana</p>
              <label className="block space-y-1 text-xs text-[#374151]">Norma y artículo aplicable
                <input value={deadlineNormativeBasis} onChange={e=>{setDeadlineNormativeBasis(e.target.value);setDeadlineHumanConfirmed(false);}} maxLength={240} placeholder="Ej. Ley, artículo e inciso" className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"/>
              </label>
              <label className="block space-y-1 text-xs text-[#374151]">Enlace oficial de la norma
                <input value={deadlineSourceUrl} onChange={e=>{setDeadlineSourceUrl(e.target.value);setDeadlineHumanConfirmed(false);}} maxLength={1000} placeholder="https://...gov.py/..." className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"/>
              </label>
              <label className="block space-y-1 text-xs text-[#374151]">Acto que inicia el cómputo
                <input value={deadlineTrigger} onChange={e=>{setDeadlineTrigger(e.target.value);setDeadlineHumanConfirmed(false);}} maxLength={300} placeholder="Ej. notificación válida, publicación o intimación" className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm"/>
              </label>
              <label className="flex items-start gap-2 text-xs text-[#4B5563]">
                <input type="checkbox" checked={deadlineHumanConfirmed} onChange={e=>setDeadlineHumanConfirmed(e.target.checked)} className="mt-0.5"/>
                Confirmo manualmente la fecha de inicio, el tipo de plazo, la norma invocada y el acto procesal que lo activa.
              </label>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2">La aplicación no verifica automáticamente la vigencia de la norma ni la validez de la notificación. Sin norma, fuente oficial y confirmación humana, el vencimiento se etiqueta NO COMPROBADO y no puede guardarse como plazo confirmado.</p>
            </div>

            <div className="border-t border-[#E5E7EB] pt-3 space-y-2">
              <p className="text-xs font-semibold text-[#374151]">
                Agregar feriado / traslado por decreto oficial
              </p>
              <div className="flex gap-2">
                <input
                  type="date"
                  value={newDecreeDate}
                  onChange={(e) => setNewDecreeDate(e.target.value)}
                  className="flex-1 border border-[#D1D5DB] rounded-md px-3 py-1.5 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={addDecreeDate}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar
                </button>
              </div>
              {extraDecreeDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {extraDecreeDates.map((d) => (
                    <span
                      key={d}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-[#EEF2F7] text-[#162B4D]"
                    >
                      {d}
                      <button type="button" onClick={() => removeDecreeDate(d)} className="cursor-pointer">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <details className="text-xs text-[#4B5563] border-t border-[#E5E7EB] pt-3">
              <summary className="cursor-pointer font-medium text-[#374151]">
                Ver feriados cargados ({activeYearHolidays.length}) · incluye Semana Santa y decretos
              </summary>
              <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                {activeYearHolidays.map((h) => (
                  <li key={`${h.date}-${h.name}`} className="flex justify-between gap-2 text-[11px]">
                    <span className="font-mono">{h.date}</span>
                    <span className="truncate">{h.name}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>

          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827] border-b border-[#E5E7EB] pb-2">
              Vencimiento estimado
            </h2>
            {deadlineResult && (
              <div className="space-y-3">
                <p className={deadlineResult.verificationStatus === "user_confirmed_pending_official_check" ? "text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2" : "text-[11px] text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] p-2"}>
                  {deadlineResult.verificationStatus === "user_confirmed_pending_official_check" ? "Datos confirmados por el usuario; fuente oficial todavía pendiente de cotejo automático." : "NO COMPROBADO: falta norma, fuente oficial o confirmación humana."}
                </p>
                <div>
                  <p className="text-xs text-[#6B7280]">Último día del plazo</p>
                  <p className="mt-0.5 text-lg font-semibold text-[#162B4D] capitalize">
                    {deadlineResult.dueDateLabel}
                  </p>
                </div>
                <div className="border-t border-[#E5E7EB] pt-3">
                  <p className="text-xs text-[#6B7280]">
                    Cargo extraordinario / Plazo de gracia (Art. 150 CPC, hasta las 09:00 hs)
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[#111827] capitalize">
                    {deadlineResult.graceDateLabel}
                  </p>
                </div>
                {(deadlineResult.skippedHolidays.length > 0 || deadlineResult.skippedFeriaDays > 0) && (
                  <div className="border-t border-[#E5E7EB] pt-3 text-xs text-[#4B5563] space-y-1">
                    {deadlineResult.skippedFeriaDays > 0 && (
                      <p>Días de feria judicial omitidos: {deadlineResult.skippedFeriaDays}</p>
                    )}
                    {deadlineResult.skippedHolidays.length > 0 && (
                      <p>
                        Feriados omitidos:{" "}
                        {deadlineResult.skippedHolidays.map((h) => `${h.date} (${h.name})`).join(", ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void askQuickExplain()}
                disabled={quickLoading}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                {quickLoading ? "Explicando..." : "Explicar fundamento"}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!canSaveDeadline}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#162B4D] rounded-md cursor-pointer disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar
              </button>
            </div>
            <ExportButtons title="Cálculo de plazo procesal CPC" content={buildSummaryText()} />
          </section>
        </div>
      )}

      {savedMsg && (
        <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-2 rounded-md">
          {savedMsg}
        </p>
      )}
      {quickError && (
        <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-4 py-2.5 rounded-md">
          {quickError}
        </p>
      )}
      {quickExplain && (
        <div className="bg-white border border-[#E5E7EB] p-6 space-y-2">
          <MarkdownContent content={quickExplain} />
          {quickTrace && (
            <LegalTracePanel trace={quickTrace} compact title="Control normativo del fundamento" />
          )}
        </div>
      )}

      {/* Saved Calculations History */}
      <section className="space-y-3 pt-4 border-t border-[#E5E7EB]">
        <h2 className="text-sm font-semibold text-[#111827]">
          Cálculos guardados ({calculations.length})
        </h2>
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {calculations.length === 0 ? (
            <p className="p-4 text-xs text-[#6B7280]">No hay cálculos guardados aún.</p>
          ) : (
            calculations.map((c) => (
              <div key={c.id} className="group px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827]">{c.title}</p>
                  <p className="text-[11px] text-[#6B7280]">
                    {c.resultSummary} · {formatShortDate(c.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar cálculo"
                  onClick={() => setDeleteTarget(c)}
                  className="p-1 text-[#6B7280] hover:text-[#9E1B32] opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="¿Eliminar este cálculo?"
        description={`Se eliminará «${deleteTarget?.title ?? ""}».`}
        onConfirm={() => {
          if (deleteTarget) onDeleteCalculation?.(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
