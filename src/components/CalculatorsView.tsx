import { useMemo, useState } from "react";
import { Zap } from "lucide-react";
import { formatGuaranies } from "../utils/storage.ts";
import { MarkdownContent } from "./MarkdownContent.tsx";

const PARAGUAY_HOLIDAYS = new Set([
  "01-01", // Año Nuevo
  "03-01", // Día de los Héroes
  "05-01", // Día del Trabajador
  "05-14", // Independencia
  "05-15", // Independencia
  "06-12", // Paz del Chaco
  "08-15", // Fundación de Asunción
  "09-29", // Victoria de Boquerón
  "12-08", // Virgen de Caacupé
  "12-25", // Navidad
]);

export function CalculatorsView() {
  const [tab, setTab] = useState<"laboral" | "plazos">("laboral");

  // Labor severance state (Ley 213/93)
  const [salary, setSalary] = useState<number>(3500000);
  const [years, setYears] = useState<number>(3);
  const [months, setMonths] = useState<number>(4);
  const [dismissalType, setDismissalType] = useState<"injustificado" | "renuncia" | "justificado">(
    "injustificado"
  );
  const [daysWorkedMonth, setDaysWorkedMonth] = useState<number>(15);
  const [monthsWorkedYear, setMonthsWorkedYear] = useState<number>(6);
  const [includeNotice, setIncludeNotice] = useState<boolean>(true);
  const [quickExplain, setQuickExplain] = useState<string>("");
  const [quickLoading, setQuickLoading] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string>("");

  // Procedural deadline state (CPC Ley 1337/88)
  const [startDate, setStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [daysCount, setDaysCount] = useState<number>(18);
  const [dayType, setDayType] = useState<"habiles" | "corridos">("habiles");

  const labor = useMemo(() => {
    const dailySalary = salary / 30;
    const totalMonths = years * 12 + months;
    const seniorityYearsForIndemnity = years + (months > 6 ? 1 : 0);

    // Preaviso Art. 87 CT
    let preavisoDays = 0;
    if (dismissalType === "injustificado" && includeNotice) {
      if (totalMonths <= 12) preavisoDays = 30;
      else if (totalMonths <= 60) preavisoDays = 45;
      else if (totalMonths <= 120) preavisoDays = 60;
      else preavisoDays = 90;
    }
    const preaviso = preavisoDays * dailySalary;

    // Indemnización Art. 91 CT (15 días por año o fracción > 6 meses; doble si >= 10 años Art. 97)
    const isStable = years >= 10;
    const indemnizacion =
      dismissalType === "injustificado"
        ? seniorityYearsForIndemnity * 15 * dailySalary * (isStable ? 2 : 1)
        : 0;

    // Vacaciones proporcionales Art. 218 CT
    const vacAnnualDays = years < 5 ? 12 : years < 10 ? 18 : 30;
    const vacPropDays = (vacAnnualDays / 12) * Math.min(12, Math.max(0, monthsWorkedYear));
    const vacaciones = vacPropDays * dailySalary;

    // Días trabajados del mes en curso
    const salarioDias = Math.max(0, Math.min(30, daysWorkedMonth)) * dailySalary;

    // Aguinaldo proporcional Art. 243 CT
    const aguinaldo =
      ((salary * Math.max(0, monthsWorkedYear - 1) + salarioDias) / 12);

    const total = preaviso + indemnizacion + vacaciones + salarioDias + aguinaldo;

    return {
      dailySalary,
      preavisoDays,
      preaviso,
      indemnizacion,
      isStable,
      seniorityYearsForIndemnity,
      vacPropDays,
      vacaciones,
      salarioDias,
      aguinaldo,
      total,
    };
  }, [salary, years, months, dismissalType, daysWorkedMonth, monthsWorkedYear, includeNotice]);

  const deadlineResult = useMemo(() => {
    const start = new Date(`${startDate}T12:00:00`);
    if (Number.isNaN(start.getTime())) return null;

    const current = new Date(start);
    let counted = 0;
    const target = Math.max(1, Math.min(365, daysCount));

    while (counted < target) {
      current.setDate(current.getDate() + 1);
      if (dayType === "corridos") {
        counted++;
      } else {
        const dow = current.getDay();
        const mmdd = `${String(current.getMonth() + 1).padStart(2, "0")}-${String(
          current.getDate()
        ).padStart(2, "0")}`;
        if (dow !== 0 && dow !== 6 && !PARAGUAY_HOLIDAYS.has(mmdd)) {
          counted++;
        }
      }
    }

    // Next business day for Art. 150 grace period (09:00 hs)
    const grace = new Date(current);
    grace.setDate(grace.getDate() + 1);
    while (
      grace.getDay() === 0 ||
      grace.getDay() === 6 ||
      PARAGUAY_HOLIDAYS.has(
        `${String(grace.getMonth() + 1).padStart(2, "0")}-${String(grace.getDate()).padStart(2, "0")}`
      )
    ) {
      grace.setDate(grace.getDate() + 1);
    }

    const fmt = (d: Date) =>
      new Intl.DateTimeFormat("es-PY", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      }).format(d);

    return {
      dueDate: fmt(current),
      graceDate: fmt(grace),
    };
  }, [startDate, daysCount, dayType]);

  const askQuickExplain = async () => {
    setQuickLoading(true);
    setQuickError("");
    setQuickExplain("");

    try {
      const ctx =
        tab === "laboral"
          ? `Cálculo laboral Paraguay (Ley 213/93): salario ${formatGuaranies(
              salary
            )}, antigüedad ${years} años y ${months} meses, causal ${dismissalType}, preaviso ${formatGuaranies(
              labor.preaviso
            )}, indemnización ${formatGuaranies(labor.indemnizacion)}, vacaciones ${formatGuaranies(
              labor.vacaciones
            )}, aguinaldo ${formatGuaranies(labor.aguinaldo)}, total ${formatGuaranies(labor.total)}.`
          : `Cálculo de plazo procesal CPC Paraguay (Ley 1337/88): notificación ${startDate}, plazo ${daysCount} días ${dayType}, vencimiento ${
              deadlineResult?.dueDate ?? ""
            }, gracia Art. 150 ${deadlineResult?.graceDate ?? ""}.`;

      const res = await fetch("/api/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: ctx,
          prompt:
            "Explica brevemente el fundamento legal de este cálculo en Paraguay, posibles descuentos (como IPS) y cualquier precaución práctica.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo obtener la explicación rápida.");
      setQuickExplain(data.text || "");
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
          <h1 className="text-2xl font-semibold text-[#111827]">Herramientas Rápidas</h1>
          <p className="text-sm text-[#4B5563]">
            Cálculos instantáneos conforme al Código del Trabajo (Ley N° 213/93) y Código Procesal
            Civil (Ley N° 1337/88), con explicación legal de baja latencia.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E5E7EB] rounded-md">
          <button
            type="button"
            onClick={() => {
              setTab("laboral");
              setQuickExplain("");
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === "laboral" ? "bg-white text-[#111827]" : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Liquidación laboral
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("plazos");
              setQuickExplain("");
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer transition-colors ${
              tab === "plazos" ? "bg-white text-[#111827]" : "text-[#4B5563] hover:text-[#111827]"
            }`}
          >
            Plazos procesales CPC
          </button>
        </div>
      </div>

      {tab === "laboral" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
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
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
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
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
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
                  onChange={(e) =>
                    setDaysWorkedMonth(Math.min(30, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Meses del año en curso</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={monthsWorkedYear}
                  onChange={(e) =>
                    setMonthsWorkedYear(Math.min(12, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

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
          </section>

          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex items-baseline justify-between border-b border-[#E5E7EB] pb-3">
              <h2 className="text-base font-semibold text-[#111827]">Resumen estimado</h2>
              <span className="text-xs text-[#6B7280] font-mono tabular-nums">
                Jornal: {formatGuaranies(labor.dailySalary)}
              </span>
            </div>

            <div className="divide-y divide-[#E5E7EB] text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#4B5563]">
                  Preaviso sustitutivo ({labor.preavisoDays} días · Art. 87)
                </span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatGuaranies(labor.preaviso)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#4B5563]">
                  Indemnización ({labor.seniorityYearsForIndemnity} años · Art. 91
                  {labor.isStable ? " doble estabilidad" : ""})
                </span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatGuaranies(labor.indemnizacion)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#4B5563]">
                  Vacaciones proporcionales ({labor.vacPropDays.toFixed(1)} días · Art. 218)
                </span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatGuaranies(labor.vacaciones)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#4B5563]">Salario días trabajados</span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatGuaranies(labor.salarioDias)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#4B5563]">Aguinaldo proporcional (Art. 243)</span>
                <span className="font-mono tabular-nums text-[#111827]">
                  {formatGuaranies(labor.aguinaldo)}
                </span>
              </div>
              <div className="pt-4 flex justify-between items-baseline gap-4">
                <span className="font-semibold text-[#162B4D]">Total bruto estimado</span>
                <span className="text-xl font-semibold font-mono tabular-nums text-[#162B4D]">
                  {formatGuaranies(labor.total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void askQuickExplain()}
              disabled={quickLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              {quickLoading ? "Explicando..." : "Explicación rápida (gemini-3.5-flash-lite)"}
            </button>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#374151]">
                Fecha de notificación
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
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
                  onChange={(e) => setDaysCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-[#D1D5DB] rounded-md px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Tipo de cómputo</label>
                <select
                  value={dayType}
                  onChange={(e) => setDayType(e.target.value as "habiles" | "corridos")}
                  className="w-full border border-[#D1D5DB] bg-white rounded-md px-3 py-2 text-sm"
                >
                  <option value="habiles">Días hábiles (CPC)</option>
                  <option value="corridos">Días corridos</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              Excluye fines de semana y feriados nacionales fijos de Paraguay cuando seleccionas días
              hábiles. Verifica siempre feriados móviles (Semana Santa, traslados oficiales) y la
              feria judicial de enero.
            </p>
          </section>

          <section className="lg:col-span-6 bg-white border border-[#E5E7EB] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827] border-b border-[#E5E7EB] pb-2">
              Vencimiento estimado
            </h2>
            {deadlineResult && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-[#6B7280]">Último día del plazo</p>
                  <p className="mt-0.5 text-lg font-semibold text-[#162B4D] capitalize">
                    {deadlineResult.dueDate}
                  </p>
                </div>
                <div className="border-t border-[#E5E7EB] pt-3">
                  <p className="text-xs text-[#6B7280]">
                    Cargo extraordinario / Plazo de gracia (Art. 150 CPC, hasta las 09:00 hs)
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-[#111827] capitalize">
                    {deadlineResult.graceDate}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void askQuickExplain()}
              disabled={quickLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-2 text-xs font-medium text-[#162B4D] border border-[#D1D5DB] hover:bg-[#F3F4F6] rounded-md cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              {quickLoading ? "Explicando..." : "Explicación rápida (gemini-3.5-flash-lite)"}
            </button>
          </section>
        </div>
      )}

      {quickError && (
        <p className="text-xs text-[#9E1B32] bg-[#FDF2F4] border border-[#F5C2CB] px-4 py-2.5 rounded-md">
          {quickError}
        </p>
      )}
      {quickExplain && (
        <div className="bg-white border border-[#E5E7EB] p-6">
          <p className="text-xs font-medium text-[#162B4D] mb-2">
            Nota jurídica rápida · gemini-3.5-flash-lite
          </p>
          <MarkdownContent content={quickExplain} />
        </div>
      )}
    </div>
  );
}
